import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'
import type { LiveData } from './types'

// Supabase Realtime Broadcast: 저장하지 않고 지금 접속한 사람들에게만 바로 전달한다.
// 노트북(관제 화면)이 보내고, QR로 들어온 폰(보고서 페이지)이 받는다.

const CHANNEL = 'little-brother'

export function channelConfigured() {
  return SUPABASE_URL.startsWith('https://') && SUPABASE_KEY.length > 20
}

let client: SupabaseClient | null = null

function newChannel(): RealtimeChannel | null {
  if (!channelConfigured()) return null
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY)
  return client.channel(CHANNEL, { config: { broadcast: { self: false, ack: false } } })
}

export function openSender(onStatus: (ok: boolean) => void) {
  const channel = newChannel()
  if (!channel) {
    onStatus(false)
    return null
  }
  let ready = false
  channel.subscribe((status) => {
    ready = status === 'SUBSCRIBED'
    onStatus(ready)
  })
  return {
    sendLive(live: LiveData) {
      if (ready) channel.send({ type: 'broadcast', event: 'live', payload: live })
    },
    sendFrame(image: string) {
      if (ready) channel.send({ type: 'broadcast', event: 'frame', payload: { image } })
    },
    close() {
      client?.removeChannel(channel)
    },
  }
}

export function openReceiver(onLive: (live: LiveData) => void, onFrame: (image: string) => void) {
  const channel = newChannel()
  if (!channel) return () => {}
  channel
    .on('broadcast', { event: 'live' }, ({ payload }) => onLive(payload as LiveData))
    .on('broadcast', { event: 'frame' }, ({ payload }) => onFrame((payload as { image: string }).image))
    .subscribe()
  return () => {
    client?.removeChannel(channel)
  }
}
