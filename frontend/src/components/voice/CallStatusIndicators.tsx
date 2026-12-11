import { Clock, Mic, Wifi, WifiOff } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useVoiceCall } from '@/context/VoiceContext'
import { cn, formatDuration } from '@/utils/utils'
import { MIC_META, STATUS_META } from './callStatus'

const TONE_TEXT = {
  muted: 'text-muted-foreground',
  info: 'text-primary',
  success: 'text-success',
  warning: 'text-[oklch(0.55_0.13_65)] dark:text-warning',
  destructive: 'text-destructive',
}
const TONE_DOT = { muted: 'bg-muted-foreground/50', info: 'bg-primary', success: 'bg-success', warning: 'bg-warning', destructive: 'bg-destructive' }

export function CallStatusLabel({ className }: { className?: string }) {
  const { status } = useVoiceCall()
  const meta = STATUS_META[status]
  const live = status === 'listening' || status === 'speaking' || status === 'processing' || status === 'connecting'
  return (
    <div className={cn('flex flex-col items-center gap-1', className)} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={status} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className={cn('flex items-center gap-2 text-sm font-medium', TONE_TEXT[meta.tone])}>
          <span className="relative flex size-2">
            {live && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', TONE_DOT[meta.tone])} />}
            <span className={cn('relative inline-flex size-2 rounded-full', TONE_DOT[meta.tone])} />
          </span>
          {meta.label}
        </motion.div>
      </AnimatePresence>
      <p className="text-xs text-muted-foreground">{meta.hint}</p>
    </div>
  )
}

export function CallIndicators({ className, compact }: { className?: string; compact?: boolean }) {
  const call = useVoiceCall()
  const connected = call.isConnected
  const connecting = call.phase === 'initializing' || call.phase === 'connecting'
  const mic = MIC_META[call.micPermission]
  return (
    <div className={cn('flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground', className)}>
      <span className="inline-flex items-center gap-1.5 tabular">
        <Clock className="size-3.5" aria-hidden />
        <span className="sr-only">Call duration</span>
        {formatDuration(call.durationSec)}
      </span>
      <span className={cn('inline-flex items-center gap-1.5', connected ? 'text-success' : connecting ? 'text-primary' : call.status === 'error' ? 'text-destructive' : '')}>
        {connected || connecting ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
        {connected ? (call.mode === 'demo' ? 'Connected (simulated)' : 'Connected') : connecting ? 'Connecting…' : call.status === 'error' ? 'Connection failed' : 'Not connected'}
      </span>
      {!compact && (
        <span className={cn('inline-flex items-center gap-1.5', TONE_TEXT[mic.tone === 'success' ? 'success' : mic.tone === 'warning' ? 'warning' : mic.tone === 'destructive' ? 'destructive' : 'muted'])}>
          <Mic className="size-3.5" aria-hidden />
          {mic.label}
        </span>
      )}
    </div>
  )
}

/** Honest label for where the orb/waveform activity comes from. */
export function AudioSourceNote({ className }: { className?: string }) {
  const call = useVoiceCall()
  if (!call.isActive) return null
  const parts: string[] = []
  if (call.mode === 'live') parts.push('Audio levels streamed from Pipecat')
  else {
    parts.push(call.audioSource.input === 'microphone' ? 'Listening level: your microphone' : 'Listening level: none (text mode)')
    parts.push('Assistant voice level: simulated')
  }
  return <p className={cn('text-center text-[11px] text-muted-foreground/80', className)}>{parts.join(' · ')}</p>
}
