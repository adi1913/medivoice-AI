import { motion } from 'motion/react'
import { ArrowRight, CalendarClock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import { EmptyState } from '@/components/shared/EmptyState'
import { useApp } from '@/context/AppContext'
import { useRouter } from '@/utils/router'
import { formatTime, maskPhone, todayISO } from '@/utils/utils'

export function TodayAppointments() {
  const { appointments, doctorById, loadState, highlightedIds } = useApp()
  const { navigate } = useRouter()
  const today = todayISO()
  const rows = appointments.filter((a) => a.date === today).sort((a, b) => a.time.localeCompare(b.time))

  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.4 }} aria-labelledby="today-title" className="flex h-full flex-col rounded-xl border bg-card shadow-xs">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <div>
          <h2 id="today-title" className="text-[15px] font-semibold tracking-tight">
            Today’s Appointments
          </h2>
          <p className="text-[13px] text-muted-foreground">{loadState === 'loading' ? 'Loading schedule…' : `${rows.filter((r) => r.status !== 'cancelled').length} scheduled · ${rows.filter((r) => r.status === 'cancelled').length} cancelled`}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => navigate('/appointments', { date: 'today' })}>
          View all <ArrowRight />
        </Button>
      </div>

      <div className="min-h-0 flex-1">
        {loadState === 'loading' ? (
          <div className="space-y-3 px-5 pb-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No appointments today" description="New bookings made by phone or from the dashboard will show up here." />
        ) : (
          <ul className="max-h-[440px] divide-y overflow-y-auto">
            {rows.map((a, i) => {
              const d = doctorById(a.doctorId)
              return (
                <motion.li key={a.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.03 }} className={`flex items-center gap-2.5 px-4 py-3 transition-colors hover:bg-muted/40 sm:gap-3 sm:px-5${highlightedIds.has(a.id) ? ' row-highlight' : ''}`}>
                  <div className="w-[60px] shrink-0 text-[13px] font-semibold tabular sm:w-16">{formatTime(a.time)}</div>
                  {d && <DoctorAvatar id={d.id} name={d.name} className="hidden size-8 sm:flex" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d?.name ?? 'Unknown doctor'}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {d?.speciality} · <span className="tabular">{maskPhone(a.phoneNumber)}</span>
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </motion.li>
              )
            })}
          </ul>
        )}
      </div>
    </motion.section>
  )
}
