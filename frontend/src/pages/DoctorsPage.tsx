import { useState } from 'react'
import { CalendarPlus, Search, SearchX, UserRound } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { DoctorTable } from '@/components/doctors/DoctorTable'
import { DoctorCard } from '@/components/doctors/DoctorCard'
import { DoctorDetailsDialog } from '@/components/doctors/DoctorDetailsDialog'
import { BookAppointmentDialog, type BookingPrefill } from '@/components/appointments/BookAppointmentDialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useDoctors, type AvailabilityFilter } from '@/hooks/useDoctors'
import { useApp } from '@/context/AppContext'

export default function DoctorsPage() {
  const { loadState } = useApp()
  const d = useDoctors()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [bookOpen, setBookOpen] = useState(false)
  const [prefill, setPrefill] = useState<BookingPrefill | undefined>()
  const selected = d.all.find((x) => x.id === selectedId) ?? null

  if (loadState === 'error') return <ErrorState />

  const book = (doctorId?: string, slotId?: string) => {
    setPrefill({ doctorId, slotId })
    setSelectedId(null)
    setBookOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Doctors"
        description="Roster, consulting days and live slot availability."
        actions={
          <Button onClick={() => book()}>
            <CalendarPlus /> Book appointment
          </Button>
        }
      />

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div className="flex flex-col gap-2 border-b p-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={d.query} onChange={(e) => d.setQuery(e.target.value)} placeholder="Search by name or speciality…" className="pl-9" aria-label="Search doctors" />
          </div>
          <div className="grid grid-cols-2 gap-2 md:flex">
            <Select value={d.speciality} onValueChange={d.setSpeciality}>
              <SelectTrigger className="md:w-[180px]" aria-label="Filter by speciality">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All specialities</SelectItem>
                {d.specialities.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={d.availability} onValueChange={(v) => d.setAvailability(v as AvailabilityFilter)}>
              <SelectTrigger className="md:w-[170px]" aria-label="Filter by availability">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any availability</SelectItem>
                <SelectItem value="today">Available today</SelectItem>
                <SelectItem value="week">Available this week</SelectItem>
                <SelectItem value="unavailable">Not available today</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {d.loading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-4 w-44" />
                <Skeleton className="ml-auto h-5 w-24 rounded-full" />
              </div>
            ))}
          </div>
        ) : d.all.length === 0 ? (
          <EmptyState icon={UserRound} title="No doctors yet" description="Doctors returned by the backend will appear here." />
        ) : d.doctors.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No doctors match your filters"
            description="Try a different name, speciality or availability."
            action={
              <Button variant="outline" size="sm" onClick={d.clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden lg:block">
              <DoctorTable doctors={d.doctors} onView={(x) => setSelectedId(x.id)} />
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2 lg:hidden">
              {d.doctors.map((x, i) => (
                <DoctorCard key={x.id} doctor={x} index={i} onView={(v) => setSelectedId(v.id)} />
              ))}
            </div>
          </>
        )}
        {!d.loading && d.doctors.length > 0 && (
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
            Showing {d.doctors.length} of {d.all.length} doctors
          </p>
        )}
      </div>

      <DoctorDetailsDialog doctor={selected} open={!!selected} onOpenChange={(o) => !o && setSelectedId(null)} onBook={book} />
      <BookAppointmentDialog open={bookOpen} onOpenChange={setBookOpen} prefill={prefill} />
    </>
  )
}
