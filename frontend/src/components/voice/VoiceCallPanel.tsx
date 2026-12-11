import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Phone, Stethoscope, X } from 'lucide-react'
import { useVoiceCall } from '@/context/VoiceContext'
import { useApp } from '@/context/AppContext'
import { ModeBadge } from '@/components/shared/ModeBadge'
import { Button } from '@/components/ui/button'
import { cn, formatDuration } from '@/utils/utils'
import type { CallPhase } from '@/types'
import { VoicePoweredOrb } from './VoicePoweredOrb'
import { AudioVisualizer } from './AudioVisualizer'
import { CallControls } from './CallControls'
import { AudioSourceNote, CallStatusLabel } from './CallStatusIndicators'
import { Transcript, TranscriptComposer } from './Transcript'
import { BookingNotices } from './BookingNotices'

const PHASES: { key: Exclude<CallPhase, 'idle'>; label: string }[] = [
  { key: 'initializing', label: 'Initializing' },
  { key: 'connecting', label: 'Connecting' },
  { key: 'connected', label: 'Connected' },
  { key: 'ended', label: 'Ended' },
]

function PhaseSteps({ phase, everConnected, failed }: { phase: CallPhase; everConnected: boolean; failed: boolean }) {
  const idx = PHASES.findIndex((p) => p.key === phase)
  return (
    <ol className="flex items-center justify-center gap-0.5 px-2" aria-label="Call progress">
      {PHASES.map((p, i) => {
        // A call that ended without ever connecting must not show "Connected" as completed.
        const skipped = phase === 'ended' && !everConnected && (p.key === 'connected' || (failed && p.key === 'connecting'))
        const done = i < idx && !skipped
        const current = i === idx
        return (
          <li key={p.key} className="flex items-center gap-0.5">
            <span
              className={cn(
                'flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-medium tracking-wide uppercase transition-colors',
                current && failed ? 'bg-destructive/12 text-destructive' : current ? 'bg-primary/15 text-primary' : done ? 'text-success' : skipped ? 'text-destructive/70 line-through' : 'text-muted-foreground/60',
              )}
              aria-current={current ? 'step' : undefined}
            >
              {done && <Check className="size-2.5" aria-hidden />}
              {skipped && <X className="size-2.5" aria-hidden />}
              {p.label}
            </span>
            {i < PHASES.length - 1 && <span className={cn('h-px w-2', done ? 'bg-success/50' : 'bg-border')} aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}

/** Immersive phone-style call overlay. Closing it always ends the call. */
export function VoiceCallPanel() {
  const call = useVoiceCall()
  const { settings } = useApp()
  const showWave = call.status === 'listening' || call.status === 'speaking'

  return (
    <DialogPrimitive.Root open={call.panelOpen} onOpenChange={(open) => !open && call.closePanel()}>
      <AnimatePresence>
        {call.panelOpen && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-[oklch(0.12_0.03_268/0.6)] backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </DialogPrimitive.Overlay>
            <DialogPrimitive.Content asChild forceMount aria-describedby={undefined}>
              <motion.div
                initial={{ opacity: 0, y: 40, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 30, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(820px,calc(100dvh-2rem))] sm:w-[400px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] sm:border sm:shadow-lg"
              >
                {/* Header */}
                <div className="flex items-center justify-between px-4 pt-4 pb-2">
                  <DialogPrimitive.Close asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={call.isActive ? 'End call and close' : 'Close call panel'}>
                      <ChevronDown />
                    </Button>
                  </DialogPrimitive.Close>
                  <div className="flex items-center gap-2">
                    <div className="grid size-6 place-items-center rounded-md bg-primary text-primary-foreground">
                      <Stethoscope className="size-3.5" aria-hidden />
                    </div>
                    <DialogPrimitive.Title className="text-sm font-semibold">MediVoice AI</DialogPrimitive.Title>
                  </div>
                  <ModeBadge mode={call.mode} compact />
                </div>

                {/* Active call indicator + duration */}
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="flex items-center gap-2 text-xs">
                    {call.isConnected ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-0.5 font-medium text-success">
                        <span className="relative flex size-1.5">
                          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
                          <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                        </span>
                        On call
                      </span>
                    ) : null}
                    <span className="font-mono text-lg font-medium tabular text-foreground" aria-label="Call duration">
                      {formatDuration(call.durationSec)}
                    </span>
                  </div>
                  <PhaseSteps phase={call.phase === 'idle' ? 'initializing' : call.phase} everConnected={call.everConnected} failed={call.status === 'error'} />
                </div>

                {/* Notices */}
                <div className="relative z-10 px-4">
                  <BookingNotices className="absolute inset-x-4 top-2" />
                </div>

                {/* Orb */}
                <div className="relative flex flex-col items-center px-6 pt-2">
                  <div className="relative w-[min(240px,56vw)] sm:w-[220px]">
                    {(call.phase === 'connecting' || call.phase === 'initializing') && !settings.reducedMotion && (
                      <>
                        {[0, 1].map((i) => (
                          <motion.span
                            key={i}
                            className="absolute inset-[18%] rounded-full border border-primary/30"
                            initial={{ scale: 1, opacity: 0.6 }}
                            animate={{ scale: 1.6, opacity: 0 }}
                            transition={{ duration: 2, repeat: Infinity, delay: i, ease: 'easeOut' }}
                            aria-hidden
                          />
                        ))}
                      </>
                    )}
                    <VoicePoweredOrb />
                  </div>
                  <CallStatusLabel className="-mt-2" />
                  {call.status === 'error' && call.error && (
                    <p role="alert" className="mt-2 max-w-[19rem] rounded-lg bg-destructive/8 px-3 py-2 text-center text-xs leading-relaxed text-destructive">
                      {call.error}
                    </p>
                  )}
                  <div className="mt-3 h-8 w-40">
                    <AudioVisualizer level={call.audioLevel} active={showWave} bars={22} className="h-8" color={call.status === 'speaking' ? 'var(--primary)' : 'var(--success)'} />
                  </div>
                  <AudioSourceNote className="mt-1" />
                </div>

                {/* Live transcript */}
                <div className="mx-4 mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card">
                  <Transcript messages={call.transcript} thinking={call.status === 'processing'} variant="compact" className="min-h-0 flex-1" emptyTitle={call.phase === 'ended' ? 'Call ended' : 'Waiting for the conversation'} emptyDescription={call.phase === 'ended' ? 'No messages were exchanged.' : 'The transcript will appear here live.'} />
                  {call.isConnected && <TranscriptComposer onSend={call.sendText} placeholder="Type instead of speaking…" />}
                </div>

                {/* Controls */}
                <div className="px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  {call.phase === 'ended' ? (
                    <div className="flex items-center justify-center gap-3">
                      <Button variant="outline" className="rounded-full px-5" onClick={call.closePanel}>
                        Close
                      </Button>
                      <Button className="rounded-full px-5" onClick={() => void call.startCall({ openPanel: true })}>
                        <Phone /> Call again
                      </Button>
                    </div>
                  ) : (
                    <CallControls size="lg" />
                  )}
                </div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  )
}
