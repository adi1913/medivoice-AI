import { Info, Sparkles } from 'lucide-react'
import { motion } from 'motion/react'
import { VoicePoweredOrb } from '@/components/voice/VoicePoweredOrb'
import { CallControls } from '@/components/voice/CallControls'
import { AudioSourceNote, CallIndicators, CallStatusLabel } from '@/components/voice/CallStatusIndicators'
import { AudioVisualizer } from '@/components/voice/AudioVisualizer'
import { Transcript, TranscriptComposer } from '@/components/voice/Transcript'
import { BookingNotices } from '@/components/voice/BookingNotices'
import { ModeBadge } from '@/components/shared/ModeBadge'
import { Button } from '@/components/ui/button'
import { useVoiceCall } from '@/context/VoiceContext'
import { useApp } from '@/context/AppContext'
import { browserSpeechInputSupported } from '@/services/voice'

const SUGGESTIONS = ['Is the cardiologist available tomorrow?', 'Book an appointment with Dr. Sneha Rao', 'I want to cancel my appointment', 'Which doctors are available this week?']

export default function AssistantPage() {
  const call = useVoiceCall()
  const { settings, backend } = useApp()
  const showWave = call.status === 'listening' || call.status === 'speaking'
  const speechInput = call.mode === 'demo' && settings.browserSpeechInput && browserSpeechInputSupported() && call.micPermission === 'granted'

  const composerHint =
    call.mode === 'live'
      ? 'Typed messages are sent to the Pipecat bot as text input.'
      : speechInput
        ? 'Demo mode: speak (browser speech recognition) or type. Replies come from a scripted receptionist.'
        : 'Demo mode: type your messages. Replies come from a scripted receptionist.'

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Voice Assistant</h1>
          <p className="mt-1 text-sm text-muted-foreground">Talk to MediVoice to check availability, book or cancel appointments.</p>
        </div>
        <div className="flex items-center gap-2">
          <ModeBadge mode={call.mode} />
          {call.isActive && !call.panelOpen && (
            <Button variant="outline" size="sm" onClick={call.openPanel}>
              Open call view
            </Button>
          )}
        </div>
      </div>

      {call.mode === 'demo' && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft/60 px-4 py-3 text-[13px]">
          <Info className="mt-0.5 size-4 shrink-0 text-[oklch(0.55_0.13_65)] dark:text-warning" aria-hidden />
          <p>
            <span className="font-semibold">Demo mode.</span> No backend is connected{backend.voiceConfigured ? ' (forced in Settings)' : ' — VITE_VOICE_WS_URL is not set'}. Conversations use a local scripted receptionist; bookings update the demo data store. The assistant’s voice activity on the orb is <span className="font-semibold">simulated</span>; the listening level uses your real microphone only if you allow it.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* Orb + controls */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} aria-label="Voice call" className="relative flex flex-col items-center overflow-hidden rounded-xl border bg-card px-5 py-8 shadow-xs sm:py-10">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_45%_at_50%_38%,oklch(0.62_0.17_268/0.10),transparent)]" />
          <BookingNotices className="absolute inset-x-4 top-4 z-10 sm:inset-x-auto sm:right-4 sm:w-80" />
          <div className="relative w-full max-w-[320px]">
            <VoicePoweredOrb />
          </div>
          <div className="relative -mt-4 flex flex-col items-center">
            <p className="text-lg font-semibold tracking-tight">MediVoice AI</p>
            <CallStatusLabel className="mt-1" />
          </div>
          <div className="relative mt-4 h-10 w-56">
            <AudioVisualizer level={call.audioLevel} active={showWave} color={call.status === 'speaking' ? 'var(--primary)' : 'var(--success)'} />
          </div>
          <CallControls size="lg" className="relative mt-5" />
          <CallIndicators className="relative mt-5" />
          <AudioSourceNote className="relative mt-2" />
          {call.error && (
            <p role="alert" className="relative mt-3 max-w-sm text-center text-xs text-destructive">
              {call.error}
            </p>
          )}
        </motion.section>

        {/* Transcript */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} aria-labelledby="transcript-title" className="flex h-[560px] flex-col overflow-hidden rounded-xl border bg-card shadow-xs lg:h-auto lg:min-h-[620px]">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <div>
              <h2 id="transcript-title" className="text-[15px] font-semibold tracking-tight">
                Live Conversation Transcript
              </h2>
              <p className="text-xs text-muted-foreground">{call.transcript.length ? `${call.transcript.filter((m) => !m.interim).length} messages` : 'Speaker-labelled and timestamped'}</p>
            </div>
            {call.isActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">
                <span className="size-1.5 animate-pulse rounded-full bg-success" /> LIVE
              </span>
            )}
          </div>
          <Transcript messages={call.transcript} thinking={call.status === 'processing'} className="min-h-0 flex-1" />
          {!call.isActive && call.transcript.length === 0 && (
            <div className="border-t px-4 py-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Sparkles className="size-3.5" aria-hidden /> Things you can ask once the call starts
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <span key={s} className="rounded-full border bg-surface px-2.5 py-1 text-xs text-muted-foreground">
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
          {call.isConnected && (
            <div className="flex flex-wrap gap-1.5 border-t px-3 pt-3">
              {SUGGESTIONS.slice(0, 3).map((s) => (
                <button key={s} onClick={() => void call.sendText(s)} disabled={call.status === 'processing'} className="rounded-full border bg-surface px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          )}
          <TranscriptComposer onSend={call.sendText} disabled={!call.isConnected} placeholder={call.isConnected ? 'Type a message…' : 'Start a call to send messages'} hint={call.isConnected ? composerHint : undefined} />
        </motion.section>
      </div>
    </div>
  )
}
