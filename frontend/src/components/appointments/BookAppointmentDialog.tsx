import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { CalendarPlus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useApp } from '@/context/AppContext'
import { cn, formatDate, formatTime } from '@/utils/utils'

export interface BookingPrefill {
  doctorId?: string
  slotId?: string
}

const PHONE_RE = /^(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/

export function BookAppointmentDialog({ open, onOpenChange, prefill }: { open: boolean; onOpenChange: (o: boolean) => void; prefill?: BookingPrefill }) {
  const { doctors, bookAppointment } = useApp()
  const [doctorId, setDoctorId] = useState('')
  const [date, setDate] = useState('')
  const [slotId, setSlotId] = useState('')
  const [phone, setPhone] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  // Reset/prefill whenever the dialog opens
  useEffect(() => {
    if (!open) return
    const d = doctors.find((x) => x.id === prefill?.doctorId)
    const s = d?.slots.find((x) => x.id === prefill?.slotId)
    setDoctorId(d?.id ?? '')
    setDate(s?.date ?? '')
    setSlotId(s?.id ?? '')
    setPhone('')
    setReason('')
    setPhoneError(null)
  }, [open, prefill, doctors])

  const doctor = doctors.find((d) => d.id === doctorId)
  const openSlots = useMemo(() => {
    const now = new Date()
    return (doctor?.slots ?? []).filter((s) => {
      const [y, m, d] = s.date.split('-').map(Number)
      const [h, min] = s.time.split(':').map(Number)
      return s.status === 'available' && new Date(y, m - 1, d, h, min) > now
    })
  }, [doctor])
  const dates = useMemo(() => Array.from(new Set(openSlots.map((s) => s.date))), [openSlots])
  const slotsForDate = openSlots.filter((s) => s.date === date)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!PHONE_RE.test(phone.trim())) {
      setPhoneError('Enter a valid 10-digit Indian mobile number')
      return
    }
    if (!doctorId || !slotId) return
    setSubmitting(true)
    try {
      const digits = phone.replace(/\D/g, '').slice(-10)
      const apt = await bookAppointment({ phoneNumber: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`, doctorId, slotId, reason: reason.trim() || undefined, source: 'dashboard' })
      toast.success('Appointment booked', { description: `${doctor?.name} · ${formatDate(apt.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${formatTime(apt.time)}` })
      onOpenChange(false)
    } catch (err) {
      toast.error('Booking failed', { description: err instanceof Error ? err.message : 'Please try again.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="size-5 text-primary" aria-hidden /> Book appointment
          </DialogTitle>
          <DialogDescription>Reserve an open slot on behalf of a patient.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="book-doctor">Doctor</Label>
            <Select value={doctorId} onValueChange={(v) => { setDoctorId(v); setDate(''); setSlotId('') }}>
              <SelectTrigger id="book-doctor">
                <SelectValue placeholder="Select a doctor" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} — {d.speciality}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="book-date">Date</Label>
            <Select value={date} onValueChange={(v) => { setDate(v); setSlotId('') }} disabled={!doctor}>
              <SelectTrigger id="book-date">
                <SelectValue placeholder={doctor ? (dates.length ? 'Select a date' : 'No open dates') : 'Choose a doctor first'} />
              </SelectTrigger>
              <SelectContent>
                {dates.map((d) => (
                  <SelectItem key={d} value={d}>
                    {formatDate(d, { weekday: 'long', day: 'numeric', month: 'short' })} · {openSlots.filter((s) => s.date === d).length} open
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <fieldset className="grid gap-2" disabled={!date}>
            <legend className="mb-2 text-sm font-medium">Time</legend>
            {!date ? (
              <p className="text-[13px] text-muted-foreground">Pick a date to see open times.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Available times">
                {slotsForDate.map((s) => (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    type="button"
                    role="radio"
                    aria-checked={slotId === s.id}
                    key={s.id}
                    onClick={() => setSlotId(s.id)}
                    className={cn('h-9 rounded-md border text-[13px] font-medium tabular transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring', slotId === s.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-surface hover:border-primary/40 hover:bg-accent')}
                  >
                    {formatTime(s.time)}
                  </motion.button>
                ))}
              </div>
            )}
          </fieldset>

          <div className="grid gap-2">
            <Label htmlFor="book-phone">Patient mobile number</Label>
            <Input id="book-phone" inputMode="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => { setPhone(e.target.value); setPhoneError(null) }} aria-invalid={!!phoneError} aria-describedby={phoneError ? 'book-phone-err' : undefined} required />
            {phoneError && (
              <p id="book-phone-err" className="text-xs text-destructive">
                {phoneError}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="book-reason">
              Reason <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input id="book-reason" placeholder="e.g. Follow-up consultation" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={80} />
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!slotId || !phone || submitting}>
              {submitting && <Loader2 className="animate-spin" />} Confirm booking
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
