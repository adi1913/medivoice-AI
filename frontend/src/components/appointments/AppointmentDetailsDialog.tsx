import { CalendarDays, Clock, Hash, Mic, MonitorSmartphone, Phone, Stethoscope, FileText } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import type { AppointmentRow } from '@/hooks/useAppointments'
import { formatDate, formatTime, maskPhone } from '@/utils/utils'

export function AppointmentDetailsDialog({ appointment: a, open, onOpenChange, onCancel }: { appointment: AppointmentRow | null; open: boolean; onOpenChange: (o: boolean) => void; onCancel: (a: AppointmentRow) => void }) {
  const cancellable = a && (a.status === 'confirmed' || a.status === 'pending')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {a && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-2">
                <DialogTitle>Appointment details</DialogTitle>
                <StatusBadge status={a.status} />
              </div>
              <DialogDescription>
                Booked {a.createdAt ? new Date(a.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'} via {a.source === 'voice' ? 'voice assistant' : 'dashboard'}
              </DialogDescription>
            </DialogHeader>

            {a.doctor && (
              <div className="flex items-center gap-3 rounded-lg border p-3">
                <DoctorAvatar id={a.doctor.id} name={a.doctor.name} className="size-10" />
                <div>
                  <p className="font-medium">{a.doctor.name}</p>
                  <p className="text-[13px] text-muted-foreground">
                    {a.doctor.speciality}
                    {a.doctor.room ? ` · ${a.doctor.room}` : ''}
                  </p>
                </div>
              </div>
            )}

            <dl className="grid gap-3 text-sm">
              {[
                { icon: CalendarDays, label: 'Date', value: formatDate(a.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) },
                { icon: Clock, label: 'Time', value: formatTime(a.time) },
                { icon: Phone, label: 'Patient phone', value: maskPhone(a.phoneNumber) },
                { icon: a.source === 'voice' ? Mic : MonitorSmartphone, label: 'Source', value: a.source === 'voice' ? 'MediVoice AI call' : 'Clinic dashboard' },
                { icon: FileText, label: 'Reason', value: a.reason ?? '—' },
                { icon: Stethoscope, label: 'Speciality', value: a.doctor?.speciality ?? '—' },
                { icon: Hash, label: 'Reference', value: a.id.slice(-10).toUpperCase() },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="flex items-center gap-3">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate font-medium tabular">{value}</dd>
                </div>
              ))}
            </dl>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              {cancellable && (
                <Button variant="destructive" onClick={() => onCancel(a)}>
                  Cancel appointment
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
