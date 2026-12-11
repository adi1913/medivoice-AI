import { Mic, MicOff, Phone, PhoneOff, RotateCcw } from 'lucide-react'
import { motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useVoiceCall } from '@/context/VoiceContext'
import { cn } from '@/utils/utils'

export function CallControls({ size = 'default', onStart, className }: { size?: 'default' | 'lg'; onStart?: () => void; className?: string }) {
  const call = useVoiceCall()
  const big = size === 'lg'
  const roundCls = big ? 'size-14' : 'size-11'

  if (!call.isActive) {
    return (
      <div className={cn('flex items-center justify-center gap-3', className)}>
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
          <Button size={big ? 'lg' : 'default'} className={cn('rounded-full px-6 shadow-md', big && 'h-12 px-7')} onClick={() => (onStart ? onStart() : void call.startCall())}>
            <Phone className="size-4" /> {call.status === 'ended' || call.status === 'error' ? 'Call again' : 'Start Call'}
          </Button>
        </motion.div>
        {(call.status === 'ended' || call.status === 'error') && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="icon" className="rounded-full" onClick={call.resetSession} aria-label="Clear session">
                <RotateCcw />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Clear transcript</TooltipContent>
          </Tooltip>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex items-center justify-center gap-4', className)}>
      <div className="flex flex-col items-center gap-1.5">
        <Button
          variant="outline"
          className={cn('rounded-full p-0', roundCls, call.muted && 'border-warning/40 bg-warning-soft text-[oklch(0.5_0.12_60)] hover:bg-warning-soft dark:text-warning')}
          onClick={call.toggleMute}
          aria-pressed={call.muted}
          aria-label={call.muted ? 'Unmute microphone' : 'Mute microphone'}
          disabled={!call.isConnected}
        >
          {call.muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </Button>
        <span className="text-[11px] text-muted-foreground">{call.muted ? 'Unmute' : 'Mute'}</span>
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <motion.div whileTap={{ scale: 0.94 }}>
          <Button variant="destructive" className={cn('rounded-full p-0 shadow-md', roundCls)} onClick={() => void call.endCall()} aria-label="End call">
            <PhoneOff className="size-5" />
          </Button>
        </motion.div>
        <span className="text-[11px] text-muted-foreground">End</span>
      </div>
    </div>
  )
}
