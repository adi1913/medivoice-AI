import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useRouter } from '@/utils/router'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { HelpDialog } from './HelpDialog'

const COLLAPSE_KEY = 'medivoice.sidebar.collapsed'

function useMediaQuery(q: string) {
  const [match, setMatch] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [q])
  return match
}

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { path } = useRouter()
  const isTablet = useMediaQuery('(min-width: 768px) and (max-width: 1199px)')
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(() => {
    const v = localStorage.getItem(COLLAPSE_KEY)
    return v === null ? null : v === '1'
  })
  const collapsed = userCollapsed ?? isTablet // tablets default to collapsed
  const [mobileOpen, setMobileOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  const toggle = () => {
    const next = !collapsed
    setUserCollapsed(next)
    localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
  }

  return (
    <div className="flex min-h-dvh bg-background">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>

      {/* Desktop / tablet sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 72 : 256 }}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
        className="sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r border-sidebar-border bg-sidebar md:block"
      >
        <Sidebar collapsed={collapsed} onToggle={toggle} onHelp={() => setHelpOpen(true)} />
      </motion.aside>

      {/* Mobile drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation for MediVoice AI</SheetDescription>
          <Sidebar collapsed={false} variant="drawer" onNavigate={() => setMobileOpen(false)} onHelp={() => { setMobileOpen(false); setHelpOpen(true) }} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenMobileNav={() => setMobileOpen(true)} />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <HelpDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  )
}
