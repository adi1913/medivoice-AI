import { AnimatePresence, motion } from 'motion/react'
import { Bell, CalendarCheck2, CalendarX2, ChevronRight, Info, LogOut, Menu, Moon, PhoneMissed, Settings, Sun, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ModeBadge } from '@/components/shared/ModeBadge'
import { useApp } from '@/context/AppContext'
import { useRouter } from '@/utils/router'
import { cn, relativeTime } from '@/utils/utils'
import { toast } from 'sonner'
import { navItemFor } from './nav'

const NOTIF_ICON = { booked: CalendarCheck2, cancelled: CalendarX2, missed: PhoneMissed, info: Info }
const NOTIF_TONE = { booked: 'text-success bg-success-soft', cancelled: 'text-destructive bg-destructive-soft', missed: 'text-warning bg-warning-soft', info: 'text-primary bg-info-soft' }

export function Header({ onOpenMobileNav }: { onOpenMobileNav: () => void }) {
  const { path, navigate } = useRouter()
  const { settings, updateSettings, notifications, markAllNotificationsRead, clearNotifications, dataMode, voiceMode } = useApp()
  const item = navItemFor(path)
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const unread = notifications.filter((n) => !n.read).length
  const mode = dataMode === 'live' && voiceMode === 'live' ? 'live' : 'demo'

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md sm:px-6">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onOpenMobileNav} aria-label="Open navigation">
        <Menu />
      </Button>

      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
          <button onClick={() => navigate('/')} className="rounded hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring outline-none">
            MediVoice
          </button>
          <ChevronRight className="size-3" aria-hidden />
          <span aria-current="page" className="text-foreground/80">
            {item.label}
          </span>
        </nav>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={item.path} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.14 }} className="truncate text-[15px] font-semibold tracking-tight">
            {item.label}
          </motion.p>
        </AnimatePresence>
      </div>

      <ModeBadge mode={mode} className="hidden sm:inline-flex" />

      {/* Notifications */}
      <DropdownMenu onOpenChange={(open) => !open && unread && markAllNotificationsRead()}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell />
                <AnimatePresence>
                  {unread > 0 && (
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
                      {unread > 9 ? '9+' : unread}
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Notifications</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-80 p-0">
          <div className="flex items-center justify-between border-b px-3 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {notifications.length > 0 && (
              <button onClick={clearNotifications} className="text-xs text-muted-foreground hover:text-foreground">
                Clear all
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto p-1">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="mx-auto size-5 text-muted-foreground/60" aria-hidden />
                <p className="mt-2 text-sm font-medium">You’re all caught up</p>
                <p className="text-xs text-muted-foreground">Bookings and cancellations will show up here.</p>
              </div>
            ) : (
              notifications.map((n) => {
                const Icon = NOTIF_ICON[n.kind]
                return (
                  <DropdownMenuItem key={n.id} className="items-start gap-3 py-2" onSelect={() => navigate(n.kind === 'missed' ? '/calls' : '/appointments')}>
                    <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', NOTIF_TONE[n.kind])}>
                      <Icon className="!size-3.5 !text-current" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-[13px] font-medium">
                        {n.title}
                        {!n.read && <span className="size-1.5 rounded-full bg-primary" aria-label="unread" />}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{n.description}</span>
                      <span className="text-[11px] text-muted-foreground/80">{relativeTime(n.timestamp)}</span>
                    </span>
                  </DropdownMenuItem>
                )
              })
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Theme */}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" onClick={() => updateSettings({ theme: isDark ? 'light' : 'dark' })} aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={isDark ? 'd' : 'l'} initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={{ duration: 0.18 }} className="grid place-items-center">
                {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </motion.span>
            </AnimatePresence>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{settings.theme === 'system' ? 'Theme: following system' : isDark ? 'Light theme' : 'Dark theme'}</TooltipContent>
      </Tooltip>

      {/* Profile */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" aria-label="Open profile menu">
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary/10 text-[11px] font-semibold text-primary">KI</AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <p className="text-sm font-medium">Dr. Kavya Iyer</p>
            <p className="text-xs text-muted-foreground">admin@sunriseclinic.in</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => navigate('/settings')}>
            <User /> Profile & clinic
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate('/settings')}>
            <Settings /> Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => toast.info('Sign-out is handled by your auth provider', { description: 'Authentication is not part of this frontend build.' })}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
