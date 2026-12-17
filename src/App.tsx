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

// 상태 이름은 조명 명판, 아두이노, 화면에서 모두 같은 단어를 쓴다.
const states: Record<MonitorState, { label: string }> = {
  idle: { label: 'STANDBY' },
  observing: { label: 'WATCHING' },
  near: { label: 'PROXIMITY' },
}

const slogans = [
  'OBSERVATION IS PROTECTION.',
  'A COOPERATIVE CITIZEN IS A SAFE CITIZEN.',
  'WE KEEP YOUR NUMBER.',
  'EVERY ROOM HAS A LIGHT.',
  'THANK YOU FOR YOUR COOPERATION.',
]

const REPO_URL = 'https://github.com/ymwymw27/KIMAL'
const SITE_URL = 'https://ymwymw27.github.io/KIMAL/'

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

// 이 조명의 정면: 구멍이 촘촘한 정사각형 판, 그중 한 구멍 뒤에 카메라가 숨어 있다. 기관의 상징으로 도장, 책등, 경고에 쓴다.
function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg className={className ? `mark ${className}` : 'mark'} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2.6" />
      {[6.5, 12, 17.5].map((y) =>
        [6.5, 12, 17.5].map((x) =>
          x === 12 && y === 12 ? null : <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" />,
        ),
      )}
      <circle cx="12" cy="12" r="3.6" fill="currentColor" />
    </svg>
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
            <span className="seal s1">
              <Mark size={22} />
            </span>
          </td>
          <td>
            <span className="seal s2">
              <Mark size={22} />
            </span>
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
      <Mark size={34} className="spine-mark" />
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
        <Mark className="near-mark" />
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
        <rect x={-2} y={-2} width={QR_SIZE + 4} height={QR_SIZE + 4} style={{ fill: 'var(--white)' }} />
        <path d={QR_PATH} style={{ fill: 'var(--black)' }} />
      </svg>
      <figcaption>
        SCAN FOR
        <br />
        YOUR FILE
      </figcaption>
    </figure>
  )
}

function SubjectBox({
  subject,
  now,
  locked,
  below,
}: {
  subject: Subject
  now: number
  locked: boolean
  below: boolean
}) {
  return (
    <div
      className={`subject-box${locked ? ' is-locked' : ''}${below ? ' label-below' : ''}`}
      style={{
        left: `${subject.x * 100}%`,
        top: `${subject.y * 100}%`,
        width: `${subject.w * 100}%`,
        height: `${subject.h * 100}%`,
      }}
    >
      <span className="subject-label">
        {subjectName(subject.id)}
        <span className="subject-time">&nbsp;&nbsp;{locked ? 'CLOSE' : duration((now - subject.since) / 1000)}</span>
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
  // 이웃한 사람끼리 이름표가 겹치지 않게, 왼쪽부터 번갈아 박스 위와 아래에 단다
  const labelBelow = new Set(
    [...live.subjects]
      .sort((a, b) => a.x - b.x)
      .filter((_, i) => i % 2 === 1)
      .map((s) => s.id),
  )

  return (
    <div className={`camera-stage state-${live.state}`}>
      {stream && <video ref={videoRef} className="camera-feed" autoPlay muted playsInline aria-label="Camera feed" />}
      {!stream && image && <img className="camera-feed" src={image} alt="Camera feed" />}
      <div className="scanlines" aria-hidden="true" />
      {live.broadcasting &&
        live.subjects.map((s) => (
          <SubjectBox key={s.id} subject={s} now={clock} locked={s.id === lockedId} below={labelBelow.has(s.id)} />
        ))}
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
        <li key={record.key} className={record.event === 'ENTERED PROXIMITY' ? 'is-near' : ''}>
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
  override,
  onOverride,
}: {
  live: LiveData
  stream: MediaStream | null
  cameraStatus: CameraStatus
  serialStatus: SerialStatus
  modelReady: boolean
  onConnectSerial: () => void
  onToggleBroadcast: () => void
  override: MonitorState | null
  onOverride: (next: MonitorState | null) => void
}) {
  const current = states[live.state]

  let message: { title: string; body: string } | null = null
  if (!live.broadcasting) message = { title: 'BROADCAST STOPPED', body: 'The broadcast was stopped by the operator.' }
  else if (cameraStatus === 'requesting') message = { title: 'CAMERA ACCESS', body: 'Checking camera permission.' }
  else if (cameraStatus === 'unavailable') message = { title: 'NO CAMERA', body: 'Allow camera access to continue.' }
  else if (live.resting) message = { title: 'CAMERA RESTING', body: 'No one in the room. The camera checks again every 20 seconds and wakes when someone comes close.' }

  return (
    <main className={`terminal state-${live.state}`}>
      {live.state === 'near' && <NearEffect />}
      <Spine sub="MINISTRY OF OBSERVATION" />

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

          <section className={`status-form is-${live.state}`} aria-label={`Status: ${current.label}`}>
            <p className="form-line">
              <span className="form-label">STATUS</span>
              <span className="form-blank" />
            </p>
            <p className="status-stamp" aria-hidden="true">
              <Faux text={current.label} />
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

          {/* 화면에서 조명 단계를 직접 지정한다 (센서가 바꾸는 것과 같은 세 단계) */}
          <section className="lamp-set" aria-label="Set lamp">
            <p className="form-label">SET LAMP</p>
            <div className="lamp-options">
              <Check checked={override === null} label="AUTO" onClick={() => onOverride(null)} />
              <Check checked={override === 'idle'} label="STANDBY" onClick={() => onOverride('idle')} />
              <Check checked={override === 'observing'} label="WATCHING" onClick={() => onOverride('observing')} />
              <Check checked={override === 'near'} label="PROXIMITY" onClick={() => onOverride('near')} />
            </div>
          </section>

          <section className="ledger-controls" aria-label="Controls">
            <div className="control-list">
              <SensorCheck status={serialStatus} onConnect={onConnectSerial} />
              <Check checked={!live.broadcasting} label="STOP BROADCAST" onClick={onToggleBroadcast} />
              <a className="see-also" href="#/view">
                SEE ALSO: SUBJECT FILE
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

// 디자인 시스템 문서: 화면에 쓰인 값과 부품을 그대로 보여 준다 (index.css의 :root 토큰과 같은 값)
const colorTokens = [
  { name: '--black', hex: '#0C0B0A', role: 'Background. Dark modules of the QR code.' },
  { name: '--black-2', hex: '#161412', role: 'Paper: ledger, subject file, notice.' },
  { name: '--black-3', hex: '#221F1C', role: 'Camera frame.' },
  { name: '--line', hex: '#3A3632', role: 'Paper edges and thin rules.' },
  { name: '--white', hex: '#ECE8E1', role: 'Text, thick rules, QR paper.' },
  { name: '--ash', hex: '#8F8A82', role: 'Labels. STANDBY stamp.' },
  { name: '--red', hex: '#C8211A', role: 'The lamp light: spine, alerts, current state.' },
  { name: '--on-red', hex: '#F6EFE6', role: 'Text printed on red.' },
  { name: '--detect', hex: '#3CE07A', role: 'Subject boxes on the camera only.' },
  { name: '--detect-ink', hex: '#06200F', role: 'Text on subject box labels.' },
]

const typeTokens = [
  { name: '--display', font: 'Oswald 700', use: 'Headings and stamps. Always printed in fake Cyrillic.', cls: 'type-display', sample: 'UNDER OBSERVATION' },
  { name: '--text', font: 'Special Elite 400', use: 'Body text, labels and typed values.', cls: 'type-text', sample: 'Subject 07 entered proximity.' },
  { name: '--osd', font: 'Galmuri11', use: 'Camera overlay only.', cls: 'type-osd', sample: 'CAM 01  REC  00:47' },
]

const sizeTokens = [
  ['--fs-1', '10'],
  ['--fs-2', '12'],
  ['--fs-3', '14'],
  ['--fs-4', '16'],
  ['--fs-5', '20'],
  ['--fs-6', '26'],
  ['--fs-7', '36'],
  ['--fs-8', '56'],
]

const spaceTokens = [
  ['--s-1', 4],
  ['--s-2', 8],
  ['--s-3', 12],
  ['--s-4', 16],
  ['--s-5', 24],
  ['--s-6', 32],
  ['--s-7', 48],
  ['--s-8', 64],
] as const

function Standards() {
  return (
    <section className="article standards" id="standards">
      <h2>
        <Faux text="STANDARDS" />
      </h2>
      <p className="article-lead">The design system. Every screen of LITTLE BROTHER uses only these values and parts.</p>

      <h3 className="std-title">Colour</h3>
      <ul className="swatch-list">
        {colorTokens.map((t) => (
          <li key={t.name}>
            <span className="swatch" style={{ background: `var(${t.name})` }} />
            <code>{t.name.slice(2)}</code>
            <span className="swatch-hex">{t.hex}</span>
            <span className="swatch-role">{t.role}</span>
          </li>
        ))}
      </ul>
      <p className="std-note">Red and white may be used with transparency for glows, tape and shadows. No other colours.</p>

      <h3 className="std-title">Type</h3>
      <ul className="type-list">
        {typeTokens.map((t) => (
          <li key={t.name}>
            <div className="type-meta">
              <code>{t.name.slice(2)}</code>
              <span>{t.font}</span>
              <span className="swatch-role">{t.use}</span>
            </div>
            <p className={t.cls}>{t.cls === 'type-display' ? <Faux text={t.sample} /> : t.sample}</p>
          </li>
        ))}
      </ul>
      <dl className="token-row">
        {sizeTokens.map(([n, v]) => (
          <div key={n}>
            <dt>
              <code>{n.slice(2)}</code>
            </dt>
            <dd>{v}px</dd>
          </div>
        ))}
      </dl>
      <p className="std-note">Letter spacing is 0.03em for Oswald headings and 0 for text. Line height is 1 for headings and 1.45 for text.</p>

      <h3 className="std-title">Spacing and radius</h3>
      <ul className="space-list">
        {spaceTokens.map(([n, v]) => (
          <li key={n}>
            <code>{n.slice(2)}</code>
            <span className="space-bar" style={{ width: v }} />
            <span>{v}px</span>
          </li>
        ))}
      </ul>
      <p className="std-note">
        Radius is 0 everywhere: paper, frames and boxes have square corners. The only round shapes are seals and the
        holes of the mark.
      </p>

      <h3 className="std-title">Components</h3>
      <ul className="component-list">
        <li>
          <div className="specimen">
            <Mark size={56} />
          </div>
          <div>
            <h4>
              <Faux text="SEAL" />
            </h4>
            <p>The perforated front of the lamp, one hole watching. Used on the spine, approval seals and the proximity alert.</p>
          </div>
        </li>
        <li>
          <div className="specimen">
            <span className="status-stamp std-stamp">
              <Faux text="WATCHING" />
            </span>
          </div>
          <div>
            <h4>
              <Faux text="STATE STAMP" />
            </h4>
            <p>Shows the current state. Ash for STANDBY, white for WATCHING, red for PROXIMITY.</p>
          </div>
        </li>
        <li>
          <div className="specimen">
            <span className="std-checks">
              <Check checked label="AUTO" />
              <Check checked={false} label="PROXIMITY" />
            </span>
          </div>
          <div>
            <h4>
              <Faux text="CHECK BOX" />
            </h4>
            <p>Every control on the screen. A red X is typed in when it is on.</p>
          </div>
        </li>
        <li>
          <div className="specimen">
            <Tally count={7} />
          </div>
          <div>
            <h4>
              <Faux text="TALLY" />
            </h4>
            <p>Counts of people. Four strokes and a fifth across, next to a typed number.</p>
          </div>
        </li>
        <li>
          <div className="specimen">
            <Redact>BUREAU 3</Redact>
          </div>
          <div>
            <h4>
              <Faux text="REDACTION BAR" />
            </h4>
            <p>Hides what the ministry does not disclose.</p>
          </div>
        </li>
        <li>
          <div className="specimen">
            <span className="std-box">
              <span className="subject-label">SUBJECT 07&nbsp;&nbsp;00:12</span>
            </span>
          </div>
          <div>
            <h4>
              <Faux text="SUBJECT BOX" />
            </h4>
            <p>Drawn around each detected person on the camera. The only green on the screen.</p>
          </div>
        </li>
      </ul>
    </section>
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
      <Spine sub="MINISTRY OF OBSERVATION" />

      <div className="dossier-body">
        <aside className="file-card">
          {/* 폰에서는 책등 대신 서류 맨 위에 인쇄된 머리글 */}
          <div className="letterhead">
            <p className="letterhead-title">
              <Mark size={30} />
              <Faux text="LITTLE BROTHER" />
            </p>
            <p className="letterhead-sub">MINISTRY OF OBSERVATION</p>
          </div>
          <div className="file-top">
            <div className="file-id">
              <p className="file-label">
                <Faux text="SUBJECT FILE" />
              </p>
              <p className="file-no">No. {file.no}</p>
            </div>
            <Approval state={live.state} />
          </div>

          <div className="file-photo">
            <CameraStage stream={isController ? stream : null} image={isController || live.resting ? null : image} live={live}>
              {waiting && (
                <CameraMessage
                  title="CONTROL ROOM CLOSED"
                  body={
                    channelConfigured()
                      ? 'The lamp keeps watching on its own. The live feed returns when the control room is on duty.'
                      : 'Supabase is not configured.'
                  }
                />
              )}
              {stopped && <CameraMessage title="BROADCAST STOPPED" body="The broadcast was stopped by the operator." />}
              {!waiting && !stopped && live.resting && (
                <CameraMessage title="CAMERA RESTING" body="No one in the room. The camera checks again every 20 seconds and wakes when someone comes close." />
              )}
            </CameraStage>
            <p className={`stamp is-${live.state}`}>
              <Faux text={current.label} />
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
            SEE ALSO: CONTROL ROOM
          </a>
        </aside>

        <article className="report">
          {/* 벽에 테이프로 붙인 공고문: 메인 컨셉 */}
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
              <p className="concept">
                LITTLE BROTHER is a lamp that watches a room and files everyone who enters it as a number.
              </p>
            </div>
          </section>

          {/* 키워드 3개: 방문자가 겪는 순서대로 */}
          <section className="article">
            <h2>
              <Faux text="KEYWORDS" />
            </h2>
            <p className="article-lead">In the order a visitor meets them.</p>
            <ol className="keyword-list">
              <li>
                <span className="keyword-no">1</span>
                <div>
                  <h3>
                    <Faux text="OBSERVE" />
                  </h3>
                  <p>A camera hidden behind one of the holes finds each person in the room.</p>
                  <dl className="pair">
                    <div>
                      <dt>LAMP</dt>
                      <dd>The camera stays out of sight behind the perforated front. The light rises to the middle level.</dd>
                    </div>
                    <div>
                      <dt>SCREEN</dt>
                      <dd>Each person is boxed in green and given a subject number.</dd>
                    </div>
                  </dl>
                </div>
              </li>
              <li>
                <span className="keyword-no">2</span>
                <div>
                  <h3>
                    <Faux text="APPROACH" />
                  </h3>
                  <p>The motion sensor reacts when someone comes within about 3 m.</p>
                  <dl className="pair">
                    <div>
                      <dt>LAMP</dt>
                      <dd>The red light goes to full strength and pulses in time with the screen.</dd>
                    </div>
                    <div>
                      <dt>SCREEN</dt>
                      <dd>A PROXIMITY stamp, a red pulse and noise across the screen. Android phones vibrate.</dd>
                    </div>
                  </dl>
                </div>
              </li>
              <li>
                <span className="keyword-no">3</span>
                <div>
                  <h3>
                    <Faux text="FILE" />
                  </h3>
                  <p>Every visit is written down as a number and a time. Faces are never saved.</p>
                  <dl className="pair">
                    <div>
                      <dt>LAMP</dt>
                      <dd>Black panels and a black base, like official equipment.</dd>
                    </div>
                    <div>
                      <dt>SCREEN</dt>
                      <dd>The subject file, the observation ledger, tally marks and the approval box.</dd>
                    </div>
                  </dl>
                </div>
              </li>
            </ol>
          </section>

          <section className="article">
            <h2>
              <Faux text="OPERATION" />
            </h2>
            <ol className="operation-list">
              <li className={live.state === 'idle' ? 'is-current' : ''}>
                <strong>
                  <Faux text="STANDBY" />
                </strong>
                <span>No one in the room. The lamp stays on, dim and red.</span>
              </li>
              <li className={live.state === 'observing' ? 'is-current' : ''}>
                <strong>
                  <Faux text="WATCHING" />
                </strong>
                <span>The camera finds a person. The lamp brightens one step and the person gets a number.</span>
              </li>
              <li className={live.state === 'near' ? 'is-current' : ''}>
                <strong>
                  <Faux text="PROXIMITY" />
                </strong>
                <span>The sensor detects someone close. The lamp pulses at full red and every screen shows the alert.</span>
              </li>
            </ol>
          </section>

          {/* 하드웨어와 화면이 어떻게 이어지는지 */}
          <section className="article">
            <h2>
              <Faux text="LAMP AND SCREEN" />
            </h2>
            <dl className="spec-list link-list">
              <div>
                <dt>COLOUR</dt>
                <dd>
                  The black panels and base and the red light become the two colours of the screen, and the silver frame
                  becomes its white rules. Red appears only where the lamp itself would glow: the spine, alerts and the
                  current state.
                </dd>
              </div>
              <div>
                <dt>SENSORS</dt>
                <dd>
                  The camera means someone is seen, so the screen draws a box. The motion sensor means someone is close,
                  so the screen stamps PROXIMITY.
                </dd>
              </div>
              <div>
                <dt>FORM</dt>
                <dd>
                  <span className="form-motif">
                    <Mark size={40} />
                    <span>
                      The front of the lamp is a square full of holes, and one of them hides the camera. You cannot
                      tell which. That square, with one hole that watches, is the ministry's seal on stamps, the spine
                      and the alert.
                    </span>
                  </span>
                </dd>
              </div>
              <div>
                <dt>NAMES</dt>
                <dd>The lamp's three light levels and the screen's three states share one set of names: STANDBY, WATCHING and PROXIMITY.</dd>
              </div>
            </dl>
          </section>

          {/* 하드웨어와 이어지는 소프트웨어 */}
          <section className="article">
            <h2>
              <Faux text="SOFTWARE" />
            </h2>
            <dl className="spec-list">
              <div>
                <dt>SCREENS</dt>
                <dd>
                  CONTROL ROOM runs on the laptop next to the lamp: camera, ledger and lamp controls. SUBJECT FILE opens
                  on a phone from the QR code and shows the same feed and state.
                </dd>
              </div>
              <div>
                <dt>THEME</dt>
                <dd>
                  Paperwork of a fictional ministry. Forms, stamps, a ledger clipped to the monitor and redacted lines.
                  Headings are printed in fake Cyrillic.
                </dd>
              </div>
              <div>
                <dt>DETECTION</dt>
                <dd>OBSERVE: the browser finds people in the camera image and numbers them.</dd>
              </div>
              <div>
                <dt>ALERT</dt>
                <dd>APPROACH: the lamp, the laptop and every phone show the proximity alert at the same moment.</dd>
              </div>
              <div>
                <dt>SUBJECT FILE</dt>
                <dd>FILE: each phone that scans the QR code is issued a file with its own number, a live log and a tally of visits.</dd>
              </div>
            </dl>
          </section>

          <section className="article">
            <h2>
              <Faux text="SPECIFICATIONS" />
            </h2>
            <dl className="spec-list">
              <div>
                <dt>HOUSING</dt>
                <dd>Aluminium profile cube with black perforated panels, camera hidden behind the front</dd>
              </div>
              <div>
                <dt>CAMERA</dt>
                <dd>5 MP USB camera (OV5640)</dd>
              </div>
              <div>
                <dt>SENSOR</dt>
                <dd>PIR motion sensor, range about 3 m</dd>
              </div>
              <div>
                <dt>CONTROL</dt>
                <dd>Arduino UNO, connected to the laptop by USB</dd>
              </div>
              <div>
                <dt>LIGHT</dt>
                <dd>Red LED strip, three levels</dd>
              </div>
              <div>
                <dt>ARCHIVE</dt>
                <dd>
                  <Redact>Central server, Bureau 3</Redact> (face images excluded)
                </dd>
              </div>
            </dl>
          </section>

          {/* 중간고사 대비 개선점과 계획 대비 변경점 */}
          <section className="article">
            <h2>
              <Faux text="CHANGES" />
            </h2>
            <div className="change-cols">
              <div>
                <h3 className="change-title">Since the midterm</h3>
                <ol className="change-list">
                  <li>A camera was added. The lamp now recognises people as well as motion.</li>
                  <li>The light changed from on and off to three levels of red.</li>
                  <li>The lamp and the laptop now talk both ways over USB.</li>
                </ol>
              </div>
              <div>
                <h3 className="change-title">Since the plan</h3>
                <ol className="change-list">
                  <li>The name changed from NIGHT SHIFT to LITTLE BROTHER when the concept moved to a lamp that watches.</li>
                  <li>The phone receives two still images per second in place of live video, to stay within the free Supabase plan.</li>
                  <li>After feedback, the screen was redesigned from a dark dashboard into ministry paperwork.</li>
                </ol>
              </div>
            </div>
          </section>

          <section className="article">
            <h2>
              <Faux text="RECORDS" />
            </h2>
            <div className="report-stats">
              <TallyRow label="OBSERVED TODAY" count={live.stats.todayTotal} digits={3} />
              <TallyRow label="PROXIMITY EVENTS" count={live.stats.nearCount} digits={3} />
            </div>
            <ObservationLog log={live.log} limit={12} />
          </section>

          <section className="article">
            <h2>
              <Faux text="BUILT WITH" />
            </h2>
            <dl className="spec-list">
              <div>
                <dt>GITHUB</dt>
                <dd>
                  Code and deployment with GitHub Pages.{' '}
                  <a href={REPO_URL} target="_blank" rel="noreferrer">
                    github.com/ymwymw27/KIMAL
                  </a>
                </dd>
              </div>
              <div>
                <dt>SUPABASE</dt>
                <dd>Realtime broadcast from the laptop to phones</dd>
              </div>
              <div>
                <dt>FIGMA MAKE</dt>
                <dd>First draft of the screens</dd>
              </div>
              <div>
                <dt>ARDUINO</dt>
                <dd>Lamp control, linked to the browser with Web Serial</dd>
              </div>
              <div>
                <dt>TENSORFLOW.JS</dt>
                <dd>Person detection (COCO-SSD) in the laptop browser</dd>
              </div>
              <div>
                <dt>SITE</dt>
                <dd>
                  <a href={SITE_URL} target="_blank" rel="noreferrer">
                    ymwymw27.github.io/KIMAL
                  </a>
                </dd>
              </div>
            </dl>
          </section>

          <Standards />

          <footer className="notice">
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
          override={controller.override}
          onOverride={controller.setOverride}
        />
      )}
    </>
  )
}
