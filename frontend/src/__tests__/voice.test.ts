import { describe, expect, it } from 'vitest'
import { parseClinicEvent } from '@/services/voice'
import { phaseOf } from '@/hooks/useVoiceCall'

describe('parseClinicEvent (RTVI server messages from the backend tools)', () => {
  it('parses a booking event', () => {
    expect(
      parseClinicEvent({ type: 'appointment_booked', data: { appointment_id: 'apt_1', doctor_name: 'Dr. A', date: '2026-12-01', time: '10:30' } }),
    ).toEqual({ type: 'appointment_booked', appointmentId: 'apt_1', doctorName: 'Dr. A', date: '2026-12-01', time: '10:30' })
  })
  it('parses cancellation and availability events', () => {
    expect(parseClinicEvent({ type: 'appointment_cancelled', data: { appointment_id: 'x', doctor_name: 'Dr. B', date: 'd', time: 't' } })?.type).toBe('appointment_cancelled')
    expect(parseClinicEvent({ type: 'availability_checked', data: { doctor_name: 'Dr. C', speciality: 'Cardiologist' } })).toMatchObject({ doctorName: 'Dr. C', speciality: 'Cardiologist' })
  })
  it('ignores unknown or malformed messages', () => {
    expect(parseClinicEvent({ type: 'session_ready', data: {} })).toBeNull()
    expect(parseClinicEvent(null)).toBeNull()
    expect(parseClinicEvent('x')).toBeNull()
  })
})

describe('phaseOf (UI never shows connected before the pipeline is ready)', () => {
  it('maps statuses to phases', () => {
    expect(phaseOf('initializing')).toBe('initializing')
    expect(phaseOf('connecting')).toBe('connecting')
    for (const s of ['listening', 'processing', 'speaking'] as const) expect(phaseOf(s)).toBe('connected')
    expect(phaseOf('error')).toBe('ended')
    expect(phaseOf('idle')).toBe('idle')
  })
})
