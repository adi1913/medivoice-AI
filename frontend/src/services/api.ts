/**
 * Centralised clinic data API.
 *
 * Two interchangeable implementations of `ClinicApi`:
 *  - `createDemoApi()`  → local, persisted to localStorage, clearly labelled "Demo".
 *  - `createHttpApi()`  → talks to the Python backend at VITE_API_BASE_URL.
 *
 * The HTTP endpoints below are implemented by the FastAPI backend in /backend
 * (see INTEGRATION.md). Errors surface as a readable `ApiError`.
 */
import type { ActivityEvent, Appointment, AppointmentSlot, CallRecord, Doctor } from '@/types'
import { buildMockDoctors } from '@/data/mockDoctors'
import { buildDemoSeed, type DemoSeed } from '@/data/mockAppointments'
import { todayISO, uid } from '@/utils/utils'

export interface BookAppointmentInput {
  phoneNumber: string
  doctorId: string
  slotId: string
  reason?: string
  source?: Appointment['source']
}

export interface BackendHealth {
  status: string
  database: 'ok' | 'error'
  voice_ready: boolean
  voice_errors: string[]
  clinic: string
  timezone: string
  server_time: string
}

export interface ClinicApi {
  readonly mode: 'demo' | 'live'
  getHealth?(): Promise<BackendHealth>
  getDoctors(): Promise<Doctor[]>
  getAvailableSlots(doctorId: string, date?: string): Promise<AppointmentSlot[]>
  getAppointments(): Promise<Appointment[]>
  bookAppointment(input: BookAppointmentInput): Promise<Appointment>
  cancelAppointment(appointmentId: string): Promise<Appointment>
  getCalls(): Promise<CallRecord[]>
  getActivity(): Promise<ActivityEvent[]>
  /** Demo only: persist a finished demo call. Live calls are recorded by the backend. */
  recordCall?(call: CallRecord): Promise<void>
  recordActivity?(event: ActivityEvent): Promise<void>
  reset?(): Promise<void>
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/**
 * Live mode has no separate activity table: the feed is derived from the
 * appointment and call rows stored in SQLite, so it survives reloads.
 */
export function deriveActivity(doctors: Doctor[], appointments: Appointment[], calls: CallRecord[]): ActivityEvent[] {
  const name = (id: string) => doctors.find((d) => d.id === id)?.name ?? 'Doctor'
  const when = (a: Appointment) => {
    const [h, m] = a.time.split(':').map(Number)
    const t = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
    const d = new Date(`${a.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    return `${d}, ${t}`
  }
  const events: ActivityEvent[] = []
  for (const a of appointments) {
    const via = a.source === 'voice' ? ' · via voice' : ''
    if (a.createdAt) events.push({ id: `act_b_${a.id}`, type: 'booked', title: 'Appointment booked', description: `${name(a.doctorId)} · ${when(a)}${via}`, timestamp: a.createdAt })
    if (a.cancelledAt) events.push({ id: `act_c_${a.id}`, type: 'cancelled', title: 'Appointment cancelled', description: `${name(a.doctorId)} · ${when(a)}`, timestamp: a.cancelledAt })
  }
  for (const c of calls) {
    if (c.status === 'completed') events.push({ id: `act_v_${c.id}`, type: 'call_completed', title: 'Voice call completed', description: `${c.outcome ?? 'Enquiry'} · ${c.transcript.length} messages`, timestamp: c.startedAt })
  }
  return events.sort((x, y) => y.timestamp.localeCompare(x.timestamp)).slice(0, 50)
}

// ───────────────────────────── HTTP (real backend) ─────────────────────────────

export function createHttpApi(baseUrl: string): ClinicApi {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init?.headers },
      })
    } catch {
      throw new ApiError(`Cannot reach the MediVoice backend at ${baseUrl}.`, 0)
    }
    if (!res.ok) {
      let detail = res.statusText
      let code: string | undefined
      try {
        const body = (await res.json()) as { detail?: string; message?: string; code?: string }
        detail = body.detail ?? body.message ?? detail
        code = body.code
      } catch {
        /* non-JSON error body */
      }
      // The backend returns caller-friendly messages ("Sorry, that slot has just been booked…").
      throw new ApiError(detail, res.status, code)
    }
    return (await res.json()) as T
  }

  return {
    mode: 'live',
    getHealth: () => request<BackendHealth>('/health'),
    getDoctors: () => request<Doctor[]>('/doctors'),
    getAvailableSlots: (doctorId, date) =>
      request<AppointmentSlot[]>(`/doctors/${encodeURIComponent(doctorId)}/availability${date ? `?date=${date}` : ''}`),
    getAppointments: () => request<Appointment[]>('/appointments'),
    bookAppointment: (input) => request<Appointment>('/appointments', { method: 'POST', body: JSON.stringify(input) }),
    cancelAppointment: (id) => request<Appointment>(`/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    getCalls: () => request<CallRecord[]>('/calls'),
    // Activity is derived from DB rows in AppContext (see deriveActivity).
    getActivity: async () => [],
  }
}

// ───────────────────────────── Demo (local) ─────────────────────────────

const STORAGE_KEY = 'medivoice.demo.v1'

interface PersistedDemo extends DemoSeed {
  seededOn: string
}

function freshSeed(): PersistedDemo {
  const today = todayISO()
  return { ...buildDemoSeed(buildMockDoctors(today), today), seededOn: today }
}

function load(): PersistedDemo {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedDemo
      // Demo schedule is generated relative to "today" — refresh it daily.
      if (parsed.seededOn === todayISO() && Array.isArray(parsed.doctors)) return parsed
    }
  } catch {
    /* corrupted or unavailable storage → reseed */
  }
  return freshSeed()
}

const clone = <T,>(v: T): T => structuredClone(v)
/** Small latency so loading states are visible and the UI never assumes synchronous data. */
const delay = (ms = 220) => new Promise((r) => setTimeout(r, ms))

export function createDemoApi(): ClinicApi {
  let db = load()
  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
    } catch {
      /* storage full / private mode — keep in memory */
    }
  }
  save()

  return {
    mode: 'demo',
    async getDoctors() {
      await delay()
      return clone(db.doctors)
    },
    async getAvailableSlots(doctorId, date) {
      await delay(120)
      const doc = db.doctors.find((d) => d.id === doctorId)
      if (!doc) throw new ApiError('Doctor not found', 404)
      return clone(doc.slots.filter((s) => s.status === 'available' && (!date || s.date === date)))
    },
    async getAppointments() {
      await delay()
      return clone(db.appointments)
    },
    async bookAppointment({ phoneNumber, doctorId, slotId, reason, source = 'dashboard' }) {
      await delay(350)
      const doc = db.doctors.find((d) => d.id === doctorId)
      const slot = doc?.slots.find((s) => s.id === slotId)
      if (!doc || !slot) throw new ApiError('Slot not found', 404)
      if (slot.status === 'booked') throw new ApiError('That slot has just been booked. Please pick another time.', 409)
      slot.status = 'booked'
      const apt: Appointment = {
        id: uid('apt'),
        phoneNumber,
        doctorId,
        slotId,
        date: slot.date,
        time: slot.time,
        status: 'confirmed',
        createdAt: new Date().toISOString(),
        source,
        reason,
      }
      db.appointments.push(apt)
      db.appointments.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
      save()
      return clone(apt)
    },
    async cancelAppointment(id) {
      await delay(300)
      const apt = db.appointments.find((a) => a.id === id)
      if (!apt) throw new ApiError('Appointment not found', 404)
      if (apt.status === 'cancelled') throw new ApiError('Appointment is already cancelled', 409)
      if (apt.status === 'completed') throw new ApiError('Completed appointments cannot be cancelled', 409)
      apt.status = 'cancelled'
      const slot = db.doctors.find((d) => d.id === apt.doctorId)?.slots.find((s) => s.id === apt.slotId)
      if (slot) slot.status = 'available'
      save()
      return clone(apt)
    },
    async getCalls() {
      await delay()
      return clone(db.calls)
    },
    async getActivity() {
      return clone(db.activity)
    },
    async recordCall(call) {
      db.calls = [call, ...db.calls.filter((c) => c.id !== call.id)]
      save()
    },
    async recordActivity(event) {
      db.activity = [event, ...db.activity].slice(0, 50)
      save()
    },
    async reset() {
      db = freshSeed()
      save()
    },
  }
}
