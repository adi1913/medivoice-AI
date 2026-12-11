import { FlaskConical, Radio } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/utils/utils'

/** Always-visible indicator that distinguishes demo (simulated) from live backend mode. */
export function ModeBadge({ mode, className, compact }: { mode: 'demo' | 'live'; className?: string; compact?: boolean }) {
  const demo = mode === 'demo'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring',
            demo ? 'border-warning/30 bg-warning-soft text-[oklch(0.5_0.12_60)] dark:text-warning' : 'border-success/30 bg-success-soft text-success',
            className,
          )}
        >
          {demo ? <FlaskConical className="size-3" aria-hidden /> : <Radio className="size-3" aria-hidden />}
          {compact ? (demo ? 'Demo' : 'Live') : demo ? 'Demo mode' : 'Live backend'}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {demo ? 'Local mock data and a scripted receptionist. Assistant audio activity is simulated. No backend is contacted.' : 'Connected to the MediVoice backend and Pipecat voice server.'}
      </TooltipContent>
    </Tooltip>
  )
}
