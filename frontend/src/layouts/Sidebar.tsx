import { motion } from 'motion/react'
import { ChevronsLeft, ChevronsRight, LifeBuoy, Stethoscope } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { useRouter } from '@/utils/router'
import { useVoiceCall } from '@/context/VoiceContext'
import { useApp } from '@/context/AppContext'
import { cn } from '@/utils/utils'
import { NAV_ITEMS } from './nav'

interface SidebarProps {
  collapsed: boolean
  onToggle?: () => void
  onNavigate?: () => void
  onHelp: () => void
  /** Drawer variant for mobile (always expanded, no collapse button). */
  variant?: 'desktop' | 'drawer'
}

function NavTooltip({ show, label, children }: { show: boolean; label: string; children: React.ReactNode }) {
  if (!show) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

export function Sidebar({ collapsed, onToggle, onNavigate, onHelp, variant = 'desktop' }: SidebarProps) {
  const { path, navigate } = useRouter()
  const call = useVoiceCall()
  const { stats, settings } = useApp()
  const isCollapsed = variant === 'desktop' && collapsed

  const labelMotion = {
    initial: false,
    animate: { opacity: isCollapsed ? 0 : 1, width: isCollapsed ? 0 : 'auto' },
    transition: { duration: 0.18 },
  } as const

  return (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className={cn('flex h-16 shrink-0 items-center gap-2.5 px-4', isCollapsed && 'justify-center px-0')}>
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Stethoscope className="size-4" aria-hidden />
        </div>
        <motion.div {...labelMotion} className="overflow-hidden whitespace-nowrap">
          <p className="text-[15px] leading-none font-semibold tracking-tight">MediVoice AI</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">{settings.clinicName}</p>
        </motion.div>
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-2">
        {!isCollapsed && <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-muted-foreground/80 uppercase">Workspace</p>}
        <ul className="flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = path === item.path
            const Icon = item.icon
            const badge = item.path === '/appointments' ? stats.todaysAppointments : null
            const onCall = item.path === '/assistant' && call.isActive
            return (
              <li key={item.path}>
                <NavTooltip show={isCollapsed} label={item.label}>
                  <button
                    onClick={() => {
                      navigate(item.path)
                      onNavigate?.()
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group relative flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      isCollapsed && 'justify-center px-0',
                    )}
                  >
                    {active && (
                      <motion.span layoutId={`nav-active-${variant}`} className="absolute inset-0 rounded-md border bg-surface shadow-xs" transition={{ type: 'spring', stiffness: 500, damping: 38 }} aria-hidden />
                    )}
                    {active && !isCollapsed && <span className="absolute top-1/2 -left-3 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" aria-hidden />}
                    <Icon className={cn('relative size-[18px] shrink-0', active && 'text-primary')} aria-hidden />
                    <motion.span {...labelMotion} className="relative overflow-hidden text-left whitespace-nowrap">
                      {item.label}
                    </motion.span>
                    {!isCollapsed && onCall && (
                      <span className="relative ml-auto inline-flex items-center gap-1 rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success">
                        <span className="size-1.5 animate-pulse rounded-full bg-success" /> Live
                      </span>
                    )}
                    {!isCollapsed && !onCall && badge !== null && badge > 0 && (
                      <span className="relative ml-auto rounded-full bg-muted px-1.5 text-[11px] font-medium tabular text-muted-foreground">{badge}</span>
                    )}
                    {isCollapsed && onCall && <span className="absolute top-1.5 right-2 size-2 rounded-full bg-success ring-2 ring-sidebar" aria-label="Call in progress" />}
                  </button>
                </NavTooltip>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Bottom section */}
      <div className="border-t border-sidebar-border px-3 py-3">
        <NavTooltip show={isCollapsed} label="Help & Support">
          <button onClick={onHelp} className={cn('flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', isCollapsed && 'justify-center px-0')}>
            <LifeBuoy className="size-[18px] shrink-0" aria-hidden />
            <motion.span {...labelMotion} className="overflow-hidden whitespace-nowrap">
              Help & Support
            </motion.span>
          </button>
        </NavTooltip>

        <NavTooltip show={isCollapsed} label="Dr. Kavya Iyer · Clinic Admin">
          <button
            onClick={() => {
              navigate('/settings')
              onNavigate?.()
            }}
            className={cn('mt-1 flex w-full items-center gap-2.5 rounded-md p-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', isCollapsed && 'justify-center')}
            aria-label="Profile: Dr. Kavya Iyer, Clinic Admin"
          >
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary/10 text-[11px] font-semibold text-primary">KI</AvatarFallback>
            </Avatar>
            <motion.div {...labelMotion} className="min-w-0 overflow-hidden whitespace-nowrap">
              <p className="truncate text-[13px] font-medium">Dr. Kavya Iyer</p>
              <p className="truncate text-[11px] text-muted-foreground">Clinic Admin</p>
            </motion.div>
          </button>
        </NavTooltip>

        {variant === 'desktop' && onToggle && (
          <button
            onClick={onToggle}
            className={cn('mt-1 flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', isCollapsed && 'justify-center px-0')}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? <ChevronsRight className="size-[18px]" aria-hidden /> : <ChevronsLeft className="size-[18px]" aria-hidden />}
            <motion.span {...labelMotion} className="overflow-hidden whitespace-nowrap">
              Collapse sidebar
            </motion.span>
          </button>
        )}
      </div>
    </div>
  )
}
