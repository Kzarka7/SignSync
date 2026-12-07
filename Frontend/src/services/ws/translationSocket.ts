import { TranslationSocketEvent, SignRequest, RecognitionMode, LabRecognitionMode } from '../../types/message'

export interface ITranslationSocket {
  readonly endpoint?: string
  connect(onEvent: (event: TranslationSocketEvent) => void): void
  disconnect(): void
  sendControl(action: 'end-session' | 'export'): void
  sendSign(request: SignRequest): boolean
}

class RealTranslationSocket implements ITranslationSocket {
  constructor(private mode: RecognitionMode | LabRecognitionMode = 'v5', private diagnostics = false) {}
  private socket: WebSocket | null = null

  get endpoint() {
    // A relative VITE_WS_URL (e.g. "/ws/translate", used when the backend
    // serves the built app on one PC) resolves against this page's host.
    const page = typeof location === 'undefined' ? null : location
    const sameHost = page ? `${page.protocol === 'https:' ? 'wss' : 'ws'}://${page.host}/` : 'ws://localhost:8000/'
    const url = new URL(import.meta.env.VITE_WS_URL ?? 'ws://localhost:8000/ws/translate', sameHost)
    url.searchParams.set('model', this.mode)
    if (this.diagnostics) url.searchParams.set('diagnostics', '1')
    return url.toString()
  }

  connect(onEvent: (event: TranslationSocketEvent) => void) {
    const socket = new WebSocket(this.endpoint)
    this.socket = socket
    socket.onmessage = (msg) => {
      try {
        onEvent(JSON.parse(msg.data) as TranslationSocketEvent)
      } catch {
        onEvent({ type: 'error', payload: { message: 'Invalid recognition response. Reconnect and try again.' } })
      }
    }
    socket.onerror = () => onEvent({ type: 'error', payload: { message: 'Cannot reach recognition. Start the live backend, then reconnect.' } })
    socket.onclose = () => onEvent({ type: 'status', payload: { state: 'disconnected', message: 'Recognition disconnected' } })
  }

  disconnect() {
    if (this.socket) {
      this.socket.onmessage = null
      this.socket.onerror = null
      this.socket.onclose = null
      this.socket.close()
    }
    this.socket = null
  }

  sendControl(action: 'end-session' | 'export') {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'control', action }))
    }
  }

  sendSign(request: SignRequest): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 0) return false
    this.socket.send(JSON.stringify({ type: 'sign', payload: request }))
    return true
  }
}

// Recognition always uses the real backend, independently of dashboard mocks.
export function createTranslationSocket(mode: RecognitionMode | LabRecognitionMode = 'v5', diagnostics = false): ITranslationSocket {
  return new RealTranslationSocket(mode, diagnostics)
}
