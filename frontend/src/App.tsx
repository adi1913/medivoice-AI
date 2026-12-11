import { lazy, Suspense } from 'react'
import { Toaster } from 'sonner'
import { MotionConfig } from 'motion/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Skeleton } from '@/components/ui/skeleton'
import { DashboardLayout } from '@/layouts/DashboardLayout'
import { VoiceCallPanel } from '@/components/voice/VoiceCallPanel'
import { AppProvider, useApp } from '@/context/AppContext'
import { VoiceProvider } from '@/context/VoiceContext'
import { RouterProvider, useRouter, type RoutePath } from '@/utils/router'
import DashboardPage from '@/pages/DashboardPage'

const AssistantPage = lazy(() => import('@/pages/AssistantPage'))
const DoctorsPage = lazy(() => import('@/pages/DoctorsPage'))
const AppointmentsPage = lazy(() => import('@/pages/AppointmentsPage'))
const CallHistoryPage = lazy(() => import('@/pages/CallHistoryPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))

const PAGES: Record<RoutePath, React.ComponentType> = {
  '/': DashboardPage,
  '/assistant': AssistantPage,
  '/doctors': DoctorsPage,
  '/appointments': AppointmentsPage,
  '/calls': CallHistoryPage,
  '/settings': SettingsPage,
}

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  )
}

function Shell() {
  const { path } = useRouter()
  const { settings } = useApp()
  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const Page = PAGES[path]
  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
      <TooltipProvider>
        <DashboardLayout>
          <Suspense fallback={<PageFallback />}>
            <Page />
          </Suspense>
        </DashboardLayout>
        <VoiceCallPanel />
        <Toaster position="top-right" richColors closeButton theme={isDark ? 'dark' : 'light'} toastOptions={{ className: 'font-sans' }} />
      </TooltipProvider>
    </MotionConfig>
  )
}

export default function App() {
  return (
    <RouterProvider>
      <AppProvider>
        <VoiceProvider>
          <Shell />
        </VoiceProvider>
      </AppProvider>
    </RouterProvider>
  )
}
