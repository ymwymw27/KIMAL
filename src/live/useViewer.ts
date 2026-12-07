import { useEffect, useState } from 'react'
import { channelConfigured, openReceiver } from './channel'
import { emptyLive, type LiveData } from './types'

// QR로 들어온 폰에서 돌아가는 부분. 노트북이 보낸 상태와 사진을 받기만 한다.
export function useViewer(enabled: boolean) {
  const [live, setLive] = useState<LiveData>(emptyLive)
  const [frame, setFrame] = useState<string | null>(null)
  const [lastHeard, setLastHeard] = useState(0)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (!enabled) return
    const close = openReceiver(
      (data) => {
        setLive(data)
        setLastHeard(Date.now())
      },
      (image) => {
        setFrame(image)
        setLastHeard(Date.now())
      },
    )
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      close()
      window.clearInterval(timer)
    }
  }, [enabled])

  // 5초 동안 아무것도 안 오면 송출이 끊긴 것으로 본다.
  const online = channelConfigured() && now - lastHeard < 5000
  return { live, frame: online ? frame : null, online }
}
