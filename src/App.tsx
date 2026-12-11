import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fauxCyrillic } from './faux'
import { QR_PATH, QR_SIZE, QR_URL } from './qr'
import { channelConfigured } from './live/channel'
import { useController, type CameraStatus, type SerialStatus } from './live/useController'
import { useViewer } from './live/useViewer'
import {
  clockDate,
  clockTime,
  duration,
  subjectName,
  type LiveData,
  type LogRecord,
  type MonitorState,
  type Subject,
} from './live/types'

export type { MonitorState }

const states: Record<MonitorState, { label: string; description: string; stamp: string }> = {
  idle: { label: 'STANDBY', description: 'Scanning the area.', stamp: 'STANDBY' },
  observing: { label: 'WATCHING', description: 'Recording the position of each subject.', stamp: 'UNDER WATCH' },
  near: { label: 'PROXIMITY', description: 'A subject has approached the device.', stamp: 'PROXIMITY' },
}

const slogans = [
  'OBSERVATION IS PROTECTION.',
  'A COOPERATIVE CITIZEN IS A SAFE CITIZEN.',
  'YOUR FACE IS NOT STORED. YOUR NUMBER IS.',
  'EVERY ROOM HAS A LIGHT.',
  'THANK YOU FOR YOUR COOPERATION.',
]

// 큰 글자: 가짜 키릴로 찍는다. 화면 읽기 프로그램에는 원래 영어를 읽어 준다.
function Faux({ text }: { text: string }) {
  return (
    <span className="faux" aria-label={text}>
      <span aria-hidden="true">{fauxCyrillic(text)}</span>
    </span>
  )
}

function useNow() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

// 이 기기에 발급된 피관찰자 파일 번호와 발급 시각 (이 브라우저에만 남는다)
function useFile() {
  const [file] = useState(() => {
    const make = () => ({ no: String(Math.floor(1000 + Math.random() * 9000)), issued: Date.now() })
    try {
      const saved = localStorage.getItem('lb-file')
      if (saved) return JSON.parse(saved) as { no: string; issued: number }
      const fresh = make()
      localStorage.setItem('lb-file', JSON.stringify(fresh))
      return fresh
    } catch {
      return make()
    }
  })
  return file
}

// 인쇄된 잉크처럼 글자 가장자리를 거칠게 만드는 필터 (큰 글자에 쓴다)
function InkFilter() {
  return (
    <svg className="ink-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <filter id="ink" x="-2%" y="-10%" width="104%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="rough" />
        <feTurbulence type="fractalNoise" baseFrequency="1.8" numOctaves="1" seed="3" result="speck" />
        <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -20 16.4" result="holes" />
        <feComposite in="rough" in2="holes" operator="in" />
      </filter>
    </svg>
  )
}

// 타자기로 친 것처럼 글자마다 살짝 높이와 기울기가 다르다 (늘 같은 모양이 나오도록 글자 위치로 정한다)
function Typed({ text }: { text: string }) {
  return (
    <span className="typed" aria-label={text}>
      {Array.from(text).map((ch, i) => {
        const n = Math.sin((i + 1) * 12.9898 + text.length * 78.233) * 43758.5453
        const r = n - Math.floor(n)
        const y = ((r * 10) % 2) - 1
        const rot = (r - 0.5) * 3
        return (
          <span key={i} aria-hidden="true" style={{ transform: `translateY(${y.toFixed(2)}px) rotate(${rot.toFixed(2)}deg)` }}>
            {ch === ' ' ? ' ' : ch}
          </span>
        )
      })}
    </span>
  )
}

// 검열 먹줄: 글자를 지운다
function Redact({ children }: { children: ReactNode }) {
  return (
    <span className="redact" aria-label="redacted">
      {children}
    </span>
  )
}

// 결재란: 담당, 계장은 도장, 과장은 부재 (근접이면 긴급 도장)
function Approval({ state }: { state: MonitorState }) {
  return (
    <table className="approval" aria-label="Approval">
      <tbody>
        <tr>
          <th>CLERK</th>
          <th>CHIEF</th>
          <th>DIRECTOR</th>
        </tr>
        <tr>
          <td>
            <span className="seal s1">SEEN</span>
          </td>
          <td>
            <span className="seal s2">OK</span>
          </td>
          <td>{state === 'near' ? <span className="seal s3">URGENT</span> : <span className="absent">ABSENT</span>}</td>
        </tr>
      </tbody>
    </table>
  )
}

// 글자 위치마다 늘 같은 값이 나오는 작은 흔들림 (-1 ~ 1)
function wobble(seed: number) {
  const n = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}

// 위쪽 띠 대신: 왼쪽에 세로로 선 빨간 책등
function Spine({ sub }: { sub: string }) {
  return (
    <header className="spine">
      <p className="spine-sub">{sub}</p>
      <p className="spine-title">
        <Faux text="LITTLE BROTHER" />
      </p>
    </header>
  )
}

// 손으로 그은 집계 표시: 네 줄 긋고 다섯 번째는 가로질러 긋는다
function Tally({ count, max = 20 }: { count: number; max?: number }) {
  const shown = Math.min(count, max)
  const groups: number[] = []
  for (let g = 0; g * 5 < shown; g++) groups.push(Math.min(5, shown - g * 5))
  return (
    <span className="tally" aria-hidden="true">
      {groups.map((n, g) => (
        <svg key={g} viewBox="0 0 32 26" width="32" height="26">
          {Array.from({ length: Math.min(n, 4) }).map((_, i) => {
            const s = g * 10 + i
            return (
              <line
                key={i}
                x1={5 + i * 6 + wobble(s) * 1.2}
                y1={3 + wobble(s + 0.3) * 1.5}
                x2={5 + i * 6 + wobble(s + 0.7) * 1.6}
                y2={23 + wobble(s + 0.9) * 1.5}
              />
            )
          })}
          {n === 5 && <line x1={1} y1={19 + wobble(g) * 2} x2={30} y2={7 + wobble(g + 0.5) * 2} />}
        </svg>
      ))}
      {count > max && <span className="tally-more">+</span>}
    </span>
  )
}

function TallyRow({ label, count, digits }: { label: string; count: number; digits: number }) {
  return (
    <div className="tally-row">
      <span className="tally-label">{label}</span>
      <Tally count={count} />
      <span className="tally-num">
        <Typed text={String(count).padStart(digits, '0')} />
      </span>
    </div>
  )
}

// 버튼 대신: 서식의 체크 칸. 체크하면 빨간 X가 타자로 찍힌다
function Check({
  checked,
  label,
  onClick,
  disabled,
}: {
  checked: boolean
  label: string
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <button
      className={`check${checked ? ' is-checked' : ''}`}
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="check-box" aria-hidden="true">
        {checked ? 'X' : ''}
      </span>
      <span className="check-label">{label}</span>
    </button>
  )
}

// 근접: 띠 대신 대각선으로 크게 찍히는 도장
function NearStamp({ since, page }: { since: number | null; page?: boolean }) {
  return (
    <div className={page ? 'near-stamp is-page' : 'near-stamp'} role={page ? 'alert' : undefined}>
      <strong>
        <Faux text="PROXIMITY" />
      </strong>
      <span>
        SUBJECT AT THE DEVICE{since ? `  ${clockTime(since)}` : ''}
      </span>
    </div>
  )
}

// 근접: 화면 가장자리부터 붉은 기운이 맥박처럼 차오르고 영상 잡음이 낀다
function NearEffect() {
  return <div className="near-fx" aria-hidden="true" />
}

// 장부에 테이프로 붙여 둔 QR 쪽지: 폰으로 찍으면 피관찰자 파일이 열린다
function QrSlip() {
  return (
    <figure className="qr-slip">
      <span className="tape qr-tape" aria-hidden="true" />
      <svg viewBox={`-2 -2 ${QR_SIZE + 4} ${QR_SIZE + 4}`} role="img" aria-label={`QR code: ${QR_URL}`} shapeRendering="crispEdges">
        <rect x={-2} y={-2} width={QR_SIZE + 4} height={QR_SIZE + 4} fill="#ece8e1" />
        <path d={QR_PATH} fill="#0c0b0a" />
      </svg>
      <figcaption>
        SCAN TO RECEIVE
        <br />
        YOUR SUBJECT FILE
      </figcaption>
    </figure>
  )
}

function SubjectBox({ subject, now, locked }: { subject: Subject; now: number; locked: boolean }) {
  return (
    <div
      className={`subject-box${locked ? ' is-locked' : ''}`}
      style={{
        left: `${subject.x * 100}%`,
        top: `${subject.y * 100}%`,
        width: `${subject.w * 100}%`,
        height: `${subject.h * 100}%`,
      }}
    >
      <span className="subject-label">
        {subjectName(subject.id)}&nbsp;&nbsp;{locked ? 'CLOSE' : duration((now - subject.since) / 1000)}
      </span>
    </div>
  )
}

// 카메라 영상(노트북은 실시간 영상, 폰은 0.5초마다 오는 사진) 위에 사람 박스와 화면 표시를 겹친다.
function CameraStage({
  stream,
  image,
  live,
  children,
}: {
  stream?: MediaStream | null
  image?: string | null
  live: LiveData
  children?: ReactNode
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const now = useNow()

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream
  }, [stream])

  const lockedId =
    live.state === 'near' && live.subjects.length
      ? [...live.subjects].sort((a, b) => b.w * b.h - a.w * a.h)[0].id
      : null
  const clock = Math.max(now, live.sentAt)

  return (
    <div className={`camera-stage state-${live.state}`}>
      {stream && <video ref={videoRef} className="camera-feed" autoPlay muted playsInline aria-label="Camera feed" />}
      {!stream && image && <img className="camera-feed" src={image} alt="Camera feed" />}
      <div className="scanlines" aria-hidden="true" />
      {live.broadcasting &&
        live.subjects.map((s) => <SubjectBox key={s.id} subject={s} now={clock} locked={s.id === lockedId} />)}
      <div className="osd osd-tl">
        <span>CAM 01</span>
        <span>ZONE A</span>
      </div>
      <div className="osd osd-tr">
        <span className="rec-dot" aria-hidden="true" />
        <span>REC</span>
      </div>
      <div className="osd osd-bl">
        <span>{clockDate(clock)}</span>
        <span>{clockTime(clock)}</span>
      </div>
      <div className="osd osd-br">
        <span>TARGETS {String(live.subjects.length).padStart(2, '0')}</span>
      </div>
      {live.state === 'near' && <NearStamp since={live.nearSince} />}
      {children}
    </div>
  )
}

function CameraMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="camera-message">
      <strong>
        <Faux text={title} />
      </strong>
      <p>{body}</p>
    </div>
  )
}

function ObservationLog({ log, limit }: { log: LogRecord[]; limit: number }) {
  if (!log.length) {
    return (
      <ol className="log-list">
        <li className="log-empty">NIL</li>
      </ol>
    )
  }
  return (
    <ol className="log-list">
      {log.slice(0, limit).map((record) => (
        <li key={record.key} className={record.event.includes('PROXIMITY') ? 'is-near' : ''}>
          <time>{record.time}</time>
          <strong>{record.subject}</strong>
          <span>{record.event}</span>
        </li>
      ))}
    </ol>
  )
}

function Ticker() {
  const line = fauxCyrillic(slogans.join('     '))
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        <span>{line}</span>
        <span>{line}</span>
      </div>
    </div>
  )
}

function SensorCheck({ status, onConnect }: { status: SerialStatus; onConnect: () => void }) {
  const label = {
    disconnected: 'CONNECT SENSOR',
    unsupported: 'CONNECT SENSOR (USE CHROME)',
    connecting: 'CONNECTING SENSOR...',
    connected: 'SENSOR CONNECTED',
  }[status]
  return (
    <Check
      checked={status === 'connected'}
      label={label}
      onClick={onConnect}
      disabled={status !== 'disconnected'}
    />
  )
}

function MonitorScreen({
  live,
  stream,
  cameraStatus,
  serialStatus,
  modelReady,
  onConnectSerial,
  onToggleBroadcast,
}: {
  live: LiveData
  stream: MediaStream | null
  cameraStatus: CameraStatus
  serialStatus: SerialStatus
  modelReady: boolean
  onConnectSerial: () => void
  onToggleBroadcast: () => void
}) {
  const current = states[live.state]

  let message: { title: string; body: string } | null = null
  if (!live.broadcasting) message = { title: 'BROADCAST STOPPED', body: 'The broadcast was stopped by the operator.' }
  else if (cameraStatus === 'requesting') message = { title: 'CAMERA ACCESS', body: 'Checking camera permission.' }
  else if (cameraStatus === 'unavailable') message = { title: 'NO CAMERA', body: 'Allow camera access to continue.' }

  return (
    <main className={`terminal state-${live.state}`}>
      {live.state === 'near' && <NearEffect />}
      <Spine sub="MINISTRY OF OBSERVATION / TERMINAL 01" />

      <div className="term-body">
        <section className="cam-panel" aria-label="Surveillance camera">
          <div className="cam-frame">
            <span className="corner c-tl" />
            <span className="corner c-tr" />
            <span className="corner c-bl" />
            <span className="corner c-br" />
            <CameraStage stream={stream} live={live}>
              {message && <CameraMessage {...message} />}
              {!message && !modelReady && <p className="osd osd-note">LOADING MODEL</p>}
            </CameraStage>
          </div>
        </section>

        <aside className="ledger" aria-label="Observation ledger">
          <span className="clip" aria-hidden="true" />
          <p className="form-no">FORM MO-3</p>

          <section className={`status-form is-${live.state}`} aria-label={`Status: ${current.label}`}>
            <p className="form-line">
              <span className="form-label">STATUS</span>
              <span className="form-blank" />
            </p>
            <p className="status-stamp" aria-hidden="true">
              <Faux text={current.stamp} />
            </p>
            <p className="form-line">
              <span className="form-label">OPERATOR</span>
              <span className="form-blank">
                <Redact>K. VOLKOV</Redact>
              </span>
            </p>
          </section>

          <section className="ledger-stats">
            <TallyRow label="SUBJECTS NOW" count={live.stats.current} digits={2} />
            <TallyRow label="OBSERVED TODAY" count={live.stats.todayTotal} digits={3} />
            <div className="tally-row is-leader">
              <span className="tally-label">AVG. OBSERVATION</span>
              <span className="leader" aria-hidden="true" />
              <span className="tally-num">
                <Typed text={duration(live.stats.avgSeconds)} />
              </span>
            </div>
          </section>

          <section className="ledger-log">
            <p className="ledger-title">
              <Faux text="OBSERVATION LOG" />
            </p>
            <ObservationLog log={live.log} limit={14} />
          </section>

          <section className="ledger-controls" aria-label="Controls">
            <div className="control-list">
              <SensorCheck status={serialStatus} onConnect={onConnectSerial} />
              <Check checked={!live.broadcasting} label="STOP BROADCAST" onClick={onToggleBroadcast} />
              <a className="see-also" href="#/view">
                SEE ALSO: SUBJECT FILE, FORM MO-7
              </a>
            </div>
            <QrSlip />
          </section>
        </aside>
      </div>

      <Ticker />
    </main>
  )
}

function ReportView({
  live,
  stream,
  image,
  online,
  isController,
}: {
  live: LiveData
  stream: MediaStream | null
  image: string | null
  online: boolean
  isController: boolean
}) {
  const file = useFile()
  const current = states[live.state]
  const waiting = !isController && !online
  const stopped = !waiting && !live.broadcasting

  // 근접이 시작되는 순간 폰을 짧게 진동시킨다 (안드로이드만, 화면을 한 번이라도 누른 뒤에만 동작)
  const wasNear = useRef(false)
  useEffect(() => {
    const near = live.state === 'near'
    if (near && !wasNear.current && !isController && 'vibrate' in navigator) navigator.vibrate(200)
    wasNear.current = near
  }, [live.state, isController])

  return (
    <main className={`dossier state-${live.state}`}>
      {live.state === 'near' && <NearEffect />}
      {live.state === 'near' && <NearStamp since={live.nearSince} page />}
      <Spine sub="MINISTRY OF OBSERVATION / SUBJECT FILE" />

      <div className="dossier-body">
        <aside className="file-card">
          {/* 폰에서는 책등 대신 서류 맨 위에 인쇄된 머리글 */}
          <div className="letterhead">
            <p className="letterhead-title">
              <Faux text="LITTLE BROTHER" />
            </p>
            <p className="letterhead-sub">MINISTRY OF OBSERVATION</p>
          </div>
          <div className="file-top">
            <div className="file-id">
              <p className="file-form">FORM MO-7</p>
              <p className="file-label">
                <Faux text="SUBJECT FILE" />
              </p>
              <p className="file-no">No. {file.no}</p>
            </div>
            <Approval state={live.state} />
          </div>

          <div className="file-photo">
            <CameraStage stream={isController ? stream : null} image={isController ? null : image} live={live}>
              {waiting && (
                <CameraMessage
                  title="AWAITING SIGNAL"
                  body={
                    channelConfigured()
                      ? 'The feed will appear when the control room starts broadcasting.'
                      : 'Supabase is not configured.'
                  }
                />
              )}
              {stopped && <CameraMessage title="BROADCAST STOPPED" body="The broadcast was stopped by the operator." />}
            </CameraStage>
            <p className={`stamp is-${live.state}`}>
              <Faux text={current.stamp} />
            </p>
          </div>

          <dl className="file-fields">
            <div>
              <dt>NAME</dt>
              <dd>
                <Typed text="UNKNOWN" />
              </dd>
            </div>
            <div>
              <dt>FACE</dt>
              <dd>
                <Typed text="NOT STORED" />
              </dd>
            </div>
            <div>
              <dt>CLASS</dt>
              <dd>
                <Typed text="CIVILIAN" />
              </dd>
            </div>
            <div>
              <dt>ISSUED</dt>
              <dd>
                <Typed text={`${clockDate(file.issued)} ${clockTime(file.issued)}`} />
              </dd>
            </div>
            <div>
              <dt>DEPARTMENT</dt>
              <dd>
                MINISTRY OF OBSERVATION, <Redact>BUREAU 3</Redact>
              </dd>
            </div>
            <div>
              <dt>STATUS</dt>
              <dd className="field-state">{current.label}</dd>
            </div>
          </dl>

          <div className="file-log">
            <p className="ledger-title">
              <Faux text="RECENT RECORDS" />
            </p>
            <ObservationLog log={live.log} limit={4} />
          </div>

          <a className="see-also monitor-return-link" href="#/">
            SEE ALSO: CONTROL ROOM, TERMINAL 01
          </a>
        </aside>

        <article className="report">
          {/* 벽에 테이프로 붙인 공고문 한 장 */}
          <section className="declare">
            <div className="notice-sheet">
              <span className="tape t-left" aria-hidden="true" />
              <span className="tape t-right" aria-hidden="true" />
              <p className="declare-text">
                <span className="declare-line">
                  <Faux text="THIS SPACE IS" />
                </span>
                <span className="declare-line declare-slab">
                  <Faux text="UNDER OBSERVATION." />
                </span>
              </p>
            </div>
          </section>

          <section className="article">
            <p className="article-no">ART. 1</p>
            <h2>
              <Faux text="OVERVIEW" />
            </h2>
            <div className="article-body">
              <p>Big Brother is no longer big. He has shrunk to the size of a single lamp in the room.</p>
              <p>
                LITTLE BROTHER is a cube lamp built from aluminium profiles. It hangs in the air, held from above,
                and behind its perforated panels sit a small camera and a motion sensor.
              </p>
              <p>
                It records people not by name or face, but by number and position. The closer you come, the redder the
                light becomes.
              </p>
              <p>
                Lamps of this type are currently installed in <Redact>1,240 public</Redact> facilities across{' '}
                <Redact>the capital</Redact>.
              </p>
            </div>
          </section>

          <section className="article">
            <p className="article-no">ART. 2</p>
            <h2>
              <Faux text="SPECIFICATIONS" />
            </h2>
            <dl className="spec-list">
              <div>
                <dt>HOUSING</dt>
                <dd>Aluminium profile cube, perforated panels</dd>
              </div>
              <div>
                <dt>CAMERA</dt>
                <dd>5 MP USB camera, 68° field of view</dd>
              </div>
              <div>
                <dt>SENSOR</dt>
                <dd>PIR motion sensor, range about 3 m</dd>
              </div>
              <div>
                <dt>CONTROL</dt>
                <dd>Arduino UNO</dd>
              </div>
              <div>
                <dt>LIGHT</dt>
                <dd>Red LED strip</dd>
              </div>
              <div>
                <dt>ANALYSIS</dt>
                <dd>Person detection in the laptop browser</dd>
              </div>
              <div>
                <dt>ARCHIVE</dt>
                <dd>
                  <Redact>Central server, Bureau 3</Redact> (face images excluded)
                </dd>
              </div>
            </dl>
          </section>

          <section className="article">
            <p className="article-no">ART. 3</p>
            <h2>
              <Faux text="OPERATION" />
            </h2>
            <ol className="operation-list">
              <li className={live.state === 'idle' ? 'is-current' : ''}>
                <strong>
                  <Faux text="STANDBY" />
                </strong>
                <span>When no one is present, the lamp stays on, dim and red.</span>
              </li>
              <li className={live.state === 'observing' ? 'is-current' : ''}>
                <strong>
                  <Faux text="WATCHING" />
                </strong>
                <span>
                  When the camera recognises a person, the lamp brightens one step and the subject is numbered and
                  boxed in green.
                </span>
              </li>
              <li className={live.state === 'near' ? 'is-current' : ''}>
                <strong>
                  <Faux text="PROXIMITY" />
                </strong>
                <span>When the sensor detects someone close, the lamp locks at full red and an alert is shown.</span>
              </li>
            </ol>
          </section>

          <section className="article">
            <p className="article-no">ART. 4</p>
            <h2>
              <Faux text="RECORDS" />
            </h2>
            <div className="report-stats">
              <TallyRow label="OBSERVED TODAY" count={live.stats.todayTotal} digits={3} />
              <TallyRow label="PROXIMITY EVENTS" count={live.stats.nearCount} digits={3} />
            </div>
            <ObservationLog log={live.log} limit={12} />
          </section>

          <footer className="notice">
            <p className="article-no">ADDENDUM</p>
            <p>This device does not store face images. Only numbers and times are kept.</p>
          </footer>
        </article>
      </div>
    </main>
  )
}

function isNarrow() {
  return window.innerWidth < 1024
}

function currentRoute() {
  return window.location.hash === '#/view' ? 'view' : 'monitor'
}

export default function App() {
  const [route, setRoute] = useState<'view' | 'monitor'>(() => (isNarrow() ? 'view' : currentRoute()))
  // 넓은 화면에서 관제 화면을 한 번이라도 열면 그 기기가 관제 장치가 된다.
  const [isController, setIsController] = useState(() => !isNarrow() && currentRoute() === 'monitor')

  useEffect(() => {
    function syncRoute() {
      if (isNarrow() && currentRoute() === 'monitor') {
        window.location.replace('#/view')
        setRoute('view')
        return
      }
      const next = currentRoute()
      setRoute(next)
      if (next === 'monitor') setIsController(true)
    }
    syncRoute()
    window.addEventListener('hashchange', syncRoute)
    window.addEventListener('resize', syncRoute)
    return () => {
      window.removeEventListener('hashchange', syncRoute)
      window.removeEventListener('resize', syncRoute)
    }
  }, [])

  const controller = useController(isController)
  const viewer = useViewer(!isController)
  const live = isController ? controller.live : viewer.live

  return (
    <>
      <InkFilter />
      {route === 'view' ? (
        <ReportView
          live={live}
          stream={controller.stream}
          image={viewer.frame}
          online={viewer.online}
          isController={isController}
        />
      ) : (
        <MonitorScreen
          live={live}
          stream={controller.stream}
          cameraStatus={controller.cameraStatus}
          serialStatus={controller.serialStatus}
          modelReady={controller.modelReady}
          onConnectSerial={controller.connectSerial}
          onToggleBroadcast={controller.toggleBroadcast}
        />
      )}
    </>
  )
}
