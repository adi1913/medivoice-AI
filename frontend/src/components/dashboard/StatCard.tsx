import { useEffect } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/utils/utils'

function AnimatedNumber({ value }: { value: number }) {
  const mv = useMotionValue(0)
  const rounded = useTransform(mv, (v) => Math.round(v).toLocaleString('en-IN'))
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      mv.set(value)
      return
    }
    const controls = animate(mv, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1] })
    return () => controls.stop()
  }, [value, mv])
  return <motion.span>{rounded}</motion.span>
}

export interface StatCardProps {
  icon: LucideIcon
  label: string
  value: number
  description: string
  trend?: { value: string; direction: 'up' | 'down' | 'flat'; positive?: boolean }
  accent?: 'indigo' | 'cyan' | 'emerald' | 'amber'
  loading?: boolean
  index?: number
}

const ACCENTS = {
  indigo: 'bg-info-soft text-primary',
  cyan: 'bg-[oklch(0.95_0.03_210)] text-[oklch(0.5_0.1_220)] dark:bg-[oklch(0.28_0.04_220)] dark:text-cyan',
  emerald: 'bg-success-soft text-success',
  amber: 'bg-warning-soft text-[oklch(0.55_0.13_65)] dark:text-warning',
}

/** Animated dashboard card — counts up, lifts subtly on hover. */
export function StatCard({ icon: Icon, label, value, description, trend, accent = 'indigo', loading, index = 0 }: StatCardProps) {
  const positive = trend?.positive ?? trend?.direction === 'up'
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2 }}
      className="group relative overflow-hidden rounded-xl border bg-card p-5 shadow-xs transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        <div className={cn('grid size-9 place-items-center rounded-lg transition-transform duration-300 group-hover:scale-105', ACCENTS[accent])}>
          <Icon className="size-[18px]" aria-hidden />
        </div>
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-20" />
      ) : (
        <p className="mt-1 text-[28px] leading-tight font-semibold tracking-tight tabular">
          <AnimatedNumber value={value} />
        </p>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs">
        {trend && trend.direction !== 'flat' && (
          <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium', positive ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive')}>
            {trend.direction === 'up' ? <TrendingUp className="size-3" aria-hidden /> : <TrendingDown className="size-3" aria-hidden />}
            {trend.value}
          </span>
        )}
        <span className="truncate text-muted-foreground">{description}</span>
      </div>
    </motion.div>
  )
}
