import { CalendarCheck2, CalendarDays, CalendarClock, Stethoscope } from 'lucide-react'
import { StatCard } from '@/components/dashboard/StatCard'
import { AIAssistantCard } from '@/components/dashboard/AIAssistantCard'
import { TodayAppointments } from '@/components/dashboard/TodayAppointments'
import { ActivityTimeline } from '@/components/dashboard/ActivityTimeline'
import { ErrorState } from '@/components/shared/ErrorState'
import { useApp } from '@/context/AppContext'
import { greeting } from '@/utils/utils'

function pct(cur: number, prev: number) {
  if (prev < 3) return { value: '', direction: 'flat' as const } // too little history for a meaningful trend
  const p = Math.round(((cur - prev) / prev) * 100)
  return { value: `${p > 0 ? '+' : ''}${p}%`, direction: p > 0 ? ('up' as const) : p < 0 ? ('down' as const) : ('flat' as const) }
}

export default function DashboardPage() {
  const { stats, loadState, doctors } = useApp()
  if (loadState === 'error') return <ErrorState />
  const loading = loadState === 'loading'
  const specialities = new Set(doctors.map((d) => d.speciality)).size
  const weekTrend = pct(stats.bookedThisWeek, stats.bookedPrevWeek)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{greeting()}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Here’s what’s happening at your clinic today.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} icon={Stethoscope} label="Total Doctors" value={stats.totalDoctors} description={`${specialities} specialities on roster`} accent="indigo" loading={loading} />
        <StatCard index={1} icon={CalendarDays} label="Total Appointments" value={stats.totalAppointments} description={`${stats.bookedThisWeek} this week`} trend={weekTrend.direction === 'flat' ? undefined : weekTrend} accent="cyan" loading={loading} />
        <StatCard index={2} icon={CalendarCheck2} label="Today’s Appointments" value={stats.todaysAppointments} description={`${stats.upcoming} upcoming overall`} accent="emerald" loading={loading} />
        <StatCard index={3} icon={CalendarClock} label="Available Slots" value={stats.availableSlots} description={`${stats.availableToday} still open today`} accent="amber" loading={loading} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <AIAssistantCard />
        </div>
        <div className="lg:col-span-3">
          <TodayAppointments />
        </div>
      </div>

      <ActivityTimeline />
    </div>
  )
}
