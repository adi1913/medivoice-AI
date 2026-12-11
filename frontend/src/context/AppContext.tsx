/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { ActivityEvent, AppSettings, Appointment, CallRecord, Doctor, Notification } from '@/types'
import { createDemoApi, createHttpApi, deriveActivity, type BookAppointmentInput, type ClinicApi } from '@/services/api'
import { config, isApiConfigured, isVoiceConfigured } from '@/utils/config'
import { formatDate, formatTime, todayISO, uid } from '@/utils/utils'

// ───── Settings ─────

const SETTINGS_KEY = 'medivoice.settings.v1'
export const DEFAULT_SETTINGS: AppSettings = {
  clinicName: 'Sunrise Multispeciality Clinic',
  theme: 'system',
  reducedMotion: false,
  forceDemo: false,
  language: 'en-IN',
  speakResponses: true,
  browserSpeechInput: true,
  autoOpenCallPanel: true,
  echoCancellation: true,
  noiseSuppression: true,
  outputVolume: 80,
  notifyOnBooking: true,
  notifyOnCancellation: true,
  notifyOnMissedCall: true,
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) }
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS
}

// ───── Derived stats ─────

export interface ClinicStats {
  totalDoctors: number
  totalAppointments: number
  todaysAppointments: number
  availableSlots: number
  availableToday: number
  confirmed: number
  cancelled: number
  completed: number
  pending: number
  upcoming: number
  bookedThisWeek: number
  bookedPrevWeek: number
}

function computeStats(doctors: Doctor[], appointments: Appointment[]): ClinicStats {
  const today = todayISO()
  const now = new Date()
  const isFuture = (date: string, time: string) => {
    const [y, m, d] = date.split('-').map(Number)
    const [h, min] = time.split(':').map(Number)
    return new Date(y, m - 1, d, h, min) > now
  }
  const futureSlots = doctors.flatMap((d) => d.slots).filter((s) => s.status === 'available' && isFuture(s.date, s.time))
  const created = (a: Appointment) => (a.createdAt ? new Date(a.createdAt).getTime() : 0)
  const weekMs = 7 * 24 * 3600 * 1000
  return {
    totalDoctors: doctors.length,
    totalAppointments: appointments.length,
    todaysAppointments: appointments.filter((a) => a.date === today && a.status !== 'cancelled').length,
    availableSlots: futureSlots.length,
    availableToday: futureSlots.filter((s) => s.date === today).length,
    confirmed: appointments.filter((a) => a.status === 'confirmed').length,
    cancelled: appointments.filter((a) => a.status === 'cancelled').length,
    completed: appointments.filter((a) => a.status === 'completed').length,
    pending: appointments.filter((a) => a.status === 'pending').length,
    upcoming: appointments.filter((a) => (a.status === 'confirmed' || a.status === 'pending') && isFuture(a.date, a.time)).length,
    bookedThisWeek: appointments.filter((a) => Date.now() - created(a) < weekMs).length,
    bookedPrevWeek: appointments.filter((a) => {
      const age = Date.now() - created(a)
      return age >= weekMs && age < 2 * weekMs
    }).length,
  }
}

// ───── Context ─────

type LoadState = 'loading' | 'ready' | 'error'

interface AppContextValue {
  api: ClinicApi
  dataMode: 'demo' | 'live'
  voiceMode: 'demo' | 'live'
  backend: { apiConfigured: boolean; voiceConfigured: boolean; apiBaseUrl: string; voiceWsUrl: string }
  loadState: LoadState
  loadError: string | null
  doctors: Doctor[]
  appointments: Appointment[]
  calls: CallRecord[]
  activity: ActivityEvent[]
  stats: ClinicStats
  doctorById: (id: string) => Doctor | undefined
  refresh: () => Promise<void>
  bookAppointment: (input: BookAppointmentInput) => Promise<Appointment>
  cancelAppointment: (id: string) => Promise<Appointment>
  recordCall: (call: CallRecord) => Promise<void>
  logActivity: (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => void
  /** Appointment ids to briefly highlight in tables after a booking/cancellation. */
  highlightedIds: ReadonlySet<string>
  flashAppointment: (id: string) => void
  resetDemoData: () => Promise<void>
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  notifications: Notification[]
  pushNotification: (n: Omit<Notification, 'id' | 'timestamp' | 'read'>) => void
  markAllNotificationsRead: () => void
  clearNotifications: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(loadSettings)
  const dataMode: 'demo' | 'live' = isApiConfigured && !settings.forceDemo ? 'live' : 'demo'
  const voiceMode: 'demo' | 'live' = isVoiceConfigured && !settings.forceDemo ? 'live' : 'demo'

  const api = useMemo<ClinicApi>(() => (dataMode === 'live' ? createHttpApi(config.apiBaseUrl) : createDemoApi()), [dataMode])

  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [calls, setCalls] = useState<CallRecord[]>([])
  const [activity, setActivity] = useState<ActivityEvent[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [highlightedIds, setHighlightedIds] = useState<ReadonlySet<string>>(new Set())
  // Live mode: events that only exist for this browser session (e.g. availability lookups).
  const sessionEventsRef = useRef<ActivityEvent[]>([])
  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const refresh = useCallback(async () => {
    try {
      const [d, a, c, act] = await Promise.all([api.getDoctors(), api.getAppointments(), api.getCalls(), api.getActivity()])
      setDoctors(d)
      setAppointments(a)
      setCalls(c)
      setActivity(
        api.mode === 'demo'
          ? act
          : [...sessionEventsRef.current, ...deriveActivity(d, a, c)].sort((x, y) => y.timestamp.localeCompare(x.timestamp)).slice(0, 50),
      )
      setLoadState('ready')
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load clinic data')
      setLoadState('error')
    }
  }, [api])

  useEffect(() => {
    setLoadState('loading')
    void refresh()
  }, [refresh])

  // Persist settings + apply theme
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      /* ignore */
    }
  }, [settings])

  useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => root.classList.toggle('dark', settings.theme === 'dark' || (settings.theme === 'system' && mq.matches))
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings.theme])

  const updateSettings = useCallback((patch: Partial<AppSettings>) => setSettings((s) => ({ ...s, ...patch })), [])

  const pushNotification = useCallback((n: Omit<Notification, 'id' | 'timestamp' | 'read'>) => {
    setNotifications((prev) => [{ ...n, id: uid('ntf'), timestamp: new Date().toISOString(), read: false }, ...prev].slice(0, 30))
  }, [])

  const logActivity = useCallback(
    (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => {
      const full: ActivityEvent = { ...event, id: uid('act'), timestamp: new Date().toISOString() }
      if (api.mode === 'live') {
        // Bookings, cancellations and calls are derived from DB rows on refresh; only keep session-only events.
        if (event.type !== 'availability_checked') return
        sessionEventsRef.current = [full, ...sessionEventsRef.current].slice(0, 20)
      }
      setActivity((prev) => [full, ...prev].slice(0, 50))
      void api.recordActivity?.(full)
    },
    [api],
  )

  const flashAppointment = useCallback((id: string) => {
    setHighlightedIds((prev) => new Set(prev).add(id))
    window.setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 4500)
  }, [])

  const doctorById = useCallback((id: string) => doctors.find((d) => d.id === id), [doctors])

  const bookAppointment = useCallback(
    async (input: BookAppointmentInput) => {
      const apt = await api.bookAppointment(input)
      await refresh()
      flashAppointment(apt.id)
      const doctor = (await api.getDoctors()).find((d) => d.id === apt.doctorId)
      const when = `${formatDate(apt.date, { day: 'numeric', month: 'short' })}, ${formatTime(apt.time)}`
      logActivity({ type: 'booked', title: 'Appointment booked', description: `${doctor?.name ?? 'Doctor'} · ${when}` })
      if (settingsRef.current.notifyOnBooking) pushNotification({ kind: 'booked', title: 'New appointment', description: `${doctor?.name ?? 'Doctor'} · ${when}` })
      return apt
    },
    [api, refresh, logActivity, pushNotification, flashAppointment],
  )

  const cancelAppointment = useCallback(
    async (id: string) => {
      const apt = await api.cancelAppointment(id)
      await refresh()
      flashAppointment(apt.id)
      const doctor = doctors.find((d) => d.id === apt.doctorId)
      const when = `${formatDate(apt.date, { day: 'numeric', month: 'short' })}, ${formatTime(apt.time)}`
      logActivity({ type: 'cancelled', title: 'Appointment cancelled', description: `${doctor?.name ?? 'Doctor'} · ${when}` })
      if (settingsRef.current.notifyOnCancellation) pushNotification({ kind: 'cancelled', title: 'Appointment cancelled', description: `${doctor?.name ?? 'Doctor'} · ${when}` })
      return apt
    },
    [api, refresh, doctors, logActivity, pushNotification, flashAppointment],
  )

  const recordCall = useCallback(
    async (call: CallRecord) => {
      setCalls((prev) => [call, ...prev.filter((c) => c.id !== call.id)])
      await api.recordCall?.(call)
    },
    [api],
  )

  const resetDemoData = useCallback(async () => {
    if (!api.reset) return
    await api.reset()
    setNotifications([])
    await refresh()
    toast.success('Demo data has been reset')
  }, [api, refresh])

  const stats = useMemo(() => computeStats(doctors, appointments), [doctors, appointments])

  const value: AppContextValue = {
    api,
    dataMode,
    voiceMode,
    backend: { apiConfigured: isApiConfigured, voiceConfigured: isVoiceConfigured, apiBaseUrl: config.apiBaseUrl, voiceWsUrl: config.voiceWsUrl },
    loadState,
    loadError,
    doctors,
    appointments,
    calls,
    activity,
    stats,
    doctorById,
    refresh,
    bookAppointment,
    cancelAppointment,
    recordCall,
    logActivity,
    highlightedIds,
    flashAppointment,
    resetDemoData,
    settings,
    updateSettings,
    notifications,
    pushNotification,
    markAllNotificationsRead: () => setNotifications((prev) => prev.map((n) => ({ ...n, read: true }))),
    clearNotifications: () => setNotifications([]),
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
