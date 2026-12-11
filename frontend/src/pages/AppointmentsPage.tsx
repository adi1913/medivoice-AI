import { useEffect, useState } from 'react'
import { CalendarCheck2, CalendarClock, CalendarPlus, CalendarRange, CalendarX2, SearchX } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { MiniStat } from '@/components/shared/MiniStat'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { AppointmentFilters } from '@/components/appointments/AppointmentFilters'
import { AppointmentTable } from '@/components/appointments/AppointmentTable'
import { AppointmentDetailsDialog } from '@/components/appointments/AppointmentDetailsDialog'
import { CancelAppointmentDialog } from '@/components/appointments/CancelAppointmentDialog'
import { BookAppointmentDialog } from '@/components/appointments/BookAppointmentDialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useApp } from '@/context/AppContext'
import { useAppointments, type DateFilter } from '@/hooks/useAppointments'
import { useRouter } from '@/utils/router'

const PAGE_SIZE = 12

export default function AppointmentsPage() {
  const { stats, doctors, loadState } = useApp()
  const { params } = useRouter()
  const f = useAppointments()
  const [viewId, setViewId] = useState<string | null>(null)
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [bookOpen, setBookOpen] = useState(false)
  const [page, setPage] = useState(1)

  // Deep link from dashboard: #/appointments?date=today
  const dateParam = params.get('date')
  const { setDateFilter } = f
  useEffect(() => {
    if (dateParam) setDateFilter(dateParam as DateFilter)
  }, [dateParam, setDateFilter])

  useEffect(() => setPage(1), [f.query, f.status, f.doctorId, f.dateFilter, f.customDate])

  if (loadState === 'error') return <ErrorState />

  const viewing = f.rows.find((r) => r.id === viewId) ?? null
  const cancelling = f.rows.find((r) => r.id === cancelId) ?? null
  const pages = Math.max(1, Math.ceil(f.rows.length / PAGE_SIZE))
  const visible = f.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <>
      <PageHeader
        title="Appointments"
        description="Every booking made by phone or from the dashboard."
        actions={
          <Button onClick={() => setBookOpen(true)}>
            <CalendarPlus /> New appointment
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat index={0} icon={CalendarRange} label="Total appointments" value={stats.totalAppointments} />
        <MiniStat index={1} icon={CalendarCheck2} label="Confirmed" value={stats.confirmed} tone="success" />
        <MiniStat index={2} icon={CalendarX2} label="Cancelled" value={stats.cancelled} tone="destructive" />
        <MiniStat index={3} icon={CalendarClock} label="Upcoming" value={stats.upcoming} tone="warning" />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <AppointmentFilters {...f} doctors={doctors} />
        {f.loading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : f.rows.length === 0 ? (
          <EmptyState
            icon={f.total === 0 ? CalendarClock : SearchX}
            title={f.total === 0 ? 'No appointments yet' : 'No appointments match these filters'}
            description={f.total === 0 ? 'Appointments booked by the voice assistant will appear here.' : 'Try widening the date range or clearing filters.'}
            action={
              f.hasFilters ? (
                <Button variant="outline" size="sm" onClick={f.clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <AppointmentTable rows={visible} onView={(a) => setViewId(a.id)} onCancel={(a) => { setViewId(null); setCancelId(a.id) }} />
        )}
        {f.rows.length > 0 && (
          <div className="flex flex-col items-center justify-between gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground sm:flex-row">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, f.rows.length)} of {f.rows.length}
            </span>
            {pages > 1 && (
              <nav className="flex items-center gap-1" aria-label="Pagination">
                <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <span className="px-2 tabular">
                  {page} / {pages}
                </span>
                <Button variant="outline" size="sm" disabled={page === pages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </nav>
            )}
          </div>
        )}
      </div>

      <AppointmentDetailsDialog appointment={viewing} open={!!viewing} onOpenChange={(o) => !o && setViewId(null)} onCancel={(a) => { setViewId(null); setCancelId(a.id) }} />
      <CancelAppointmentDialog appointment={cancelling} open={!!cancelling} onOpenChange={(o) => !o && setCancelId(null)} />
      <BookAppointmentDialog open={bookOpen} onOpenChange={setBookOpen} />
    </>
  )
}
