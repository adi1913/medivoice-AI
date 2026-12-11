import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn, initials } from '@/utils/utils'

const TONES = [
  'bg-[oklch(0.94_0.04_268)] text-[oklch(0.42_0.16_268)] dark:bg-[oklch(0.3_0.06_268)] dark:text-[oklch(0.85_0.08_268)]',
  'bg-[oklch(0.94_0.04_210)] text-[oklch(0.42_0.1_220)] dark:bg-[oklch(0.3_0.05_220)] dark:text-[oklch(0.85_0.07_210)]',
  'bg-[oklch(0.94_0.04_160)] text-[oklch(0.42_0.1_160)] dark:bg-[oklch(0.3_0.05_160)] dark:text-[oklch(0.85_0.07_160)]',
  'bg-[oklch(0.95_0.04_70)] text-[oklch(0.45_0.1_60)] dark:bg-[oklch(0.32_0.05_70)] dark:text-[oklch(0.86_0.08_75)]',
  'bg-[oklch(0.95_0.03_330)] text-[oklch(0.45_0.12_330)] dark:bg-[oklch(0.3_0.05_330)] dark:text-[oklch(0.86_0.07_330)]',
]

function tone(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TONES[h % TONES.length]
}

export function DoctorAvatar({ id, name, className }: { id: string; name: string; className?: string }) {
  return (
    <Avatar className={cn('size-9', className)}>
      <AvatarFallback className={cn('text-[12px] font-semibold', tone(id))}>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}
