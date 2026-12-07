import { LOST_AFTER_MS } from '../config'
import type { Subject } from './types'

type Box = { x: number; y: number; w: number; h: number }
type Track = Subject & { lastSeen: number }

export type TrackerEvent =
  | { type: 'enter'; id: number; at: number }
  | { type: 'leave'; id: number; at: number; seconds: number }

function iou(a: Box, b: Box) {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const union = a.w * a.h + b.w * b.h - inter
  return union > 0 ? inter / union : 0
}

// 프레임마다 들어오는 사람 박스에 번호를 붙여 계속 같은 사람으로 따라간다.
export class Tracker {
  private tracks: Track[] = []
  private nextId = 1

  get total() {
    return this.nextId - 1
  }

  update(boxes: Box[], now: number): TrackerEvent[] {
    const events: TrackerEvent[] = []
    const unmatched = new Set(this.tracks.map((_, i) => i))

    for (const box of boxes) {
      let best = -1
      let bestScore = 0.15
      for (const i of unmatched) {
        const score = iou(this.tracks[i], box)
        if (score > bestScore) {
          best = i
          bestScore = score
        }
      }

      if (best >= 0) {
        const t = this.tracks[best]
        t.x += (box.x - t.x) * 0.6
        t.y += (box.y - t.y) * 0.6
        t.w += (box.w - t.w) * 0.6
        t.h += (box.h - t.h) * 0.6
        t.lastSeen = now
        unmatched.delete(best)
      } else {
        const id = this.nextId++
        this.tracks.push({ id, ...box, since: now, lastSeen: now })
        events.push({ type: 'enter', id, at: now })
      }
    }

    this.tracks = this.tracks.filter((t) => {
      if (now - t.lastSeen <= LOST_AFTER_MS) return true
      events.push({ type: 'leave', id: t.id, at: now, seconds: (t.lastSeen - t.since) / 1000 })
      return false
    })

    return events
  }

  subjects(): Subject[] {
    return this.tracks.map(({ id, x, y, w, h, since }) => ({ id, x, y, w, h, since }))
  }
}
