import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Doctor, AppointmentStatus } from '@/types'
import type { DateFilter } from '@/hooks/useAppointments'

interface Props {
  query: string
  setQuery: (v: string) => void
  status: AppointmentStatus | 'all'
  setStatus: (v: AppointmentStatus | 'all') => void
  doctorId: string
  setDoctorId: (v: string) => void
  dateFilter: DateFilter
  setDateFilter: (v: DateFilter) => void
  customDate: string
  setCustomDate: (v: string) => void
  doctors: Doctor[]
  hasFilters: boolean
  clearFilters: () => void
}

export function AppointmentFilters(p: Props) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:items-center">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={p.query} onChange={(e) => p.setQuery(e.target.value)} placeholder="Search doctor, speciality, reason or phone…" className="pl-9" aria-label="Search appointments" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Select value={p.status} onValueChange={(v) => p.setStatus(v as AppointmentStatus | 'all')}>
          <SelectTrigger className="sm:w-[140px]" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={p.doctorId} onValueChange={p.setDoctorId}>
          <SelectTrigger className="sm:w-[180px]" aria-label="Filter by doctor">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All doctors</SelectItem>
            {p.doctors.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={p.dateFilter} onValueChange={(v) => p.setDateFilter(v as DateFilter)}>
          <SelectTrigger className="sm:w-[140px]" aria-label="Filter by date">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any date</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="tomorrow">Tomorrow</SelectItem>
            <SelectItem value="week">Next 7 days</SelectItem>
            <SelectItem value="past">Past</SelectItem>
            <SelectItem value="custom">Pick a date…</SelectItem>
          </SelectContent>
        </Select>
        {p.dateFilter === 'custom' && <Input type="date" value={p.customDate} onChange={(e) => p.setCustomDate(e.target.value)} className="sm:w-[160px]" aria-label="Appointment date" />}
        {p.hasFilters && (
          <Button variant="ghost" onClick={p.clearFilters} className="text-muted-foreground">
            <X /> Clear
          </Button>
        )}
      </div>
    </div>
  )
}
