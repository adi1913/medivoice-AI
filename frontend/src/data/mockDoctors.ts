import type { AppointmentSlot, Doctor } from '@/types'
import { addDays, todayISO, weekdayOf } from '@/utils/utils'

/**
 * Demo-mode doctor roster. Slots are generated relative to "today" so the demo
 * always shows a live-looking schedule. Used ONLY by the demo data source.
 */
interface DoctorSeed extends Omit<Doctor, 'slots'> {
  times: string[]
}

const DOCTOR_SEEDS: DoctorSeed[] = [
  {
    id: 'doc_ananya',
    name: 'Dr. Ananya Sharma',
    speciality: 'Cardiologist',
    experience: 14,
    availableDays: ['Mon', 'Tue', 'Thu', 'Fri'],
    qualification: 'MBBS, MD, DM (Cardiology) — AIIMS Delhi',
    room: 'Block A · Room 204',
    bio: 'Interventional cardiologist focused on preventive cardiac care, hypertension management and post-angioplasty follow-up.',
    times: ['09:00', '09:30', '10:00', '10:30', '11:00', '14:00', '14:30', '15:00'],
  },
  {
    id: 'doc_rahul',
    name: 'Dr. Rahul Verma',
    speciality: 'Dermatologist',
    experience: 9,
    availableDays: ['Mon', 'Wed', 'Fri', 'Sat'],
    qualification: 'MBBS, MD (Dermatology) — KMC Manipal',
    room: 'Block B · Room 112',
    bio: 'Clinical and cosmetic dermatology with a special interest in acne, eczema and pigmentation disorders.',
    times: ['10:00', '10:30', '11:00', '11:30', '16:00', '16:30', '17:00'],
  },
  {
    id: 'doc_priya',
    name: 'Dr. Priya Reddy',
    speciality: 'Neurologist',
    experience: 12,
    availableDays: ['Tue', 'Wed', 'Thu'],
    qualification: 'MBBS, MD, DM (Neurology) — NIMHANS',
    room: 'Block A · Room 310',
    bio: 'Neurologist treating migraine, epilepsy and movement disorders, with a focus on long-term outpatient care.',
    times: ['09:30', '10:30', '11:30', '13:30', '14:30', '15:30'],
  },
  {
    id: 'doc_arjun',
    name: 'Dr. Arjun Mehta',
    speciality: 'Orthopedic',
    experience: 16,
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Sat'],
    qualification: 'MBBS, MS (Orthopaedics) — CMC Vellore',
    room: 'Block C · Room 021',
    bio: 'Orthopaedic surgeon specialising in sports injuries, joint replacement and spine rehabilitation.',
    times: ['08:30', '09:00', '09:30', '10:00', '12:00', '15:00', '15:30', '16:00'],
  },
  {
    id: 'doc_sneha',
    name: 'Dr. Sneha Rao',
    speciality: 'General Physician',
    experience: 7,
    availableDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    qualification: 'MBBS, MD (Internal Medicine) — Osmania Medical College',
    room: 'Block B · Room 001',
    bio: 'Primary care physician for fevers, infections, diabetes and routine health check-ups.',
    times: ['09:00', '09:20', '09:40', '10:00', '10:20', '11:00', '17:00', '17:30', '18:00'],
  },
]

/** Days of schedule generated around today: 3 days back, 14 days ahead. */
export const SCHEDULE_PAST_DAYS = 3
export const SCHEDULE_FUTURE_DAYS = 14

export function buildMockDoctors(baseDate = todayISO()): Doctor[] {
  return DOCTOR_SEEDS.map(({ times, ...seed }) => {
    const slots: AppointmentSlot[] = []
    for (let offset = -SCHEDULE_PAST_DAYS; offset <= SCHEDULE_FUTURE_DAYS; offset++) {
      const date = addDays(baseDate, offset)
      if (!seed.availableDays.includes(weekdayOf(date))) continue
      for (const time of times) {
        slots.push({
          id: `${seed.id}_${date}_${time.replace(':', '')}`,
          doctorId: seed.id,
          date,
          time,
          status: 'available',
        })
      }
    }
    return { ...seed, slots }
  })
}

export const SPECIALITIES = DOCTOR_SEEDS.map((d) => d.speciality)
