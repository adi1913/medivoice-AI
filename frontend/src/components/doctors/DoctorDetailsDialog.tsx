import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Award, CalendarDays, Clock, DoorOpen, GraduationCap } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import type { DoctorView } from '@/hooks/useDoctors'
import { cn, formatDate, formatTime, todayISO } from '@/utils/utils'

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function DoctorDetailsDialog({ doctor, open, onOpenChange, onBook }: { doctor: DoctorView | null; open: boolean; onOpenChange: (o: boolean) => void; onBook: (doctorId: string, slotId?: string) => void }) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  const upcomingDates = useMemo(() => {
    if (!doctor) return []
    const today = todayISO()
    return Array.from(new Set(doctor.slots.filter((s) => s.date >= today).map((s) => s.date))).slice(0, 10)
  }, [doctor])

  const activeDate = selectedDate && upcomingDates.includes(selectedDate) ? selectedDate : upcomingDates[0]
  const now = new Date()
  const daySlots = (doctor?.slots ?? []).filter((s) => s.date === activeDate)

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setSelectedDate(null) }}>
      <DialogContent className="sm:max-w-2xl">
        {doctor && (
          <>
            <DialogHeader className="flex-row items-center gap-4 space-y-0">
              <DoctorAvatar id={doctor.id} name={doctor.name} className="size-14 text-base" />
              <div className="min-w-0">
                <DialogTitle className="text-xl">{doctor.name}</DialogTitle>
                <DialogDescription className="mt-1 flex flex-wrap items-center gap-2">
                  <span>{doctor.speciality}</span>
                  <StatusBadge status={doctor.availableToday ? 'available' : 'unavailable'} />
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="grid gap-3 rounded-lg border bg-surface-muted/50 p-4 text-sm sm:grid-cols-2">
              <p className="flex items-center gap-2">
                <Award className="size-4 text-muted-foreground" aria-hidden /> {doctor.experience} years experience
              </p>
              {doctor.room && (
                <p className="flex items-center gap-2">
                  <DoorOpen className="size-4 text-muted-foreground" aria-hidden /> {doctor.room}
                </p>
              )}
              {doctor.qualification && (
                <p className="flex items-center gap-2 sm:col-span-2">
                  <GraduationCap className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {doctor.qualification}
                </p>
              )}
              {doctor.bio && <p className="text-muted-foreground sm:col-span-2">{doctor.bio}</p>}
            </div>

            <div>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="size-4 text-muted-foreground" aria-hidden /> Consulting days
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {ALL_DAYS.map((d) => {
                  const on = doctor.availableDays.includes(d)
                  return (
                    <span key={d} className={cn('rounded-md border px-2.5 py-1 text-xs font-medium', on ? 'border-primary/25 bg-info-soft text-primary' : 'text-muted-foreground/60 line-through')}>
                      {d}
                    </span>
                  )
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Clock className="size-4 text-muted-foreground" aria-hidden /> Appointment slots
                </h3>
                <span className="text-xs text-muted-foreground">{doctor.openSlots} open in the next 2 weeks</span>
              </div>
              {upcomingDates.length === 0 ? (
                <p className="text-sm text-muted-foreground">No upcoming consulting days in the schedule.</p>
              ) : (
                <>
                  <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Choose a date">
                    {upcomingDates.map((d) => {
                      const openCount = doctor.slots.filter((s) => s.date === d && s.status === 'available').length
                      const active = d === activeDate
                      return (
                        <button
                          key={d}
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedDate(d)}
                          className={cn('flex min-w-[64px] shrink-0 flex-col items-center rounded-lg border px-2.5 py-2 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring', active ? 'border-primary bg-primary text-primary-foreground' : 'bg-surface hover:bg-muted')}
                        >
                          <span className={cn('font-medium', !active && 'text-muted-foreground')}>{formatDate(d, { weekday: 'short' })}</span>
                          <span className="text-base font-semibold tabular">{formatDate(d, { day: 'numeric' })}</span>
                          <span className={cn('text-[10px]', active ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{openCount} open</span>
                        </button>
                      )
                    })}
                  </div>
                  <motion.div key={activeDate} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="tabpanel">
                    {daySlots.map((s) => {
                      const [y, m, d] = s.date.split('-').map(Number)
                      const [h, mi] = s.time.split(':').map(Number)
                      const past = new Date(y, m - 1, d, h, mi) < now
                      const available = s.status === 'available' && !past
                      return (
                        <button
                          key={s.id}
                          disabled={!available}
                          onClick={() => onBook(doctor.id, s.id)}
                          className={cn('h-9 rounded-md border text-[13px] font-medium tabular transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring', available ? 'border-success/30 bg-success-soft/60 text-success hover:bg-success-soft' : 'cursor-not-allowed bg-muted text-muted-foreground/60 line-through')}
                          aria-label={`${formatTime(s.time)} ${available ? 'available — book' : past ? 'past' : 'booked'}`}
                        >
                          {formatTime(s.time)}
                        </button>
                      )
                    })}
                  </motion.div>
                  <p className="mt-2 text-xs text-muted-foreground">Select a green slot to book it.</p>
                </>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={() => onBook(doctor.id)} disabled={doctor.openSlots === 0}>
                Book appointment
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
