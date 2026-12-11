import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { BookingNotice, CallPhase, CallStatus, MicPermission, TranscriptMessage } from '@/types'
import { useApp } from '@/context/AppContext'
import { config } from '@/utils/config'
import { formatTime, uid } from '@/utils/utils'
import {
  DemoVoiceSession,
  PipecatVoiceSession,
  queryMicPermission,
  type AudioLevels,
  type AudioSource,
  type ClinicEvent,
  type VoiceSession,
  type VoiceSessionHandlers,
} from '@/services/voice'

/** Demo caller ID — the number the simulated patient is "calling from". */
export const DEMO_CALLER_PHONE = '+91 98480 21345'

const ACTIVE: CallStatus[] = ['initializing', 'connecting', 'listening', 'processing', 'speaking']

export function phaseOf(status: CallStatus): CallPhase {
  if (status === 'initializing') return 'initializing'
  if (status === 'connecting') return 'connecting'
  if (status === 'listening' || status === 'processing' || status === 'speaking') return 'connected'
  if (status === 'ended' || status === 'error') return 'ended'
  return 'idle'
}

export interface VoiceCallController {
  mode: 'demo' | 'live'
  status: CallStatus
  phase: CallPhase
  /** True once the pipeline actually reached the connected state during this call. */
  everConnected: boolean
  isActive: boolean
  isConnected: boolean
  transcript: TranscriptMessage[]
  durationSec: number
  muted: boolean
  micPermission: MicPermission
  error: string | null
  levels: AudioLevels
  /** The level the orb should react to right now (mic while listening, playback while speaking). */
  audioLevel: number
  audioSource: AudioSource
  notices: BookingNotice[]
  panelOpen: boolean
  startCall: (opts?: { openPanel?: boolean }) => Promise<void>
  endCall: () => Promise<void>
  toggleMute: () => void
  sendText: (text: string) => Promise<void>
  openPanel: () => void
  closePanel: () => void
  dismissNotice: (id: string) => void
  resetSession: () => void
}

export function useVoiceCallController(): VoiceCallController {
  const app = useApp()
  const { voiceMode } = app

  const [status, setStatus] = useState<CallStatus>('idle')
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([])
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [durationSec, setDurationSec] = useState(0)
  const [muted, setMuted] = useState(false)
  const [micPermission, setMicPermission] = useState<MicPermission>('unknown')
  const [error, setError] = useState<string | null>(null)
  const [levels, setLevels] = useState<AudioLevels>({ input: 0, output: 0 })
  const [audioSource, setAudioSource] = useState<AudioSource>({ input: 'none', output: 'none' })
  const [notices, setNotices] = useState<BookingNotice[]>([])
  const [panelOpen, setPanelOpen] = useState(false)

  const sessionRef = useRef<VoiceSession | null>(null)
  const startingRef = useRef(false)
  const startAttemptRef = useRef(0)
  const levelsRef = useRef<AudioLevels>({ input: 0, output: 0 })
  const transcriptRef = useRef<TranscriptMessage[]>([])
  const statusRef = useRef<CallStatus>('idle')
  const everConnectedRef = useRef(false)
  const recordedRef = useRef(false)
  const callIdRef = useRef<string>('')
  const startedAtRef = useRef<number | null>(null)

  // Keep the latest app data reachable from the demo agent without re-creating the session.
  const appRef = useRef(app)
  useEffect(() => {
    appRef.current = app
  })

  useEffect(() => {
    void queryMicPermission().then(setMicPermission)
  }, [])

  // Duration timer (only while connected)
  useEffect(() => {
    if (!startedAt || !ACTIVE.includes(status)) return
    const id = window.setInterval(() => setDurationSec((Date.now() - startedAt) / 1000), 500)
    return () => clearInterval(id)
  }, [startedAt, status])

  // Throttled audio-level publishing (≈20 fps) to avoid re-rendering at mic frame rate.
  useEffect(() => {
    if (!ACTIVE.includes(status)) return
    const id = window.setInterval(() => {
      const l = levelsRef.current
      setLevels((prev) => (Math.abs(prev.input - l.input) < 0.01 && Math.abs(prev.output - l.output) < 0.01 ? prev : { ...l }))
    }, 50)
    return () => clearInterval(id)
  }, [status])

  const finalizeCall = useCallback(
    (finalStatus: CallStatus) => {
      if (recordedRef.current || !callIdRef.current) return
      recordedRef.current = true
      const started = startedAtRef.current ?? Date.now()
      const messages = transcriptRef.current.filter((m) => !m.interim)
      const outcome = messages.some((m) => m.role === 'assistant' && /confirmed for/i.test(m.text))
        ? 'Appointment booked'
        : messages.some((m) => m.role === 'assistant' && /has been cancelled/i.test(m.text))
          ? 'Appointment cancelled'
          : messages.length > 1
            ? 'Enquiry'
            : 'No conversation'
      if (appRef.current.voiceMode === 'live') {
        // The backend persists live calls + transcripts; re-read once it has finalized the session.
        window.setTimeout(() => void appRef.current.refresh(), 1500)
      } else void appRef.current.recordCall({
        id: callIdRef.current,
        phoneNumber: appRef.current.voiceMode === 'demo' ? DEMO_CALLER_PHONE : 'Web caller',
        startedAt: new Date(started).toISOString(),
        durationSec: everConnectedRef.current ? Math.round((Date.now() - started) / 1000) : 0,
        status: finalStatus === 'error' ? 'failed' : everConnectedRef.current ? 'completed' : 'failed',
        transcript: messages,
        mode: appRef.current.voiceMode,
        outcome,
      })
      if (!everConnectedRef.current && appRef.current.settings.notifyOnMissedCall) {
        appRef.current.pushNotification({ kind: 'missed', title: 'Call failed to connect', description: 'The voice session ended before connecting.' })
      }
      if (messages.length > 1) appRef.current.logActivity({ type: 'call_completed', title: 'Voice call completed', description: `${outcome} · ${messages.length} messages` })
    },
    [],
  )

  const applyStatus = useCallback(
    (s: CallStatus) => {
      statusRef.current = s
      setStatus(s)
      if (s === 'listening' || s === 'speaking' || s === 'processing') {
        if (!everConnectedRef.current) {
          everConnectedRef.current = true
          const now = Date.now()
          startedAtRef.current = now
          setStartedAt(now)
        }
      }
      if (s === 'ended' || s === 'error') {
        levelsRef.current = { input: 0, output: 0 }
        setLevels({ input: 0, output: 0 })
        finalizeCall(s)
      }
    },
    [finalizeCall],
  )

  const handleClinicEvent = useCallback((e: ClinicEvent) => {
    const a = appRef.current
    if (e.type === 'availability_checked') {
      a.logActivity({ type: 'availability_checked', title: 'Doctor availability checked', description: [e.doctorName ?? 'All doctors', e.speciality].filter(Boolean).join(' · ') })
      return
    }
    const notice: BookingNotice = { id: uid('ntc'), kind: e.type === 'appointment_booked' ? 'booked' : 'cancelled', doctorName: e.doctorName, date: e.date, time: e.time }
    setNotices((prev) => [...prev, notice])
    window.setTimeout(() => setNotices((prev) => prev.filter((n) => n.id !== notice.id)), 7000)
    if (a.voiceMode === 'live') {
      // The backend already wrote the change to SQLite — pull fresh data and highlight the row.
      void a.refresh().then(() => {
        if (e.appointmentId) a.flashAppointment(e.appointmentId)
      })
    }
    toast.success(notice.kind === 'booked' ? 'Appointment booked via voice' : 'Appointment cancelled via voice', {
      description: `${e.doctorName}${e.time ? ` · ${formatTime(e.time)}` : ''}`,
    })
  }, [])

  const startCall = useCallback(
    async (opts?: { openPanel?: boolean }) => {
      if (startingRef.current || (sessionRef.current && ACTIVE.includes(statusRef.current))) return
      startingRef.current = true
      const startAttempt = ++startAttemptRef.current
      // Fresh session state
      transcriptRef.current = []
      setTranscript([])
      setError(null)
      setMuted(false)
      setDurationSec(0)
      setStartedAt(null)
      startedAtRef.current = null
      everConnectedRef.current = false
      recordedRef.current = false
      callIdRef.current = uid('call')
      levelsRef.current = { input: 0, output: 0 }
      if (opts?.openPanel ?? appRef.current.settings.autoOpenCallPanel) setPanelOpen(true)

      const handlers: VoiceSessionHandlers = {
        onStatus: applyStatus,
        onTranscript: (msg) => {
          const list = transcriptRef.current
          const idx = list.findIndex((m) => m.id === msg.id)
          const next = idx >= 0 ? list.map((m, i) => (i === idx ? msg : m)) : [...list, msg]
          transcriptRef.current = next
          setTranscript(next)
        },
        onAudioLevel: (l) => {
          levelsRef.current = { ...levelsRef.current, ...l }
        },
        onMicPermission: (p) => {
          setMicPermission(p)
          if (sessionRef.current) setAudioSource({ ...sessionRef.current.audioSource })
        },
        onClinicEvent: handleClinicEvent,
        onError: (m) => {
          setError(m)
          toast.error(m)
        },
      }

      if (appRef.current.voiceMode === 'live' && appRef.current.api.getHealth) {
        // Fail fast with the backend's own reason (e.g. missing API keys) instead of a vague socket error.
        try {
          const h = await appRef.current.api.getHealth()
          if (startAttempt !== startAttemptRef.current) return
          if (!h.voice_ready) {
            const msg = `Voice backend not ready: ${h.voice_errors.join(' ')}`
            applyStatus('error')
            setError(msg)
            toast.error('Voice assistant unavailable', { description: h.voice_errors[0] })
            startingRef.current = false
            return
          }
        } catch (e) {
          if (startAttempt !== startAttemptRef.current) return
          const msg = e instanceof Error ? e.message : 'Cannot reach the MediVoice backend.'
          applyStatus('error')
          setError(msg)
          toast.error(msg)
          startingRef.current = false
          return
        }
      }

      const s = appRef.current.settings
      const session: VoiceSession =
        appRef.current.voiceMode === 'live'
          ? new PipecatVoiceSession(config.voiceWsUrl, handlers)
          : new DemoVoiceSession(
              handlers,
              {
                callerPhone: DEMO_CALLER_PHONE,
                getDoctors: () => appRef.current.doctors,
                getAppointments: () => appRef.current.appointments,
                book: (input) => appRef.current.bookAppointment({ ...input, source: 'voice' }),
                cancel: (id) => appRef.current.cancelAppointment(id),
              },
              {
                echoCancellation: s.echoCancellation,
                noiseSuppression: s.noiseSuppression,
                language: s.language,
                speakResponses: s.speakResponses,
                browserSpeechInput: s.browserSpeechInput,
                outputVolume: s.outputVolume,
              },
            )
      sessionRef.current = session
      setAudioSource({ ...session.audioSource })
      try {
        await session.start()
      } catch (e) {
        if (startAttempt === startAttemptRef.current) {
          applyStatus('error')
          setError(e instanceof Error ? e.message : 'Unable to start the call')
        }
      }
      if (startAttempt === startAttemptRef.current) {
        setAudioSource({ ...session.audioSource })
        startingRef.current = false
      }
    },
    [applyStatus, handleClinicEvent],
  )

  const endCall = useCallback(async () => {
    const wasStarting = startingRef.current
    startAttemptRef.current += 1
    startingRef.current = false
    const s = sessionRef.current
    sessionRef.current = null
    if (s) await s.end()
    if (wasStarting || ACTIVE.includes(statusRef.current)) applyStatus('ended')
  }, [applyStatus])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      sessionRef.current?.setMuted(!m)
      return !m
    })
  }, [])

  const sendText = useCallback(async (text: string) => {
    const t = text.trim()
    if (!t || !sessionRef.current) return
    await sessionRef.current.sendText(t)
  }, [])

  const closePanel = useCallback(() => {
    setPanelOpen(false)
    // Closing the call overlay always disconnects the call.
    if (ACTIVE.includes(statusRef.current)) void endCall()
  }, [endCall])

  const resetSession = useCallback(() => {
    if (ACTIVE.includes(statusRef.current)) return
    setStatus('idle')
    statusRef.current = 'idle'
    setTranscript([])
    transcriptRef.current = []
    setDurationSec(0)
    setError(null)
  }, [])

  // Make sure the mic / socket are released on unmount or tab close.
  useEffect(() => {
    const onUnload = () => void sessionRef.current?.end()
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      void sessionRef.current?.end()
    }
  }, [])

  // Live/demo mode switched in Settings while a call is running → end it cleanly.
  useEffect(() => {
    if (sessionRef.current && sessionRef.current.mode !== voiceMode) void endCall()
  }, [voiceMode, endCall])

  const isActive = ACTIVE.includes(status)
  const audioLevel = status === 'speaking' ? levels.output : status === 'listening' && !muted ? levels.input : 0

  return {
    mode: voiceMode,
    status,
    phase: phaseOf(status),
    everConnected: startedAt !== null,
    isActive,
    isConnected: phaseOf(status) === 'connected',
    transcript,
    durationSec,
    muted,
    micPermission,
    error,
    levels,
    audioLevel,
    audioSource,
    notices,
    panelOpen,
    startCall,
    endCall,
    toggleMute,
    sendText,
    openPanel: () => setPanelOpen(true),
    closePanel,
    dismissNotice: (id) => setNotices((prev) => prev.filter((n) => n.id !== id)),
    resetSession,
  }
}
