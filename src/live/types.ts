export type MonitorState = 'idle' | 'observing' | 'near'

export type Subject = {
  id: number
  // 영상 크기에 대한 비율(0~1)
  x: number
  y: number
  w: number
  h: number
  since: number
}

export type LogRecord = {
  key: string
  time: string
  subject: string
  event: string
}

export type LiveData = {
  state: MonitorState
  subjects: Subject[]
  nearSince: number | null
  log: LogRecord[]
  stats: {
    current: number
    todayTotal: number
    avgSeconds: number
    nearCount: number
  }
  broadcasting: boolean
  // 전시 대기 모드: 사람이 한동안 없어서 카메라를 꺼 둔 상태
  resting?: boolean
  sentAt: number
}

export const emptyLive: LiveData = {
  state: 'idle',
  subjects: [],
  nearSince: null,
  log: [],
  stats: { current: 0, todayTotal: 0, avgSeconds: 0, nearCount: 0 },
  broadcasting: true,
  sentAt: 0,
}

export function subjectName(id: number) {
  return `SUBJECT ${String(id).padStart(3, '0')}`
}

export function clockTime(ms: number) {
  const d = new Date(ms)
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
}

export function clockDate(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function duration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
