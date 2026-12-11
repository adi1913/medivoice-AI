import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createHttpApi, deriveActivity } from '@/services/api'
import type { Appointment, CallRecord, Doctor } from '@/types'

const BASE = 'http://localhost:8000/api'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('createHttpApi (live backend contract)', () => {
  it('calls the FastAPI endpoints', async () => {
    const api = createHttpApi(BASE)
    let f = mockFetch(200, [])
    await api.getDoctors()
    expect(f).toHaveBeenCalledWith(`${BASE}/doctors`, expect.anything())
    f = mockFetch(200, [])
    await api.getAvailableSlots('doc_ananya', '2026-12-01')
    expect(f).toHaveBeenCalledWith(`${BASE}/doctors/doc_ananya/availability?date=2026-12-01`, expect.anything())
    f = mockFetch(200, [])
    await api.getCalls()
    expect(f).toHaveBeenCalledWith(`${BASE}/calls`, expect.anything())
    f = mockFetch(200, { status: 'ok', voice_ready: false, voice_errors: ['x'] })
    expect((await api.getHealth!()).voice_ready).toBe(false)
  })

  it('books with POST and cancels with DELETE', async () => {
    const api = createHttpApi(BASE)
    let f = mockFetch(201, { id: 'apt_1' })
    await api.bookAppointment({ phoneNumber: '+91 98480 21345', doctorId: 'doc_a', slotId: 's1' })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${BASE}/appointments`)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toMatchObject({ phoneNumber: '+91 98480 21345', doctorId: 'doc_a', slotId: 's1' })
    f = mockFetch(200, { id: 'apt_1', status: 'cancelled' })
    await api.cancelAppointment('apt_1')
    expect(f.mock.calls[0]).toEqual([`${BASE}/appointments/apt_1`, expect.objectContaining({ method: 'DELETE' })])
  })

  it('surfaces backend error detail and code', async () => {
    const api = createHttpApi(BASE)
    mockFetch(409, { detail: 'Sorry, that slot has just been booked.', code: 'slot_taken' })
    const err = await api.bookAppointment({ phoneNumber: '1', doctorId: 'd', slotId: 's' }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    expect(err.code).toBe('slot_taken')
    expect(err.message).toContain('just been booked')
  })

  it('reports an unreachable backend', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const err = await createHttpApi(BASE).getDoctors().catch((e) => e)
    expect(err.status).toBe(0)
    expect(err.message).toContain('Cannot reach')
  })
})

describe('deriveActivity', () => {
  const doctors = [{ id: 'd1', name: 'Dr. A' }] as Doctor[]
  const apts = [
    { id: 'a1', doctorId: 'd1', date: '2026-12-01', time: '10:30', status: 'cancelled', source: 'voice', createdAt: '2026-11-27T05:00:00Z', cancelledAt: '2026-11-27T06:00:00Z', phoneNumber: '', slotId: '' },
  ] as Appointment[]
  const calls = [{ id: 'c1', status: 'completed', startedAt: '2026-11-27T04:00:00Z', transcript: [{}, {}], outcome: 'Booked' }] as unknown as CallRecord[]

  it('builds a newest-first feed from DB rows', () => {
    const ev = deriveActivity(doctors, apts, calls)
    expect(ev.map((e) => e.type)).toEqual(['cancelled', 'booked', 'call_completed'])
    expect(ev[1].description).toContain('Dr. A')
    expect(ev[1].description).toContain('via voice')
  })
})
