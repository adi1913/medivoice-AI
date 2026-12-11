import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/utils/utils'

/** Compact stat used in page summary strips (Appointments, Call History). */
export function MiniStat({ icon: Icon, label, value, tone = 'default', index = 0 }: { icon: LucideIcon; label: string; value: number | string; tone?: 'default' | 'success' | 'destructive' | 'warning'; index?: number }) {
  const tones = {
    default: 'text-primary bg-info-soft',
    success: 'text-success bg-success-soft',
    destructive: 'text-destructive bg-destructive-soft',
    warning: 'text-[oklch(0.55_0.13_65)] bg-warning-soft dark:text-warning',
  }
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3.5 shadow-xs">
      <div className={cn('grid size-9 place-items-center rounded-lg', tones[tone])}>
        <Icon className="size-4" aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tracking-tight tabular">{value}</p>
      </div>
    </motion.div>
  )
}
