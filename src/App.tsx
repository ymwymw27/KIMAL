import { useEffect, useRef, useState, type ReactNode } from 'react'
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
  idle: { label: '대기', description: '감지 범위를 확인하고 있습니다.', stamp: '대기 중' },
  observing: { label: '관찰', description: '피관찰자의 위치를 기록하고 있습니다.', stamp: '관찰 중' },
  near: { label: '근접', description: '피관찰자가 장치에 접근했습니다.', stamp: '근접 경고' },
}

const slogans = [
  '감시는 보호입니다.',
  '협조하는 시민은 안전합니다.',
  '당신의 얼굴은 저장되지 않습니다. 당신의 번호는 저장됩니다.',
  '모든 방에는 조명이 있습니다.',
  '관찰에 협조해 주셔서 감사합니다.',
]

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

// 인쇄된 잉크처럼 글자 가장자리를 거칠게 만드는 필터 (제목 글자에 쓴다)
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
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        )
      })}
    </span>
  )
}

// 검열 먹줄: 글자를 검게 지운다
function Redact({ children }: { children: ReactNode }) {
  return (
    <span className="redact" aria-label="삭제됨">
      {children}
    </span>
  )
}

// 결재란: 담당, 계장은 도장, 과장은 부재
function Approval({ state }: { state: MonitorState }) {
  return (
    <table className="approval" aria-label="결재란">
      <tbody>
        <tr>
          <th>담당</th>
          <th>계장</th>
          <th>과장</th>
        </tr>
        <tr>
          <td>
            <span className="seal s1">관찰</span>
          </td>
          <td>
            <span className="seal s2">확인</span>
          </td>
          <td>{state === 'near' ? <span className="seal s3">긴급</span> : <span className="absent">부재</span>}</td>
        </tr>
      </tbody>
    </table>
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
        {subjectName(subject.id)}&nbsp;&nbsp;{locked ? '근접' : duration((now - subject.since) / 1000)}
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
      {stream && <video ref={videoRef} className="camera-feed" autoPlay muted playsInline aria-label="카메라 영상" />}
      {!stream && image && <img className="camera-feed" src={image} alt="카메라 영상" />}
      <div className="scanlines" aria-hidden="true" />
      {live.broadcasting &&
        live.subjects.map((s) => <SubjectBox key={s.id} subject={s} now={clock} locked={s.id === lockedId} />)}
      <div className="osd osd-tl">
        <span>CAM 01</span>
        <span>관찰 구역 A</span>
      </div>
      <div className="osd osd-tr">
        <span className="rec-dot" aria-hidden="true" />
        <span>녹화</span>
      </div>
      <div className="osd osd-bl">
        <span>{clockDate(clock)}</span>
        <span>{clockTime(clock)}</span>
      </div>
      <div className="osd osd-br">
        <span>인식 대상 {String(live.subjects.length).padStart(2, '0')}</span>
      </div>
      {live.state === 'near' && (
        <div className="near-band" aria-live="assertive">
          <strong>근접 감지</strong>
          <span>피관찰자가 장치에 접근했습니다</span>
        </div>
      )}
      {children}
    </div>
  )
}

function CameraMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="camera-message">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}

function ObservationLog({ log, limit }: { log: LogRecord[]; limit: number }) {
  if (!log.length) {
    return (
      <ol className="log-list">
        <li className="log-empty">아직 기록이 없습니다.</li>
      </ol>
    )
  }
  return (
    <ol className="log-list">
      {log.slice(0, limit).map((record) => (
        <li key={record.key} className={record.event.startsWith('근접') ? 'is-near' : ''}>
          <time>{record.time}</time>
          <strong>{record.subject}</strong>
          <span>{record.event}</span>
        </li>
      ))}
    </ol>
  )
}

function Ticker() {
  const line = slogans.join('     ')
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        <span>{line}</span>
        <span>{line}</span>
      </div>
    </div>
  )
}

function SensorStatus({ status, onConnect }: { status: SerialStatus; onConnect: () => void }) {
  if (status === 'disconnected') {
    return (
      <button className="head-button" type="button" onClick={onConnect}>
        인체 감지 연결
      </button>
    )
  }
  const text = { unsupported: '크롬에서 사용', connecting: '연결 중', connected: '정상' }[status]
  return (
    <p className="head-status">
      인체 감지 <b>{text}</b>
    </p>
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
  const now = useNow()
  const current = states[live.state]

  let message: { title: string; body: string } | null = null
  if (!live.broadcasting) message = { title: '송출 중지', body: '관리자 요청에 따라 영상 송출을 중지했습니다.' }
  else if (cameraStatus === 'requesting') message = { title: '카메라 권한 확인', body: '카메라 사용 권한을 확인하고 있습니다.' }
  else if (cameraStatus === 'unavailable') message = { title: '카메라 사용 불가', body: '카메라 접근 권한을 확인해 주십시오.' }

  return (
    <main className={`terminal state-${live.state}`}>
      <header className="term-head">
        <div className="head-brand">
          <p className="head-title">LITTLE BROTHER</p>
          <p className="head-sub">
            국가 관찰국
            <br />
            제01 감시 단말기
          </p>
        </div>
        <div className="head-clock">
          <p className="head-time">{clockTime(now)}</p>
          <p className="head-date">{clockDate(now)}</p>
        </div>
        <nav className="head-controls">
          <a className="head-link" href="#/view">
            피관찰자 파일
          </a>
          <SensorStatus status={serialStatus} onConnect={onConnectSerial} />
          <button className="head-button" type="button" onClick={onToggleBroadcast}>
            {live.broadcasting ? '송출 중지' : '송출 재개'}
          </button>
        </nav>
      </header>

      <div className="term-body">
        <section className="cam-panel" aria-label="카메라 관제 화면">
          <div className="cam-frame">
            <span className="corner c-tl" />
            <span className="corner c-tr" />
            <span className="corner c-bl" />
            <span className="corner c-br" />
            <CameraStage stream={stream} live={live}>
              {message && <CameraMessage {...message} />}
              {!message && !modelReady && <p className="osd osd-note">인식 준비 중</p>}
            </CameraStage>
          </div>
        </section>

        <aside className="ledger">
          <section className={`state-block is-${live.state}`}>
            <p className="state-kicker">현재 상태</p>
            <p className="state-word">{current.label}</p>
            <p className="state-desc">{current.description}</p>
          </section>

          <section className="ledger-stats">
            <div className="ledger-row">
              <span>현재 피관찰자</span>
              <strong>{String(live.stats.current).padStart(2, '0')}</strong>
            </div>
            <div className="ledger-row">
              <span>오늘 관찰된 인원</span>
              <strong>{String(live.stats.todayTotal).padStart(3, '0')}</strong>
            </div>
            <div className="ledger-row">
              <span>평균 관찰 시간</span>
              <strong>{duration(live.stats.avgSeconds)}</strong>
            </div>
          </section>

          <section className="ledger-log">
            <p className="ledger-title">관찰 일지</p>
            <ObservationLog log={live.log} limit={14} />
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
      {live.state === 'near' && (
        <div className="near-alert" role="alert">
          <strong>근접 감지</strong>
          <span>피관찰자가 장치에 접근했습니다.</span>
          <time>{live.nearSince ? clockTime(live.nearSince) : ''}</time>
        </div>
      )}
      <header className="dossier-head">
        <p className="head-title">LITTLE BROTHER</p>
        <p className="dossier-head-sub">국가 관찰국 피관찰자 파일</p>
        <a className="head-link monitor-return-link" href="#/">
          관제 화면
        </a>
      </header>

      <div className="dossier-body">
        <aside className="file-card">
          <div className="file-top">
            <div className="file-id">
              <p className="file-form">국관 제7호 서식</p>
              <p className="file-label">피관찰자 파일</p>
              <p className="file-no">No. {file.no}</p>
            </div>
            <Approval state={live.state} />
          </div>

          <div className="file-photo">
            <CameraStage stream={isController ? stream : null} image={isController ? null : image} live={live}>
              {waiting && (
                <CameraMessage
                  title="송출 대기"
                  body={
                    channelConfigured()
                      ? '관제 장치가 송출을 시작하면 영상이 표시됩니다.'
                      : 'Supabase 설정이 필요합니다.'
                  }
                />
              )}
              {stopped && <CameraMessage title="송출 중지" body="관리자 요청에 따라 영상 송출을 중지했습니다." />}
            </CameraStage>
            <p className={`stamp is-${live.state}`}>{current.stamp}</p>
          </div>

          <dl className="file-fields">
            <div>
              <dt>성명</dt>
              <dd>
                <Typed text="미확인" />
              </dd>
            </div>
            <div>
              <dt>얼굴</dt>
              <dd>
                <Typed text="저장하지 않음" />
              </dd>
            </div>
            <div>
              <dt>분류</dt>
              <dd>
                <Typed text="일반 시민" />
              </dd>
            </div>
            <div>
              <dt>파일 발급</dt>
              <dd>
                <Typed text={`${clockDate(file.issued)} ${clockTime(file.issued)}`} />
              </dd>
            </div>
            <div>
              <dt>담당 부서</dt>
              <dd>
                국가 관찰국 <Redact>제3관찰</Redact>과
              </dd>
            </div>
            <div>
              <dt>현재 상태</dt>
              <dd className="field-state">{current.label}</dd>
            </div>
          </dl>

          <div className="file-log">
            <p className="ledger-title">최근 기록</p>
            <ObservationLog log={live.log} limit={4} />
          </div>
        </aside>

        <article className="report">
          <section className="declare">
            <p className="declare-text">
              <span className="declare-line">이 공간은</span>
              <span className="declare-line declare-slab">관찰되고 있습니다.</span>
            </p>
            <p className="declare-sub">이 문서는 당신이 이 페이지를 연 순간 발급되었습니다.</p>
          </section>

          <section className="article">
            <p className="article-no">제1조</p>
            <h2>개요</h2>
            <div className="article-body">
              <p>빅브라더는 이제 거대하지 않습니다. 방 안의 조명 하나만큼 작아졌습니다.</p>
              <p>
                LITTLE BROTHER는 알루미늄 프로파일로 짠 정육면체 조명입니다. 위에서 붙잡힌 채 공중에 떠 있고,
                타공판 안쪽에는 작은 카메라와 인체 감지 센서가 들어 있습니다.
              </p>
              <p>장치는 사람을 이름이나 얼굴이 아닌 번호와 위치로 기록합니다. 가까이 다가올수록 조명은 붉어집니다.</p>
              <p>
                본 장치와 같은 조명은 현재 <Redact>서울 시내 공공</Redact> 시설 <Redact>1,240</Redact>곳에 설치되어 있습니다.
              </p>
            </div>
          </section>

          <section className="article">
            <p className="article-no">제2조</p>
            <h2>장비 사양</h2>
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
              <div>
                <dt>기록 보관</dt>
                <dd>
                  <Redact>국가 관찰국 중앙 서버</Redact> (얼굴 이미지 제외)
                </dd>
              </div>
            </dl>
          </section>

          <section className="article">
            <p className="article-no">제3조</p>
            <h2>작동 방식</h2>
            <ol className="operation-list">
              <li className={live.state === 'idle' ? 'is-current' : ''}>
                <strong>대기</strong>
                <span>아무도 없을 때도 조명은 어둡고 붉게 켜져 있습니다.</span>
              </li>
              <li className={live.state === 'observing' ? 'is-current' : ''}>
                <strong>관찰</strong>
                <span>카메라가 사람을 인식하면 조명이 한 단계 밝아지고, 번호를 붙여 초록 박스로 위치를 기록합니다.</span>
              </li>
              <li className={live.state === 'near' ? 'is-current' : ''}>
                <strong>근접</strong>
                <span>
                  센서가 가까이 다가온 사람을 감지하면 조명이 가장 밝은 붉은빛으로 고정되고 화면에 경고가 표시됩니다.
                </span>
              </li>
            </ol>
          </section>

          <section className="article">
            <p className="article-no">제4조</p>
            <h2>관찰 기록</h2>
            <div className="report-stats">
              <div>
                <span>오늘 관찰된 인원</span>
                <strong>{String(live.stats.todayTotal).padStart(3, '0')}</strong>
              </div>
              <div>
                <span>근접 횟수</span>
                <strong>{String(live.stats.nearCount).padStart(3, '0')}</strong>
              </div>
            </div>
            <ObservationLog log={live.log} limit={12} />
          </section>

          <footer className="notice">
            <p className="article-no">부칙</p>
            <p>본 장치는 얼굴 이미지를 저장하지 않습니다. 기록은 번호와 시각만 남습니다.</p>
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
