import { AnimatePresence, motion } from 'motion/react'
import { Badge } from '@/components/ui/badge'
import type { AppointmentStatus, CallRecordStatus } from '@/types'
import { cn } from '@/utils/utils'

type AnyStatus = AppointmentStatus | CallRecordStatus | 'available' | 'unavailable' | 'limited'

const MAP: Record<AnyStatus, { label: string; variant: 'success' | 'warning' | 'destructive' | 'info' | 'muted'; dot: string; pulse?: boolean }> = {
  confirmed: { label: 'Confirmed', variant: 'success', dot: 'bg-success' },
  pending: { label: 'Pending', variant: 'warning', dot: 'bg-warning', pulse: true },
  cancelled: { label: 'Cancelled', variant: 'destructive', dot: 'bg-destructive' },
  completed: { label: 'Completed', variant: 'info', dot: 'bg-primary' },
  missed: { label: 'Missed', variant: 'warning', dot: 'bg-warning' },
  failed: { label: 'Failed', variant: 'destructive', dot: 'bg-destructive' },
  in_progress: { label: 'In progress', variant: 'info', dot: 'bg-primary', pulse: true },
  available: { label: 'Available today', variant: 'success', dot: 'bg-success', pulse: true },
  limited: { label: 'Limited', variant: 'warning', dot: 'bg-warning' },
  unavailable: { label: 'Not today', variant: 'muted', dot: 'bg-muted-foreground/60' },
}

/** Animated status badge — the label cross-fades when the status changes. */
export function StatusBadge({ status, className, label }: { status: AnyStatus; className?: string; label?: string }) {
  const s = MAP[status]
  return (
    <Badge variant={s.variant} className={cn('relative overflow-hidden pl-1.5', className)}>
      <span className="relative flex size-1.5">
        {s.pulse && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', s.dot)} />}
        <span className={cn('relative inline-flex size-1.5 rounded-full', s.dot)} />
      </span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={status} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={{ duration: 0.18 }}>
          {label ?? s.label}
        </motion.span>
      </AnimatePresence>
    </Badge>
  )
}
