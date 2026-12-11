import { motion } from 'motion/react'
import { Activity, CalendarCheck2, CalendarX2, PhoneCall, Search } from 'lucide-react'
import { EmptyState } from '@/components/shared/EmptyState'
import { Skeleton } from '@/components/ui/skeleton'
import { useApp } from '@/context/AppContext'
import type { ActivityType } from '@/types'
import { cn, relativeTime } from '@/utils/utils'

const META: Record<ActivityType, { icon: typeof Activity; tone: string }> = {
  booked: { icon: CalendarCheck2, tone: 'bg-success-soft text-success' },
  cancelled: { icon: CalendarX2, tone: 'bg-destructive-soft text-destructive' },
  availability_checked: { icon: Search, tone: 'bg-info-soft text-primary' },
  call_completed: { icon: PhoneCall, tone: 'bg-[oklch(0.95_0.03_210)] text-[oklch(0.5_0.1_220)] dark:bg-[oklch(0.28_0.04_220)] dark:text-cyan' },
}

export function ActivityTimeline({ limit = 8 }: { limit?: number }) {
  const { activity, loadState } = useApp()
  const items = activity.slice(0, limit)
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.4 }} aria-labelledby="activity-title" className="rounded-xl border bg-card shadow-xs">
      <div className="px-5 pt-5 pb-2">
        <h2 id="activity-title" className="text-[15px] font-semibold tracking-tight">
          Recent Activity
        </h2>
        <p className="text-[13px] text-muted-foreground">Bookings, cancellations and availability checks</p>
      </div>
      {loadState === 'loading' ? (
        <div className="space-y-4 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-48" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Activity} title="No activity yet" description="Actions taken by the assistant and your team will be logged here." />
      ) : (
        <ol className="relative px-5 pt-2 pb-5">
          {items.map((e, i) => {
            const { icon: Icon, tone } = META[e.type]
            return (
              <motion.li key={e.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.04 }} className="relative flex gap-3 pb-5 last:pb-0">
                {i < items.length - 1 && <span aria-hidden className="absolute top-9 bottom-0 left-4 w-px bg-border" />}
                <span className={cn('relative grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-card', tone)}>
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-medium">{e.title}</p>
                    <time dateTime={e.timestamp} className="text-xs text-muted-foreground">
                      {relativeTime(e.timestamp)}
                    </time>
                  </div>
                  <p className="truncate text-[13px] text-muted-foreground">{e.description}</p>
                </div>
              </motion.li>
            )
          })}
        </ol>
      )}
    </motion.section>
  )
}
