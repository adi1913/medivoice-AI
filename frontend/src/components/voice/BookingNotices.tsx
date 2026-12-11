import { AnimatePresence, motion } from 'motion/react'
import { CalendarCheck2, CalendarX2, X } from 'lucide-react'
import { useVoiceCall } from '@/context/VoiceContext'
import { cn, formatDate, formatTime } from '@/utils/utils'

/** Booking confirmation toasts shown inside the call experience. */
export function BookingNotices({ className }: { className?: string }) {
  const { notices, dismissNotice } = useVoiceCall()
  return (
    <div className={cn('pointer-events-none flex flex-col gap-2', className)} aria-live="assertive">
      <AnimatePresence>
        {notices.map((n) => {
          const booked = n.kind === 'booked'
          return (
            <motion.div
              key={n.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className={cn('pointer-events-auto flex items-start gap-3 rounded-xl border bg-popover p-3 pr-2 shadow-lg', booked ? 'border-success/30' : 'border-destructive/30')}
            >
              <div className={cn('grid size-8 shrink-0 place-items-center rounded-full', booked ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive')}>
                {booked ? <CalendarCheck2 className="size-4" /> : <CalendarX2 className="size-4" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{booked ? 'Appointment confirmed' : 'Appointment cancelled'}</p>
                <p className="text-xs text-muted-foreground">
                  {n.doctorName}
                  {n.date && ` · ${formatDate(n.date, { weekday: 'short', day: 'numeric', month: 'short' })}`}
                  {n.time && `, ${formatTime(n.time)}`}
                </p>
              </div>
              <button onClick={() => dismissNotice(n.id)} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Dismiss notification">
                <X className="size-3.5" />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
