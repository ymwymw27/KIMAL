import { useEffect, useRef, useState, type ReactNode } from 'react'

export type MonitorState = 'idle' | 'observing' | 'near'

declare global {
  interface Window {
    setState?: (state: MonitorState) => void
  }
}

const states: Record<MonitorState, { label: string; description: string }> = {
  idle: {
    label: '대기',
    description: '감지 범위를 확인하고 있습니다.',
  },
  observing: {
    label: '관찰',
    description: '피관찰자의 위치를 기록하고 있습니다.',
  },
  near: {
    label: '근접',
    description: '피관찰자가 장치에 접근했습니다.',
  },
}

const observationRecords = [
  { time: '14:02:37', subject: 'SUBJECT 001', event: '근접 범위 진입' },
  { time: '13:58:11', subject: 'SUBJECT 002', event: '관찰 범위 이탈' },
  { time: '13:57:42', subject: 'SUBJECT 002', event: '관찰 시작' },
  { time: '13:44:08', subject: 'SUBJECT 001', event: '관찰 범위 이탈' },
  { time: '13:39:26', subject: 'SUBJECT 003', event: '관찰 시작' },
]

function ControlButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="control-button" type="button" onClick={onClick}>
      {children}
    </button>
  )
}

function TextLink({
  href,
  children,
  className = '',
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <a className={`text-link ${className}`} href={href}>
      {children}
    </a>
  )
}

function SubjectBox({
  subject,
  elapsed,
  className,
  locked = false,
}: {
  subject: string
  elapsed: string
  className: string
  locked?: boolean
}) {
  return (
    <div className={`subject-box ${className}${locked ? ' is-locked' : ''}`}>
      <span className="subject-label">
        {subject}&nbsp;&nbsp;{elapsed}
      </span>
    </div>
  )
}

function ObservationLog({ className = '' }: { className?: string }) {
  return (
    <ol className={`log-list ${className}`}>
      {observationRecords.map((record) => (
        <li key={`${record.time}-${record.subject}`}>
          <time>{record.time}</time>
          <div>
            <strong>{record.subject}</strong>
            <span>{record.event}</span>
          </div>
        </li>
      ))}
    </ol>
  )
}

function RecentRecords() {
  return (
    <div className="recent-records">
      {observationRecords.slice(0, 5).map((record) => (
        <div className="latest-record" key={`${record.time}-${record.subject}`}>
          <time>{record.time}</time>
          <strong>{record.subject}</strong>
          <span>{record.event}</span>
        </div>
      ))}
    </div>
  )
}

function MonitorScreen({ state }: { state: MonitorState }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [isBroadcasting, setIsBroadcasting] = useState(true)
  const [cameraStatus, setCameraStatus] = useState<'requesting' | 'ready' | 'unavailable'>(
    'requesting',
  )

  useEffect(() => {
    let disposed = false

    async function connectCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        })

        if (disposed) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
        setCameraStatus('ready')
      } catch {
        if (!disposed) setCameraStatus('unavailable')
      }
    }

    connectCamera()
    return () => {
      disposed = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  function toggleBroadcast() {
    const nextBroadcasting = !isBroadcasting
    streamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = nextBroadcasting
    })
    setIsBroadcasting(nextBroadcasting)
  }

  const currentState = states[state]
  const showCameraMessage =
    !isBroadcasting ||
    cameraStatus === 'requesting' ||
    (cameraStatus === 'unavailable' && state === 'idle')

  return (
    <main className="app-shell">
      <header className="top-bar">
        <p className="system-name">LITTLE BROTHER 01</p>

        <div className="header-actions">
          <TextLink href="/#/view">보고서</TextLink>
          <div className="pir-status" aria-label="인체 감지 센서 정상">
            <span>인체 감지</span>
            <strong>정상</strong>
          </div>
          <ControlButton onClick={toggleBroadcast}>
            {isBroadcasting ? '송출 중지' : '송출 재개'}
          </ControlButton>
        </div>
      </header>

      {state === 'near' && (
        <section className="proximity-alert" aria-live="assertive">
          <strong>근접 감지</strong>
          <span>피관찰자가 장치에 접근했습니다</span>
          <time>14:02:37</time>
        </section>
      )}

      <div className="workspace">
        <section className="camera-section" aria-label="카메라 관제 화면">
          <div className="camera-frame">
            {isBroadcasting && (
              <video
                ref={videoRef}
                className="camera-feed"
                autoPlay
                muted
                playsInline
                aria-label="노트북 웹캠 영상"
              />
            )}

            {showCameraMessage && (
              <div className="camera-message">
                <span className="message-code">
                  {!isBroadcasting
                    ? '송출 중지'
                    : cameraStatus === 'requesting'
                      ? '카메라 권한 확인'
                      : '카메라 사용 불가'}
                </span>
                <p>
                  {!isBroadcasting
                    ? '관리자 요청에 따라 영상 송출을 중지했습니다.'
                    : cameraStatus === 'requesting'
                      ? '카메라 사용 권한을 확인하고 있습니다.'
                      : '카메라 접근 권한을 확인해 주십시오.'}
                </p>
              </div>
            )}

            <div className="camera-datetime">
              <span className="camera-date">2026-12-15</span>
              <span className="camera-time">14:02:37</span>
            </div>

            {isBroadcasting && state === 'observing' && (
              <>
                <SubjectBox
                  subject="SUBJECT 001"
                  elapsed="00:42"
                  className="subject-one"
                />
                <SubjectBox
                  subject="SUBJECT 002"
                  elapsed="00:18"
                  className="subject-two"
                />
              </>
            )}

            {isBroadcasting && state === 'near' && (
              <SubjectBox
                subject="SUBJECT 001"
                elapsed="01:08"
                className="subject-locked"
                locked
              />
            )}

            <div className="recording">
              <span className="rec-dot" aria-hidden="true" />
              <span className="recording-label">녹화</span>
            </div>
          </div>
        </section>

        <aside className="sidebar">
          <section className="status-block">
            <strong className="status-name">{currentState.label}</strong>
            <p className="status-description">{currentState.description}</p>
          </section>

          <section className="stats-section">
            <div className="stats-grid">
              <div className="stat">
                <span>현재 피관찰자</span>
                <strong>{state === 'idle' ? '0' : state === 'observing' ? '2' : '1'}</strong>
              </div>
              <div className="stat">
                <span>오늘 관찰된 인원</span>
                <strong>0</strong>
              </div>
              <div className="stat">
                <span>평균 관찰 시간</span>
                <strong>00:00</strong>
              </div>
            </div>
          </section>

          <section className="log-section">
            <ObservationLog />
          </section>
        </aside>
      </div>
    </main>
  )
}

function ReportView({ state }: { state: MonitorState }) {
  const currentState = states[state]
  const currentSubjects = state === 'idle' ? '0' : state === 'observing' ? '2' : '1'

  return (
    <main className="view-page">
      <aside className="view-observation">
        <div className="view-header">
          <p className="view-brand">LITTLE BROTHER</p>
          <TextLink href="/#/" className="monitor-return-link">
            관제 화면
          </TextLink>
        </div>
        <div className="view-camera-placeholder" aria-label="카메라 화면 자리 표시">
          <span>카메라 화면</span>
          <strong>{currentState.label}</strong>
        </div>
        <RecentRecords />
      </aside>

      <article className="report">
        <section className="report-intro">
          <p className="declaration">이 공간은 관찰되고 있습니다.</p>
        </section>

        <section className="report-section">
          <p className="report-index">보고서 01 개요</p>
          <div className="report-copy">
            <p>빅브라더는 이제 거대하지 않습니다. 방 안의 조명 하나만큼 작아졌습니다.</p>
            <p>
              LITTLE BROTHER는 알루미늄 프로파일로 짠 정육면체 조명입니다. 위에서 붙잡힌 채
              공중에 떠 있고, 타공판 안쪽에는 작은 카메라와 인체 감지 센서가 들어 있습니다.
            </p>
            <p>
              장치는 사람을 이름이나 얼굴이 아닌 번호와 위치로 기록합니다. 가까이 다가올수록
              조명은 붉어집니다.
            </p>
          </div>
        </section>

        <section className="report-section">
          <p className="report-index">보고서 02 장비 사양</p>
          <dl className="spec-list">
            <div>
              <dt>하우징</dt>
              <dd>알루미늄 프로파일 정육면체, 타공판</dd>
            </div>
            <div>
              <dt>카메라</dt>
              <dd>500만 화소 USB 카메라, 화각 68도</dd>
            </div>
            <div>
              <dt>인체 감지 센서</dt>
              <dd>PIR 센서, 감지 거리 약 3m</dd>
            </div>
            <div>
              <dt>제어</dt>
              <dd>아두이노 UNO</dd>
            </div>
            <div>
              <dt>조명</dt>
              <dd>붉은 LED</dd>
            </div>
            <div>
              <dt>분석</dt>
              <dd>노트북 브라우저에서 사람 인식</dd>
            </div>
          </dl>
        </section>

        <section className="report-section">
          <p className="report-index">보고서 03 작동 방식</p>
          <ol className="operation-list">
            <li className={state === 'idle' ? 'is-current' : ''}>
              <strong>대기</strong>
              <span>아무도 없을 때도 조명은 어둡고 붉게 켜져 있습니다.</span>
            </li>
            <li className={state === 'observing' ? 'is-current' : ''}>
              <strong>관찰</strong>
              <span>
                카메라가 사람을 인식하면 조명이 한 단계 밝아지고, 번호를 붙여 초록 박스로
                위치를 기록합니다.
              </span>
            </li>
            <li className={state === 'near' ? 'is-current' : ''}>
              <strong>근접</strong>
              <span>
                센서가 가까이 다가온 사람을 감지하면 조명이 가장 밝은 붉은빛으로 고정되고
                화면에 경고가 표시됩니다.
              </span>
            </li>
          </ol>
        </section>

        <section className="report-section observation-report">
          <p className="report-index">관찰 기록</p>
          <div className="report-stats">
            <div>
              <span>오늘 관찰된 인원</span>
              <strong>{currentSubjects}</strong>
            </div>
            <div>
              <span>근접 횟수</span>
              <strong>{state === 'near' ? '1' : '0'}</strong>
            </div>
          </div>
          <ObservationLog className="report-log" />
        </section>

        <footer className="notice">
          본 장치는 얼굴 이미지를 저장하지 않습니다. 기록은 번호와 시각만 남습니다.
        </footer>
      </article>
    </main>
  )
}

export default function App() {
  const [state, setState] = useState<MonitorState>('idle')
  const [route, setRoute] = useState(() => {
    const isNarrowMonitorRoute =
      window.innerWidth < 1024 &&
      window.location.pathname !== '/view' &&
      (window.location.hash === '' || window.location.hash === '#/')

    return isNarrowMonitorRoute ? '#/view' : window.location.hash
  })

  useEffect(() => {
    window.setState = setState

    function changeStateWithKeyboard(event: KeyboardEvent) {
      const stateByKey: Record<string, MonitorState> = {
        '1': 'idle',
        '2': 'observing',
        '3': 'near',
      }
      const nextState = stateByKey[event.key]
      if (nextState) setState(nextState)
    }

    function syncRoute() {
      const isNarrowMonitorRoute =
        window.innerWidth < 1024 &&
        window.location.pathname !== '/view' &&
        (window.location.hash === '' || window.location.hash === '#/')

      if (isNarrowMonitorRoute) {
        setRoute('#/view')
        window.location.replace('/#/view')
        return
      }

      setRoute(window.location.hash)
    }

    syncRoute()
    window.addEventListener('keydown', changeStateWithKeyboard)
    window.addEventListener('hashchange', syncRoute)
    window.addEventListener('resize', syncRoute)
    return () => {
      window.removeEventListener('keydown', changeStateWithKeyboard)
      window.removeEventListener('hashchange', syncRoute)
      window.removeEventListener('resize', syncRoute)
      delete window.setState
    }
  }, [])

  return route === '#/view' || (route === '' && window.location.pathname === '/view') ? (
    <ReportView state={state} />
  ) : (
    <MonitorScreen state={state} />
  )
}
