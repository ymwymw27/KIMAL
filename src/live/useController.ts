import { useCallback, useEffect, useRef, useState } from 'react'
import { DETECT_INTERVAL_MS, DETECT_MIN_SCORE, FRAME_INTERVAL_MS, FRAME_WIDTH } from '../config'
import { openSender } from './channel'
import { ArduinoLink, serialSupported } from './serial'
import { Tracker } from './tracker'
import { clockTime, emptyLive, subjectName, type LiveData, type LogRecord, type MonitorState } from './types'

// 노트북(관제 화면)에서만 돌아가는 부분.
// 카메라 영상에서 사람을 찾고, 아두이노 PIR 값을 읽고, 조명 밝기를 보내고,
// Supabase로 폰에 상태와 사진을 보낸다.

export type CameraStatus = 'requesting' | 'ready' | 'unavailable'

// 전시 대기 모드 (카메라 발열 줄이기)
// 사람도 없고 PIR도 조용한 채로 REST_AFTER_MS가 지나면 카메라를 끈다.
// 꺼져 있는 동안 PIR이 사람을 잡으면 바로 켜고, PIR이 안 잡더라도 PEEK_EVERY_MS마다
// PEEK_MS 동안 잠깐 켜서 사람이 있는지 확인한다. 키보드 R로 대기 모드를 끄고 켤 수 있다.
const REST_AFTER_MS = 60_000
const PEEK_EVERY_MS = 20_000
const PEEK_MS = 5_000
export type SerialStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected'

type Detector = {
  detect: (video: HTMLVideoElement) => Promise<{ class: string; score: number; bbox: [number, number, number, number] }[]>
}

const BUILT_IN = /facetime|built-in|integrated|내장/i

export function useController(enabled: boolean) {
  const [live, setLive] = useState<LiveData>(emptyLive)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('requesting')
  const [serialStatus, setSerialStatus] = useState<SerialStatus>(serialSupported() ? 'disconnected' : 'unsupported')
  const [modelReady, setModelReady] = useState(false)
  const [channelReady, setChannelReady] = useState(false)
  const [override, setOverrideState] = useState<MonitorState | null>(null)

  const engine = useRef({
    tracker: new Tracker(),
    pir: false,
    override: null as MonitorState | null,
    nearSince: null as number | null,
    nearCount: 0,
    durations: [] as number[],
    log: [] as LogRecord[],
    broadcasting: true,
    lastState: 'idle' as MonitorState,
    deviceIndex: -1,
    deviceId: '' as string,
    restMode: true,
    resting: false,
    waking: false,
    restedAt: 0,
    peeking: false,
    lastSeen: Date.now(),
  })
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const arduino = useRef(new ArduinoLink())
  const sender = useRef<ReturnType<typeof openSender>>(null)
  const publishRef = useRef<() => void>(() => {})
  const wakeRef = useRef<() => void>(() => {})

  // 기록 한 줄 추가
  const addLog = useCallback((at: number, subject: string, event: string) => {
    const e = engine.current
    e.log = [{ key: `${at}-${subject}-${event}`, time: clockTime(at), subject, event }, ...e.log].slice(0, 30)
  }, [])

  // 지금 상태를 계산해서 화면, 아두이노, 폰에 알린다.
  const publish = useCallback(() => {
    const e = engine.current
    const now = Date.now()
    const subjects = e.tracker.subjects()
    const auto: MonitorState = e.pir ? 'near' : subjects.length > 0 ? 'observing' : 'idle'
    const state = e.override ?? auto

    if (state === 'near' && e.lastState !== 'near') {
      e.nearSince = now
      e.nearCount += 1
      const closest = [...subjects].sort((a, b) => b.w * b.h - a.w * a.h)[0]
      addLog(now, closest ? subjectName(closest.id) : 'UNIDENTIFIED', 'ENTERED PROXIMITY')
    }
    if (state !== 'near') e.nearSince = null
    if (state !== e.lastState) arduino.current.sendLevel(state === 'near' ? 2 : state === 'observing' ? 1 : 0)
    e.lastState = state

    const avg = e.durations.length ? e.durations.reduce((a, b) => a + b, 0) / e.durations.length : 0
    const next: LiveData = {
      state,
      subjects,
      nearSince: e.nearSince,
      log: e.log,
      stats: { current: subjects.length, todayTotal: e.tracker.total, avgSeconds: avg, nearCount: e.nearCount },
      broadcasting: e.broadcasting,
      resting: e.resting,
      sentAt: now,
    }
    setLive(next)
    sender.current?.sendLive(next)
  }, [addLog])
  publishRef.current = publish

  // 화면(또는 키보드)에서 상태를 직접 지정한다. null이면 센서와 카메라가 정하는 자동으로 돌아간다.
  const setOverride = useCallback(
    (next: MonitorState | null) => {
      const e = engine.current
      if (e.override === next) return
      e.override = next
      setOverrideState(next)
      const label = next === null ? 'AUTO' : next === 'near' ? 'PROXIMITY' : next === 'observing' ? 'WATCHING' : 'STANDBY'
      addLog(Date.now(), 'OPERATOR', `SET TO ${label}`)
      publishRef.current()
    },
    [addLog],
  )
  const setOverrideRef = useRef(setOverride)
  setOverrideRef.current = setOverride

  // 고른 카메라로 영상을 받기 시작한다.
  const startStream = useCallback(async (deviceId: string) => {
    const next = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        // 카메라 발열과 USB 전력을 줄이려고 낮은 해상도와 초당 10장으로 받는다 (인식은 어차피 작게 줄여서 한다)
        width: { ideal: 640 },
        height: { ideal: 360 },
        frameRate: { ideal: 10, max: 10 },
      },
      audio: false,
    })

    setStream((old) => {
      old?.getTracks().forEach((t) => t.stop())
      return next
    })

    if (!videoRef.current) {
      const v = document.createElement('video')
      v.muted = true
      v.playsInline = true
      videoRef.current = v
    }
    videoRef.current.srcObject = next
    await videoRef.current.play()
  }, [])

  // 카메라 켜기. USB 카메라가 꽂혀 있으면 내장 카메라보다 먼저 고른다.
  const openCamera = useCallback(async (index?: number) => {
    setCameraStatus('requesting')
    try {
      // 장치 이름을 읽으려면 먼저 한 번 권한을 받아야 한다.
      const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
      probe.getTracks().forEach((t) => t.stop())

      let pick = index ?? devices.findIndex((d) => !BUILT_IN.test(d.label))
      if (pick < 0) pick = 0
      engine.current.deviceIndex = pick
      engine.current.deviceId = devices[pick]?.deviceId ?? ''
      await startStream(engine.current.deviceId)
      setCameraStatus('ready')
    } catch {
      setCameraStatus('unavailable')
    }
  }, [startStream])

  // 대기 모드: 카메라를 끈다
  const restCamera = useCallback(() => {
    const e = engine.current
    if (e.resting) return
    e.resting = true
    e.restedAt = Date.now()
    if (videoRef.current) videoRef.current.srcObject = null
    setStream((old) => {
      old?.getTracks().forEach((t) => t.stop())
      return null
    })
    // 잠깐 확인하고 다시 꺼질 때는 기록하지 않는다
    if (!e.peeking) addLog(e.restedAt, 'SYSTEM', 'CAMERA RESTING')
    e.peeking = false
    publishRef.current()
  }, [addLog])

  // 대기 모드에서 카메라를 다시 켠다
  const wakeCamera = useCallback(async () => {
    const e = engine.current
    if (!e.resting || e.waking) return
    e.waking = true
    try {
      await startStream(e.deviceId)
      e.resting = false
    } catch {
      // 장치를 다시 못 찾으면 처음부터 다시 연다
      e.resting = false
      await openCamera()
    } finally {
      e.waking = false
      publishRef.current()
    }
  }, [startStream, openCamera])

  wakeRef.current = () => void wakeCamera()

  // 키보드 C: 다음 카메라로 바꾸기
  const nextCamera = useCallback(async () => {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
    if (devices.length < 2) return
    openCamera((engine.current.deviceIndex + 1) % devices.length)
  }, [openCamera])

  // 아두이노 연결 (버튼을 눌러야만 브라우저가 허락한다)
  const connectSerial = useCallback(async () => {
    if (!serialSupported()) return
    setSerialStatus('connecting')
    try {
      const link = arduino.current
      link.onPir = (value) => {
        engine.current.pir = value
        if (value) {
          engine.current.lastSeen = Date.now()
          engine.current.peeking = false
          wakeRef.current()
        }
        publishRef.current()
      }
      link.onClose = () => {
        engine.current.pir = false
        setSerialStatus('disconnected')
        publishRef.current()
      }
      await link.connect()
      setSerialStatus('connected')
      const s = engine.current.lastState
      link.sendLevel(s === 'near' ? 2 : s === 'observing' ? 1 : 0)
    } catch {
      setSerialStatus('disconnected')
    }
  }, [])

  const toggleBroadcast = useCallback(() => {
    engine.current.broadcasting = !engine.current.broadcasting
    publishRef.current()
  }, [])

  // 시작: 카메라, 사람 인식 모델, Supabase
  useEffect(() => {
    if (!enabled) return
    openCamera()
    sender.current = openSender(setChannelReady)

    let cancelled = false
    let detector: Detector | null = null
    ;(async () => {
      // 사람 인식 모델은 노트북에서만 내려받는다(폰은 받지 않는다).
      const tf = await import('@tensorflow/tfjs')
      await tf.ready()
      const cocoSsd = await import('@tensorflow-models/coco-ssd')
      const model = await cocoSsd.load({ base: 'lite_mobilenet_v2' })
      if (cancelled) return
      detector = model as unknown as Detector
      setModelReady(true)
    })().catch(() => setModelReady(false))

    // 사람 인식 반복
    let busy = false
    const detectTimer = window.setInterval(async () => {
      const v = videoRef.current
      if (busy || !detector || engine.current.resting || !v || v.readyState < 2 || !v.videoWidth) return
      busy = true
      try {
        const found = await detector.detect(v)
        const W = v.videoWidth
        const H = v.videoHeight
        const boxes = found
          .filter((d) => d.class === 'person' && d.score >= DETECT_MIN_SCORE)
          .map((d) => ({ x: d.bbox[0] / W, y: d.bbox[1] / H, w: d.bbox[2] / W, h: d.bbox[3] / H }))
        const now = Date.now()
        if (boxes.length > 0) {
          engine.current.lastSeen = now
          engine.current.peeking = false
        }
        for (const ev of engine.current.tracker.update(boxes, now)) {
          if (ev.type === 'enter') addLog(ev.at, subjectName(ev.id), 'OBSERVATION STARTED')
          else {
            addLog(ev.at, subjectName(ev.id), 'LEFT THE FRAME')
            engine.current.durations.push(ev.seconds)
          }
        }
        publishRef.current()
      } finally {
        busy = false
      }
    }, DETECT_INTERVAL_MS)

    // 폰으로 보낼 사진 (흑백, 작은 크기)
    const canvas = document.createElement('canvas')
    const frameTimer = window.setInterval(() => {
      const v = videoRef.current
      if (!sender.current || !engine.current.broadcasting || engine.current.resting || !v || !v.videoWidth) return
      canvas.width = FRAME_WIDTH
      canvas.height = Math.round((FRAME_WIDTH * v.videoHeight) / v.videoWidth)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.filter = 'grayscale(1) contrast(1.08)'
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
      sender.current.sendFrame(canvas.toDataURL('image/jpeg', 0.6))
    }, FRAME_INTERVAL_MS)

    // 1초마다: 아두이노에 현재 밝기를 다시 알리고(연결 확인용), 폰에도 상태를 다시 보낸다.
    const heartbeat = window.setInterval(() => {
      const e = engine.current
      const s = e.lastState
      arduino.current.sendLevel(s === 'near' ? 2 : s === 'observing' ? 1 : 0)

      // 대기 모드 판단
      const now = Date.now()
      if (!e.restMode || e.override !== null) {
        if (e.resting) wakeRef.current()
      } else if (!e.resting && !e.waking && detector && !e.pir && now - e.lastSeen > REST_AFTER_MS) {
        restCamera()
      } else if (e.resting && !e.waking && now - e.restedAt > PEEK_EVERY_MS) {
        // 잠깐 켜서 확인. PEEK_MS 안에 사람이 안 보이면 다시 꺼진다.
        e.lastSeen = now - REST_AFTER_MS + PEEK_MS
        e.peeking = true
        wakeRef.current()
      }
      publishRef.current()
    }, 1000)

    // 키보드: 1 대기, 2 관찰, 3 근접 (확인용 강제 전환), 0 자동, C 카메라 바꾸기
    function onKey(event: KeyboardEvent) {
      const map: Record<string, MonitorState | null> = { '0': null, '1': 'idle', '2': 'observing', '3': 'near' }
      if (event.key in map) setOverrideRef.current(map[event.key])
      if (event.key === 'c' || event.key === 'C') nextCamera()
      if (event.key === 'r' || event.key === 'R') {
        const e = engine.current
        e.restMode = !e.restMode
        e.lastSeen = Date.now()
        addLog(e.lastSeen, 'OPERATOR', e.restMode ? 'REST MODE ON' : 'REST MODE OFF')
        if (!e.restMode) wakeRef.current()
        publishRef.current()
      }
    }
    window.addEventListener('keydown', onKey)

    return () => {
      cancelled = true
      window.clearInterval(detectTimer)
      window.clearInterval(frameTimer)
      window.clearInterval(heartbeat)
      window.removeEventListener('keydown', onKey)
      sender.current?.close()
      sender.current = null
    }
  }, [enabled, openCamera, nextCamera, addLog, restCamera])

  return {
    live,
    stream,
    cameraStatus,
    serialStatus,
    modelReady,
    channelReady,
    connectSerial,
    toggleBroadcast,
    override,
    setOverride,
  }
}
