/**
 * Voice session layer.
 *
 * `VoiceSession` is the single interface the UI talks to. Two implementations:
 *
 *  - `PipecatVoiceSession` (LIVE): uses the official Pipecat client SDK
 *    (@pipecat-ai/client-js + @pipecat-ai/websocket-transport) to connect to the
 *    Python Pipecat bot at VITE_VOICE_WS_URL. Mic capture, audio playback,
 *    transcripts and audio levels all come from Pipecat — the UI never opens its
 *    own microphone in this mode.
 *
 *  - `DemoVoiceSession` (DEMO): a local, scripted receptionist (see demoAgent.ts)
 *    for testing the UI without backend credentials. Patient input is typed, or
 *    spoken via the browser's SpeechRecognition when available. Microphone level
 *    is real when permission is granted; the assistant's "speaking" level is a
 *    SIMULATION and is reported as such via `audioSource`.
 */
import type { CallStatus, MicPermission, TranscriptMessage, VoiceMode } from '@/types'
import { uid } from '@/utils/utils'
import { DemoReceptionist, type DemoClinicTools } from './demoAgent'

export type ClinicEvent =
  | { type: 'appointment_booked'; appointmentId?: string; doctorName: string; date: string; time: string }
  | { type: 'appointment_cancelled'; appointmentId?: string; doctorName: string; date: string; time: string }
  | { type: 'availability_checked'; doctorName?: string; speciality?: string; date?: string }

export interface AudioLevels {
  input: number // 0..1 patient mic
  output: number // 0..1 assistant playback
}

/** Where each audio level comes from — so the UI never presents a simulation as real audio. */
export interface AudioSource {
  input: 'pipecat' | 'microphone' | 'none'
  output: 'pipecat' | 'simulated' | 'none'
}

export interface VoiceSessionHandlers {
  onStatus(status: CallStatus): void
  /** Insert or replace (same id) a transcript message. */
  onTranscript(message: TranscriptMessage): void
  onAudioLevel(levels: Partial<AudioLevels>): void
  onMicPermission(permission: MicPermission): void
  onClinicEvent(event: ClinicEvent): void
  onError(message: string): void
}

export interface VoiceSession {
  readonly mode: VoiceMode
  readonly audioSource: AudioSource
  start(): Promise<void>
  end(): Promise<void>
  setMuted(muted: boolean): void
  sendText(text: string): Promise<void>
}

export interface VoiceSessionOptions {
  echoCancellation: boolean
  noiseSuppression: boolean
  language: string
  speakResponses: boolean
  browserSpeechInput: boolean
  outputVolume: number // 0-100
}

// ───────────────────────────── Shared helpers ─────────────────────────────

export async function queryMicPermission(): Promise<MicPermission> {
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported'
  try {
    const status = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
    if (!status) return 'unknown'
    return status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'prompt'
  } catch {
    return 'unknown' // Firefox / Safari may not support querying microphone permission
  }
}

/**
 * Parses an RTVI server message into a ClinicEvent. Expected backend payload
 * (sent with `RTVIServerMessageFrame`):  { "type": "appointment_booked", "data": {...} }
 */
export function parseClinicEvent(raw: unknown): ClinicEvent | null {
  if (!raw || typeof raw !== 'object') return null
  const msg = raw as { type?: string; data?: Record<string, unknown> }
  const d = msg.data ?? {}
  const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '')
  switch (msg.type) {
    case 'appointment_booked':
    case 'appointment_cancelled':
      return { type: msg.type, appointmentId: str('appointment_id') || undefined, doctorName: str('doctor_name'), date: str('date'), time: str('time') }
    case 'availability_checked':
      return { type: 'availability_checked', doctorName: str('doctor_name') || undefined, speciality: str('speciality') || undefined, date: str('date') || undefined }
    default:
      return null
  }
}

// ───────────────────────────── LIVE: Pipecat ─────────────────────────────

type PipecatClientInstance = import('@pipecat-ai/client-js').PipecatClient

export class PipecatVoiceSession implements VoiceSession {
  readonly mode = 'live' as const
  readonly audioSource: AudioSource = { input: 'pipecat', output: 'pipecat' }
  private client: PipecatClientInstance | null = null
  private botMessageId: string | null = null
  private userMessageId: string | null = null
  private ended = false
  private wsUrl: string
  private handlers: VoiceSessionHandlers

  constructor(wsUrl: string, handlers: VoiceSessionHandlers) {
    this.wsUrl = wsUrl
    this.handlers = handlers
  }

  async start() {
    const h = this.handlers
    h.onStatus('initializing')
    h.onMicPermission(await queryMicPermission())

    // Lazy-load the SDK so demo-only users don't download it.
    const [{ PipecatClient }, { WebSocketTransport }] = await Promise.all([
      import('@pipecat-ai/client-js'),
      import('@pipecat-ai/websocket-transport'),
    ])
    if (this.ended) return

    const botText: string[] = []
    this.client = new PipecatClient({
      transport: new WebSocketTransport(),
      enableMic: true,
      enableCam: false,
      callbacks: {
        onTransportStateChanged: (state) => {
          if (state === 'initializing' || state === 'initialized') h.onStatus('initializing')
          else if (state === 'authenticating' || state === 'authenticated' || state === 'connecting' || state === 'connected') h.onStatus('connecting')
          else if (state === 'ready') h.onStatus('listening')
          else if (state === 'error') h.onStatus('error')
        },
        onDisconnected: () => {
          if (!this.ended) {
            this.ended = true
            h.onStatus('ended')
          }
        },
        onMicUpdated: () => h.onMicPermission('granted'),
        onDeviceError: () => {
          h.onMicPermission('denied')
          h.onError('Microphone unavailable. Check browser permissions — you can still type messages.')
        },
        onUserStartedSpeaking: () => h.onStatus('listening'),
        onUserStoppedSpeaking: () => h.onStatus('processing'),
        onBotStartedSpeaking: () => h.onStatus('speaking'),
        onBotStoppedSpeaking: () => {
          this.botMessageId = null
          botText.length = 0
          h.onStatus('listening')
        },
        onLocalAudioLevel: (level) => h.onAudioLevel({ input: level }),
        onRemoteAudioLevel: (level) => h.onAudioLevel({ output: level }),
        onUserTranscript: (data) => {
          if (!this.userMessageId) this.userMessageId = uid('u')
          h.onTranscript({ id: this.userMessageId, role: 'user', text: data.text, timestamp: data.timestamp || new Date().toISOString(), interim: !data.final })
          if (data.final) this.userMessageId = null
        },
        onBotOutput: (data) => {
          if (!data.text?.trim()) return
          // Aggregate sentence chunks into one bubble per bot turn.
          if (!this.botMessageId) this.botMessageId = uid('a')
          botText.push(data.text.trim())
          h.onTranscript({ id: this.botMessageId, role: 'assistant', text: botText.join(' '), timestamp: new Date().toISOString() })
        },
        onServerMessage: (data) => {
          const event = parseClinicEvent(data)
          if (event) h.onClinicEvent(event)
        },
        onError: (message) => {
          const data = message.data as { message?: string } | undefined
          h.onError(data?.message ?? 'Voice session error')
        },
      },
    })

    try {
      await this.client.initDevices()
      if (this.ended) return
      await this.client.connect({ wsUrl: this.wsUrl })
    } catch (err) {
      if (this.ended) return
      h.onStatus('error')
      h.onError(err instanceof Error ? `Could not connect to the voice server: ${err.message}` : 'Could not connect to the voice server.')
      await this.end(true)
    }
  }

  setMuted(muted: boolean) {
    this.client?.enableMic(!muted)
  }

  async sendText(text: string) {
    if (!this.client) return
    this.handlers.onTranscript({ id: uid('u'), role: 'user', text, timestamp: new Date().toISOString() })
    await this.client.sendText(text)
  }

  async end(silent = false) {
    const wasEnded = this.ended
    this.ended = true
    try {
      await this.client?.disconnect()
    } catch {
      /* already closed */
    }
    this.client = null
    this.handlers.onAudioLevel({ input: 0, output: 0 })
    if (!silent && !wasEnded) this.handlers.onStatus('ended')
  }
}

// ───────────────────────────── DEMO: local simulation ─────────────────────────────

interface BrowserSpeechRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type SpeechRecognitionCtor = new () => BrowserSpeechRecognition

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const browserSpeechInputSupported = () => typeof window !== 'undefined' && getSpeechRecognition() !== null

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class DemoVoiceSession implements VoiceSession {
  readonly mode = 'demo' as const
  audioSource: AudioSource = { input: 'none', output: 'simulated' }

  private agent: DemoReceptionist
  private stream: MediaStream | null = null
  private audioCtx: AudioContext | null = null
  private raf = 0
  private simTimer = 0
  private recognition: BrowserSpeechRecognition | null = null
  private muted = false
  private ended = false
  private busy = false
  private queue: Promise<void> = Promise.resolve()
  private recognitionUserId: string | null = null
  private handlers: VoiceSessionHandlers
  private options: VoiceSessionOptions

  constructor(handlers: VoiceSessionHandlers, tools: DemoClinicTools, options: VoiceSessionOptions) {
    this.handlers = handlers
    this.options = options
    this.agent = new DemoReceptionist(tools, (e) => handlers.onClinicEvent(e))
  }

  async start() {
    const h = this.handlers
    h.onStatus('initializing')
    await this.setupMicrophone()
    if (this.ended) return
    h.onStatus('connecting')
    await wait(1100)
    if (this.ended) return
    await this.say(this.agent.greeting())
    this.startRecognition()
  }

  private async setupMicrophone() {
    const h = this.handlers
    if (!navigator.mediaDevices?.getUserMedia) {
      h.onMicPermission('unsupported')
      return
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: this.options.echoCancellation, noiseSuppression: this.options.noiseSuppression },
      })
      this.audioSource = { ...this.audioSource, input: 'microphone' }
      h.onMicPermission('granted')
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.audioCtx = new Ctx()
      const source = this.audioCtx.createMediaStreamSource(this.stream)
      const analyser = this.audioCtx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      let last = 0
      const tick = (t: number) => {
        this.raf = requestAnimationFrame(tick)
        if (t - last < 40) return
        last = t
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / buf.length)
        h.onAudioLevel({ input: this.muted ? 0 : Math.min(1, rms * 4) })
      }
      this.raf = requestAnimationFrame(tick)
    } catch (err) {
      const denied = err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError')
      h.onMicPermission(denied ? 'denied' : 'unsupported')
      h.onError(denied ? 'Microphone access was blocked. Demo continues in text mode — type your messages below.' : 'No microphone found. Demo continues in text mode.')
    }
  }

  private startRecognition() {
    const Ctor = getSpeechRecognition()
    if (!this.options.browserSpeechInput || !Ctor || !this.stream || this.ended) return
    const rec = new Ctor()
    rec.lang = this.options.language
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      if (this.muted || this.busy) return
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        const text = r[0].transcript.trim()
        if (!text) continue
        if (!this.recognitionUserId) this.recognitionUserId = uid('u')
        const id = this.recognitionUserId
        this.handlers.onTranscript({ id, role: 'user', text, timestamp: new Date().toISOString(), interim: !r.isFinal })
        if (r.isFinal) {
          this.recognitionUserId = null
          if (!this.busy) void this.respond(text) // ignore speech captured while the assistant talks (echo)
        }
      }
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') this.handlers.onError('Browser speech recognition is blocked — type your messages instead.')
    }
    rec.onend = () => {
      // Chrome stops continuous recognition periodically; restart while the call is live.
      if (!this.ended && this.recognition === rec) {
        try {
          rec.start()
        } catch {
          /* already started */
        }
      }
    }
    try {
      rec.start()
      this.recognition = rec
    } catch {
      this.recognition = null
    }
  }

  private async say(text: string) {
    if (this.ended) return
    const h = this.handlers
    h.onTranscript({ id: uid('a'), role: 'assistant', text, timestamp: new Date().toISOString() })
    h.onStatus('speaking')

    // SIMULATED assistant output level (no real TTS audio stream in demo mode).
    const startedAt = performance.now()
    this.simTimer = window.setInterval(() => {
      const t = (performance.now() - startedAt) / 1000
      const level = 0.35 + 0.25 * Math.sin(t * 9) * Math.sin(t * 2.3) + 0.15 * Math.random()
      h.onAudioLevel({ output: Math.max(0, Math.min(1, level)) })
    }, 50)

    const estimated = this.options.speakResponses ? Math.min(9000, 900 + text.length * 48) : Math.min(4000, 600 + text.length * 22)
    if (this.options.speakResponses && 'speechSynthesis' in window) {
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = this.options.language
        u.volume = this.options.outputVolume / 100
        u.rate = 1.02
        const done = () => resolve()
        u.onend = done
        u.onerror = done
        window.speechSynthesis.cancel()
        window.speechSynthesis.speak(u)
        setTimeout(done, estimated + 6000) // safety net if onend never fires
      })
    } else {
      await wait(estimated)
    }

    clearInterval(this.simTimer)
    h.onAudioLevel({ output: 0 })
    if (!this.ended) h.onStatus(this.agent.wantsToHangUp ? 'ended' : 'listening')
    if (this.agent.wantsToHangUp) await this.end(true)
  }

  /** Typed messages are queued so nothing is dropped while the assistant is still talking. */
  private respond(text: string): Promise<void> {
    this.queue = this.queue.then(() => this.respondNow(text))
    return this.queue
  }

  private async respondNow(text: string) {
    if (this.ended) return
    this.busy = true
    this.handlers.onStatus('processing')
    try {
      const [reply] = await Promise.all([this.agent.handle(text), wait(650)])
      await this.say(reply)
    } catch {
      await this.say("Sorry, I couldn't complete that just now. Could you try again?")
    } finally {
      this.busy = false
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) this.handlers.onAudioLevel({ input: 0 })
  }

  async sendText(text: string) {
    if (this.ended) return
    this.handlers.onTranscript({ id: uid('u'), role: 'user', text, timestamp: new Date().toISOString() })
    await this.respond(text)
  }

  async end(silent = false) {
    const wasEnded = this.ended
    this.ended = true
    cancelAnimationFrame(this.raf)
    clearInterval(this.simTimer)
    const rec = this.recognition
    this.recognition = null
    try {
      rec?.abort()
    } catch {
      /* noop */
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    await this.audioCtx?.close().catch(() => undefined)
    this.audioCtx = null
    this.handlers.onAudioLevel({ input: 0, output: 0 })
    if (!silent && !wasEnded) this.handlers.onStatus('ended')
  }
}
