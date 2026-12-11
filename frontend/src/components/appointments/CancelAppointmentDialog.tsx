import { useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useApp } from '@/context/AppContext'
import type { Appointment } from '@/types'
import { formatDate, formatTime, maskPhone } from '@/utils/utils'

export function CancelAppointmentDialog({ appointment, open, onOpenChange, onCancelled }: { appointment: Appointment | null; open: boolean; onOpenChange: (o: boolean) => void; onCancelled?: () => void }) {
  const { cancelAppointment, doctorById } = useApp()
  const [busy, setBusy] = useState(false)
  const doctor = appointment ? doctorById(appointment.doctorId) : undefined

  const confirm = async () => {
    if (!appointment) return
    setBusy(true)
    try {
      await cancelAppointment(appointment.id)
      toast.success('Appointment cancelled', { description: 'The slot is available for booking again.' })
      onOpenChange(false)
      onCancelled?.()
    } catch (e) {
      toast.error('Could not cancel', { description: e instanceof Error ? e.message : 'Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md" showClose={!busy}>
        <DialogHeader>
          <div className="mb-2 grid size-10 place-items-center rounded-full bg-destructive-soft">
            <AlertTriangle className="size-5 text-destructive" aria-hidden />
          </div>
          <DialogTitle>Cancel this appointment?</DialogTitle>
          <DialogDescription>The patient’s slot will be released. This can’t be undone.</DialogDescription>
        </DialogHeader>
        {appointment && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-surface-muted/50 p-3 text-sm">
            <dt className="text-muted-foreground">Doctor</dt>
            <dd className="font-medium">{doctor?.name}</dd>
            <dt className="text-muted-foreground">When</dt>
            <dd>
              {formatDate(appointment.date, { weekday: 'short', day: 'numeric', month: 'short' })}, {formatTime(appointment.time)}
            </dd>
            <dt className="text-muted-foreground">Patient</dt>
            <dd className="tabular">{maskPhone(appointment.phoneNumber)}</dd>
          </dl>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep appointment
          </Button>
          <Button variant="destructive" onClick={() => void confirm()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Cancel appointment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
