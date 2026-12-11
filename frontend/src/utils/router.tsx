/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

/**
 * Minimal hash router (#/doctors). Hash routing works on any static host
 * without server rewrites, which keeps the deployable output simple.
 */
export type RoutePath = '/' | '/assistant' | '/doctors' | '/appointments' | '/calls' | '/settings'
export const ROUTES: RoutePath[] = ['/', '/assistant', '/doctors', '/appointments', '/calls', '/settings']

function readHash(): { path: RoutePath; params: URLSearchParams } {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const [p, q] = raw.split('?')
  const path = (ROUTES as string[]).includes(p) ? (p as RoutePath) : '/'
  return { path, params: new URLSearchParams(q ?? '') }
}

interface RouterValue {
  path: RoutePath
  params: URLSearchParams
  navigate: (to: RoutePath, params?: Record<string, string>) => void
}
const RouterContext = createContext<RouterValue | null>(null)

export function RouterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(readHash)
  useEffect(() => {
    const onHash = () => {
      setState(readHash())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = useCallback((to: RoutePath, params?: Record<string, string>) => {
    const q = params ? `?${new URLSearchParams(params).toString()}` : ''
    window.location.hash = `${to}${q}`
  }, [])
  return <RouterContext.Provider value={{ ...state, navigate }}>{children}</RouterContext.Provider>
}

export function useRouter() {
  const ctx = useContext(RouterContext)
  if (!ctx) throw new Error('useRouter must be used inside <RouterProvider>')
  return ctx
}
