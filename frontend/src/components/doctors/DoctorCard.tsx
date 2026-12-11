import { motion } from 'motion/react'
import { CalendarClock } from 'lucide-react'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { availabilityStatus, type DoctorView } from '@/hooks/useDoctors'
import { formatDate, formatTime } from '@/utils/utils'

export function DoctorCard({ doctor: d, onView, index = 0 }: { doctor: DoctorView; onView: (d: DoctorView) => void; index?: number }) {
  const st = availabilityStatus(d)
  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
      onClick={() => onView(d)}
      className="w-full rounded-xl border bg-card p-4 text-left shadow-xs transition-shadow outline-none hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-3">
        <DoctorAvatar id={d.id} name={d.name} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{d.name}</p>
          <p className="text-[13px] text-muted-foreground">
            {d.speciality} · {d.experience} yrs
          </p>
        </div>
        <StatusBadge status={st} label={st === 'limited' ? `${d.openToday} left` : undefined} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {d.availableDays.map((day) => (
          <span key={day} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
            {day}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden />
          {d.nextAvailable ? `Next: ${formatDate(d.nextAvailable.date, { weekday: 'short', day: 'numeric' })}, ${formatTime(d.nextAvailable.time)}` : 'No open slots'}
        </span>
        <span className="font-medium text-foreground tabular">{d.openSlots} open</span>
      </div>
    </motion.button>
  )
}
