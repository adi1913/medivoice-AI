import type { ActivityEvent, Appointment, AppointmentStatus, CallRecord, Doctor, TranscriptMessage } from '@/types'
import { formatDate, formatTime, todayISO } from '@/utils/utils'

/** Deterministic PRNG so the demo seed is stable across reloads on the same day. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PHONES = [
  '+91 98480 21345', '+91 99632 77810', '+91 90004 51276', '+91 81234 66091', '+91 97010 38842',
  '+91 70135 90217', '+91 88866 14530', '+91 94401 72268', '+91 63012 48875', '+91 99490 31106',
  '+91 91212 50493', '+91 80083 27714', '+91 95503 69128', '+91 73374 85502', '+91 86860 19437',
]

const REASONS = ['Follow-up consultation', 'Chest discomfort', 'Skin rash', 'Recurring migraine', 'Knee pain', 'Fever and cough', 'Routine check-up', 'Back pain', 'Medication review', 'Lab report review']

export interface DemoSeed {
  doctors: Doctor[]
  appointments: Appointment[]
  calls: CallRecord[]
  activity: ActivityEvent[]
}

function isoAt(date: string, time: string, minutesOffset = 0): string {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min + minutesOffset).toISOString()
}

/** Booking timestamps must be in the past; future ones are pulled back into the last ~2 days. */
function clampToPast(iso: string, rand: () => number): string {
  const t = new Date(iso).getTime()
  const now = Date.now()
  return t < now ? iso : new Date(now - (10 + rand() * 60 * 24 * 13) * 60 * 1000).toISOString()
}

/**
 * Books a realistic share of the generated slots, marking them as booked on the
 * doctors and returning the appointments. Status depends on whether the slot is
 * in the past (completed / cancelled) or future (confirmed / pending / cancelled).
 */
export function buildDemoSeed(doctors: Doctor[], baseDate = todayISO()): DemoSeed {
  const rand = mulberry32(Number(baseDate.replace(/-/g, '')))
  const now = new Date()
  const appointments: Appointment[] = []
  const nextDoctors: Doctor[] = doctors.map((d) => ({ ...d, slots: d.slots.map((s) => ({ ...s })) }))

  let phoneIdx = 0
  for (const doctor of nextDoctors) {
    for (const slot of doctor.slots) {
      const isToday = slot.date === baseDate
      const chance = isToday ? 0.5 : 0.28
      if (rand() > chance) continue

      const slotTime = new Date(isoAt(slot.date, slot.time))
      const past = slotTime < now
      let status: AppointmentStatus
      const r = rand()
      if (past) status = r < 0.85 ? 'completed' : 'cancelled'
      else status = r < 0.72 ? 'confirmed' : r < 0.9 ? 'pending' : 'cancelled'

      // Cancelled appointments release their slot.
      if (status !== 'cancelled') slot.status = 'booked'

      appointments.push({
        id: `apt_${slot.id}`,
        phoneNumber: PHONES[phoneIdx++ % PHONES.length],
        doctorId: doctor.id,
        slotId: slot.id,
        date: slot.date,
        time: slot.time,
        status,
        createdAt: clampToPast(isoAt(slot.date, '08:00', -60 * 24 * (1 + Math.floor(rand() * 4))), rand),
        source: rand() < 0.75 ? 'voice' : 'dashboard',
        reason: REASONS[Math.floor(rand() * REASONS.length)],
      })
    }
  }

  appointments.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

  const calls = buildCallHistory(nextDoctors, appointments, rand)
  const activity = buildActivity(nextDoctors, appointments)
  return { doctors: nextDoctors, appointments, calls, activity }
}

function msg(role: TranscriptMessage['role'], text: string, at: Date, secOffset: number): TranscriptMessage {
  return { id: `m_${at.getTime()}_${secOffset}`, role, text, timestamp: new Date(at.getTime() + secOffset * 1000).toISOString() }
}

function buildCallHistory(doctors: Doctor[], appointments: Appointment[], rand: () => number): CallRecord[] {
  const voiceBooked = appointments.filter((a) => a.source === 'voice').slice(-12)
  const calls: CallRecord[] = voiceBooked.map((apt, i) => {
    const doctor = doctors.find((d) => d.id === apt.doctorId)!
    const startedAt = new Date(apt.createdAt ?? Date.now())
    const cancelledFlow = apt.status === 'cancelled'
    const transcript: TranscriptMessage[] = cancelledFlow
      ? [
          msg('assistant', `Hello, this is MediVoice, the virtual receptionist. How can I help you today?`, startedAt, 0),
          msg('user', `Hi, I need to cancel my appointment with ${doctor.name}.`, startedAt, 5),
          msg('assistant', `Sure. I can see an appointment on ${formatDate(apt.date, { weekday: 'long', day: 'numeric', month: 'long' })} at ${formatTime(apt.time)}. Shall I cancel it?`, startedAt, 11),
          msg('user', 'Yes, please cancel it.', startedAt, 17),
          msg('assistant', 'Done. Your appointment has been cancelled and the slot released. Is there anything else I can help with?', startedAt, 21),
          msg('user', "No, that's all. Thanks.", startedAt, 26),
        ]
      : [
          msg('assistant', `Hello, this is MediVoice, the virtual receptionist. How can I help you today?`, startedAt, 0),
          msg('user', `I'd like to see a ${doctor.speciality.toLowerCase()}. Is ${doctor.name} available?`, startedAt, 6),
          msg('assistant', `${doctor.name} is available on ${formatDate(apt.date, { weekday: 'long', day: 'numeric', month: 'long' })}. Open slots include ${formatTime(apt.time)}. Would that work?`, startedAt, 13),
          msg('user', `Yes, ${formatTime(apt.time)} works for me.`, startedAt, 21),
          msg('assistant', `Great. Can I confirm the phone number you're calling from, ending in ${apt.phoneNumber.slice(-4)}?`, startedAt, 26),
          msg('user', "Yes, that's right.", startedAt, 31),
          msg('assistant', `Your appointment with ${doctor.name} is confirmed for ${formatTime(apt.time)}. You'll receive an SMS shortly.`, startedAt, 36),
        ]
    return {
      id: `call_${apt.id}`,
      phoneNumber: apt.phoneNumber,
      startedAt: startedAt.toISOString(),
      durationSec: 40 + Math.floor(rand() * 140) + i,
      status: 'completed',
      transcript,
      mode: 'demo',
      outcome: cancelledFlow ? 'Appointment cancelled' : 'Appointment booked',
    }
  })

  // A few missed / failed calls for realism.
  const base = Date.now()
  calls.push(
    { id: 'call_missed_1', phoneNumber: '+91 90301 22874', startedAt: new Date(base - 1000 * 60 * 95).toISOString(), durationSec: 0, status: 'missed', transcript: [], mode: 'demo', outcome: 'No answer — caller hung up' },
    { id: 'call_failed_1', phoneNumber: '+91 77029 41150', startedAt: new Date(base - 1000 * 60 * 60 * 26).toISOString(), durationSec: 8, status: 'failed', transcript: [msg('assistant', 'Hello, this is MediVoice—', new Date(base - 1000 * 60 * 60 * 26), 0)], mode: 'demo', outcome: 'Audio stream dropped' },
    {
      id: 'call_check_1',
      phoneNumber: '+91 99854 60312',
      startedAt: new Date(base - 1000 * 60 * 40).toISOString(),
      durationSec: 52,
      status: 'completed',
      mode: 'demo',
      outcome: 'Availability checked',
      transcript: [
        msg('assistant', 'Hello, this is MediVoice, the virtual receptionist. How can I help you today?', new Date(base - 1000 * 60 * 40), 0),
        msg('user', 'Is the neurologist available this week?', new Date(base - 1000 * 60 * 40), 5),
        msg('assistant', 'Dr. Priya Reddy sees patients Tuesday to Thursday. Would you like me to read out the open slots?', new Date(base - 1000 * 60 * 40), 10),
        msg('user', "Not right now, I'll call back. Thanks.", new Date(base - 1000 * 60 * 40), 16),
      ],
    },
  )
  return calls.sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}

function buildActivity(doctors: Doctor[], appointments: Appointment[]): ActivityEvent[] {
  const byId = new Map(doctors.map((d) => [d.id, d]))
  const recent = [...appointments].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).slice(0, 6)
  const events: ActivityEvent[] = recent.map((a) => {
    const d = byId.get(a.doctorId)!
    const cancelled = a.status === 'cancelled'
    return {
      id: `act_${a.id}`,
      type: cancelled ? 'cancelled' : 'booked',
      title: cancelled ? 'Appointment cancelled' : 'Appointment booked',
      description: `${d.name} · ${formatDate(a.date, { day: 'numeric', month: 'short' })}, ${formatTime(a.time)}`,
      timestamp: a.createdAt ?? new Date().toISOString(),
    }
  })
  events.push({
    id: 'act_check_1',
    type: 'availability_checked',
    title: 'Doctor availability checked',
    description: 'Neurology · Dr. Priya Reddy · this week',
    timestamp: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
  })
  return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp))
}
