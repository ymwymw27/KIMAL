import { SERIAL_BAUD } from '../config'

// Web Serial로 아두이노와 줄 단위 문자열을 주고받는다.
// 아두이노 -> 웹: "PIR:1" 또는 "PIR:0"
// 웹 -> 아두이노: "L0"(대기) "L1"(관찰) "L2"(근접)

type SerialPortLike = {
  open: (options: { baudRate: number }) => Promise<void>
  close: () => Promise<void>
  readable: ReadableStream<Uint8Array> | null
  writable: WritableStream<Uint8Array> | null
}

export function serialSupported() {
  return typeof navigator !== 'undefined' && 'serial' in navigator
}

export class ArduinoLink {
  private port: SerialPortLike | null = null
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null
  private encoder = new TextEncoder()
  onPir: (value: boolean) => void = () => {}
  onClose: () => void = () => {}

  get connected() {
    return this.port !== null
  }

  async connect() {
    const serial = (navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }).serial
    const port = await serial.requestPort()
    await port.open({ baudRate: SERIAL_BAUD })
    this.port = port
    this.writer = port.writable!.getWriter()
    this.readLoop(port)
  }

  private async readLoop(port: SerialPortLike) {
    const reader = port.readable!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const raw of lines) {
          const line = raw.trim()
          if (line === 'PIR:1') this.onPir(true)
          if (line === 'PIR:0') this.onPir(false)
        }
      }
    } catch {
      // 케이블이 뽑히면 여기로 온다.
    } finally {
      reader.releaseLock()
      this.port = null
      this.writer = null
      this.onClose()
    }
  }

  async sendLevel(level: 0 | 1 | 2) {
    if (!this.writer) return
    try {
      await this.writer.write(this.encoder.encode(`L${level}\n`))
    } catch {
      // 연결이 끊긴 경우는 readLoop에서 정리한다.
    }
  }
}
