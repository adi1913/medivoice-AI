import { CalendarDays, History, LayoutDashboard, Settings, Stethoscope, AudioLines, type LucideIcon } from 'lucide-react'
import type { RoutePath } from '@/utils/router'

export interface NavItem {
  path: RoutePath
  label: string
  icon: LucideIcon
  description: string
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, description: 'Clinic activity at a glance' },
  { path: '/assistant', label: 'AI Assistant', icon: AudioLines, description: 'Talk to the voice receptionist' },
  { path: '/doctors', label: 'Doctors', icon: Stethoscope, description: 'Roster, schedules and open slots' },
  { path: '/appointments', label: 'Appointments', icon: CalendarDays, description: 'Bookings, filters and cancellations' },
  { path: '/calls', label: 'Call History', icon: History, description: 'Past voice calls and transcripts' },
  { path: '/settings', label: 'Settings', icon: Settings, description: 'Assistant, audio and appearance' },
]

export const navItemFor = (path: RoutePath) => NAV_ITEMS.find((n) => n.path === path) ?? NAV_ITEMS[0]
