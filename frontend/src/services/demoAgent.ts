/**
 * DEMO MODE ONLY — a small, deterministic, rule-based receptionist.
 *
 * This is NOT the real assistant. In live mode the conversation is handled by
 * the Python Pipecat bot (ElevenLabs STT/TTS + Gemini). This script exists so
 * the UI can be exercised end-to-end without backend credentials. It reads and
 * writes the same local data store as the dashboard, so bookings and
 * cancellations made by voice show up everywhere immediately.
 */
import type { Appointment, AppointmentSlot, Doctor } from '@/types'
import { addDays, formatDate, formatTime, todayISO, weekdayOf } from '@/utils/utils'
import type { ClinicEvent } from './voice'

export interface DemoClinicTools {
  getDoctors(): Doctor[]
  getAppointments(): Appointment[]
  book(input: { phoneNumber: string; doctorId: string; slotId: string }): Promise<Appointment>
  cancel(appointmentId: string): Promise<Appointment>
  /** Simulated caller ID for the demo call. */
  callerPhone: string
}

type Awaiting = 'doctor' | 'slot' | 'phone' | 'confirm_book' | 'confirm_cancel' | 'which_cancel' | 'anything_else' | null

const SPECIALITY_KEYWORDS: Array<[RegExp, string]> = [
  [/cardio|heart|chest|blood pressure|bp\b/, 'Cardiologist'],
  [/derma|skin|rash|acne|hair/, 'Dermatologist'],
  [/neuro|headache|migraine|seizure|nerve/, 'Neurologist'],
  [/ortho|bone|knee|joint|back pain|spine|fracture|shoulder/, 'Orthopedic'],
  [/general|physician|fever|cold|cough|check.?up|gp\b|family doctor/, 'General Physician'],
]

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const has = (t: string, re: RegExp) => re.test(t)
const YES = /\b(yes|yeah|yep|sure|ok|okay|correct|confirm|please do|go ahead|that works|works for me|sounds good|right)\b/
const NO = /\b(no|nope|nah|not really|don'?t)\b/
const BYE = /\b(bye|goodbye|that'?s all|nothing else|no thanks|no thank you|hang up)\b/

const digitsOnly = (p: string) => p.replace(/\D/g, '').slice(-10)
const last4 = (p: string) => p.replace(/\D/g, '').slice(-4)
const longDate = (iso: string) => formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long' })

export class DemoReceptionist {
  wantsToHangUp = false
  private awaiting: Awaiting = null
  private intent: 'book' | 'cancel' | null = null
  private doctor: Doctor | null = null
  private date: string | null = null
  private offered: AppointmentSlot[] = []
  private chosen: AppointmentSlot | null = null
  private phone: string | null = null
  private cancelCandidates: Appointment[] = []
  private cancelTarget: Appointment | null = null
  private tools: DemoClinicTools
  private emit: (e: ClinicEvent) => void

  constructor(tools: DemoClinicTools, emit: (e: ClinicEvent) => void) {
    this.tools = tools
    this.emit = emit
  }

  greeting() {
    return 'Hello, this is MediVoice, the virtual receptionist. I can check doctor availability, book an appointment, or cancel one. How can I help you today?'
  }

  async handle(input: string): Promise<string> {
    const t = input.toLowerCase()

    if (has(t, BYE) && this.awaiting !== 'confirm_book' && this.awaiting !== 'confirm_cancel') return this.goodbye()
    if (this.awaiting === 'anything_else' && has(t, NO) && !this.detectIntent(t)) return this.goodbye()

    // Slot filling from free text
    const mentioned = this.findDoctor(t)
    if (mentioned && mentioned.id !== this.doctor?.id) {
      this.doctor = mentioned
      this.offered = []
      this.chosen = null
    }
    const date = this.parseDate(t)
    if (date) {
      this.date = date
      this.offered = []
      this.chosen = null
    }
    const phone = this.parsePhone(input)
    if (phone) this.phone = phone

    // Pending confirmations take priority
    if (this.awaiting === 'confirm_book') {
      if (has(t, YES)) return this.completeBooking()
      if (has(t, NO)) {
        this.chosen = null
        this.awaiting = 'slot'
        return 'No problem. Which other time would suit you?'
      }
    }
    if (this.awaiting === 'confirm_cancel' && this.cancelTarget) {
      if (has(t, YES)) return this.completeCancellation()
      if (has(t, NO)) {
        this.reset()
        this.awaiting = 'anything_else'
        return "Okay, I've kept your appointment as it is. Is there anything else I can help with?"
      }
    }
    if (this.awaiting === 'phone' && !this.phone && /(this|same|my|calling) number|^\s*(yes|yeah|sure|ok)/.test(t)) {
      this.phone = this.tools.callerPhone
    }
    if (this.awaiting === 'which_cancel' && this.cancelCandidates.length) {
      const pick = mentioned ? this.cancelCandidates.find((a) => a.doctorId === mentioned.id) : this.ordinalPick(t, this.cancelCandidates)
      if (pick) return this.askCancelConfirm(pick)
    }

    const detected = this.detectIntent(t)
    if (detected === 'cancel') this.intent = 'cancel'
    else if (detected === 'book') this.intent = 'book'
    else if (detected === 'availability') return this.answerAvailability()
    else if (!this.intent && (mentioned || this.awaiting === 'doctor')) this.intent = 'book'

    if (this.intent === 'book') return this.bookingFlow(t)
    if (this.intent === 'cancel') return this.cancelFlow()

    return 'I can help you check a doctor’s availability, book an appointment, or cancel an existing one. What would you like to do?'
  }

  // ───── Intents ─────

  private detectIntent(t: string): 'book' | 'cancel' | 'availability' | null {
    if (/\b(cancel|cancellation|call off|won'?t be able)\b/.test(t)) return 'cancel'
    if (/\b(book|booking|appointment|schedule|reserve|consult|see (a|the|dr)|visit)\b/.test(t)) return 'book'
    if (/\b(available|availability|slots?|free|timings?|open|when (is|does|can))\b/.test(t)) return 'availability'
    return null
  }

  private answerAvailability(): string {
    if (!this.doctor) {
      const doctors = this.tools.getDoctors()
      this.emit({ type: 'availability_checked' })
      this.awaiting = 'doctor'
      this.intent = 'book'
      const list = doctors.map((d) => `${d.name}, ${d.speciality.toLowerCase()}, ${this.daysPhrase(d.availableDays)}`).join('; ')
      return `Here's who is consulting: ${list}. Which doctor would you like to see?`
    }
    this.intent = 'book'
    return this.offerSlots()
  }

  private bookingFlow(t: string): string {
    if (!this.doctor) {
      this.awaiting = 'doctor'
      return 'Sure. Which doctor or speciality would you like? We have cardiology, dermatology, neurology, orthopaedics and general medicine.'
    }
    if (!this.chosen) {
      const pick = this.matchTime(t) ?? (this.awaiting === 'slot' && this.offered.length ? this.ordinalPick(t, this.offered) ?? (has(t, YES) ? this.offered[0] : null) : null)
      if (pick) this.chosen = pick
      else return this.offerSlots()
    }
    if (!this.phone) {
      this.awaiting = 'phone'
      return `Great, ${formatTime(this.chosen.time)} it is. Which mobile number should I book this under? You can say “use this number” for the one you're calling from, ending in ${last4(this.tools.callerPhone)}.`
    }
    this.awaiting = 'confirm_book'
    return `To confirm: ${this.doctor.name}, ${this.doctor.speciality.toLowerCase()}, on ${longDate(this.chosen.date)} at ${formatTime(this.chosen.time)}, for the number ending in ${last4(this.phone)}. Shall I book it?`
  }

  private offerSlots(): string {
    const doctor = this.freshDoctor()
    if (!doctor) return 'Sorry, I could not find that doctor.'
    const now = new Date()
    const upcoming = doctor.slots.filter((s) => {
      if (s.status !== 'available') return false
      const [y, m, d] = s.date.split('-').map(Number)
      const [h, min] = s.time.split(':').map(Number)
      return new Date(y, m - 1, d, h, min) > now
    })
    let day = this.date
    let prefix = ''
    if (day && !upcoming.some((s) => s.date === day)) {
      const works = doctor.availableDays.includes(weekdayOf(day))
      prefix = works ? `${doctor.name} is fully booked on ${longDate(day)}. ` : `${doctor.name} doesn't consult on ${formatDate(day, { weekday: 'long' })}s. `
      day = null
    }
    if (!day) day = upcoming[0]?.date ?? null
    if (!day) {
      this.reset()
      return `${prefix}I'm sorry, ${doctor.name} has no open slots in the next two weeks. Would you like to see another doctor?`
    }
    this.date = day
    this.offered = upcoming.filter((s) => s.date === day).slice(0, 4)
    this.awaiting = 'slot'
    this.emit({ type: 'availability_checked', doctorName: doctor.name, speciality: doctor.speciality, date: day })
    const times = this.offered.map((s) => formatTime(s.time))
    const list = times.length > 1 ? `${times.slice(0, -1).join(', ')} or ${times[times.length - 1]}` : times[0]
    return `${prefix}${doctor.name} has openings on ${longDate(day)} at ${list}. Which time works for you?`
  }

  private async completeBooking(): Promise<string> {
    const doctor = this.doctor
    const slot = this.chosen
    const phone = this.phone
    if (!doctor || !slot || !phone) return this.bookingFlow('')
    try {
      const apt = await this.tools.book({ phoneNumber: phone, doctorId: doctor.id, slotId: slot.id })
      this.emit({ type: 'appointment_booked', appointmentId: apt.id, doctorName: doctor.name, date: apt.date, time: apt.time })
      this.reset()
      this.awaiting = 'anything_else'
      return `Done — your appointment with ${doctor.name} is confirmed for ${longDate(apt.date)} at ${formatTime(apt.time)}. Please arrive ten minutes early. Is there anything else I can help with?`
    } catch (e) {
      this.chosen = null
      this.offered = []
      this.awaiting = 'slot'
      return `${e instanceof Error ? e.message : 'That slot is no longer available.'} ${this.offerSlots()}`
    }
  }

  private cancelFlow(): string {
    if (!this.phone) {
      this.awaiting = 'phone'
      return `I can help with that. Which mobile number is the appointment booked under? You can say “use this number” for the one ending in ${last4(this.tools.callerPhone)}.`
    }
    const now = todayISO()
    let matches = this.tools
      .getAppointments()
      .filter((a) => digitsOnly(a.phoneNumber) === digitsOnly(this.phone!) && (a.status === 'confirmed' || a.status === 'pending') && a.date >= now)
    if (this.doctor) matches = matches.filter((a) => a.doctorId === this.doctor!.id)
    if (matches.length === 0) {
      const num = last4(this.phone)
      this.reset()
      this.awaiting = 'anything_else'
      return `I couldn't find any upcoming appointments for the number ending in ${num}. Is there anything else I can help with?`
    }
    if (matches.length === 1) return this.askCancelConfirm(matches[0])
    this.cancelCandidates = matches.slice(0, 3)
    this.awaiting = 'which_cancel'
    const list = this.cancelCandidates.map((a) => `${this.doctorName(a.doctorId)} on ${longDate(a.date)} at ${formatTime(a.time)}`).join('; ')
    return `I found ${matches.length} upcoming appointments: ${list}. Which one should I cancel?`
  }

  private askCancelConfirm(apt: Appointment): string {
    this.cancelTarget = apt
    this.awaiting = 'confirm_cancel'
    return `You have an appointment with ${this.doctorName(apt.doctorId)} on ${longDate(apt.date)} at ${formatTime(apt.time)}. Shall I cancel it?`
  }

  private async completeCancellation(): Promise<string> {
    const apt = this.cancelTarget!
    try {
      await this.tools.cancel(apt.id)
      this.emit({ type: 'appointment_cancelled', appointmentId: apt.id, doctorName: this.doctorName(apt.doctorId), date: apt.date, time: apt.time })
      this.reset()
      this.awaiting = 'anything_else'
      return 'Your appointment has been cancelled and the slot released. Is there anything else I can help with?'
    } catch (e) {
      this.reset()
      return e instanceof Error ? `I couldn't cancel that: ${e.message}.` : "I couldn't cancel that appointment."
    }
  }

  private goodbye() {
    this.wantsToHangUp = true
    return 'Thank you for calling. Take care, and have a good day!'
  }

  private reset() {
    this.intent = null
    this.doctor = null
    this.date = null
    this.offered = []
    this.chosen = null
    this.cancelCandidates = []
    this.cancelTarget = null
    this.awaiting = null
  }

  // ───── Parsing helpers ─────

  private freshDoctor(): Doctor | null {
    if (!this.doctor) return null
    const d = this.tools.getDoctors().find((x) => x.id === this.doctor!.id) ?? null
    this.doctor = d
    return d
  }

  private doctorName(id: string) {
    return this.tools.getDoctors().find((d) => d.id === id)?.name ?? 'the doctor'
  }

  private findDoctor(t: string): Doctor | null {
    const doctors = this.tools.getDoctors()
    for (const d of doctors) {
      const parts = d.name.replace(/^Dr\.?\s+/, '').toLowerCase().split(' ')
      if (parts.some((p) => p.length > 2 && new RegExp(`\\b${p}\\b`).test(t))) return d
    }
    for (const [re, speciality] of SPECIALITY_KEYWORDS) {
      if (re.test(t)) return doctors.find((d) => d.speciality === speciality) ?? null
    }
    return null
  }

  private parseDate(t: string): string | null {
    const today = todayISO()
    if (/day after tomorrow/.test(t)) return addDays(today, 2)
    if (/\btomorrow\b/.test(t)) return addDays(today, 1)
    if (/\btoday\b/.test(t)) return today
    const idx = WEEKDAYS.findIndex((w) => t.includes(w))
    if (idx >= 0) {
      const cur = new Date().getDay()
      return addDays(today, (idx - cur + 7) % 7)
    }
    return null
  }

  private parsePhone(input: string): string | null {
    const digits = input.replace(/\D/g, '')
    if (digits.length < 10 || digits.length > 12) return null
    const ten = digits.slice(-10)
    return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`
  }

  private matchTime(t: string): AppointmentSlot | null {
    const pool = this.offered.length ? this.offered : []
    if (!pool.length) return null
    const re = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/g
    let m: RegExpExecArray | null
    while ((m = re.exec(t))) {
      let h = Number(m[1])
      const min = m[2] ? Number(m[2]) : 0
      if (h > 23 || min > 59) continue
      const mer = m[3]?.replace(/\./g, '')
      if (mer === 'pm' && h < 12) h += 12
      if (mer === 'am' && h === 12) h = 0
      if (!mer && h >= 1 && h <= 7) h += 12 // "at 3" in a clinic means 3 PM
      const hhmm = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
      const hit = pool.find((s) => s.time === hhmm)
      if (hit) return hit
    }
    return null
  }

  private ordinalPick<T>(t: string, list: T[]): T | null {
    if (/\b(first|earliest|1st)\b/.test(t)) return list[0] ?? null
    if (/\b(second|2nd)\b/.test(t)) return list[1] ?? null
    if (/\b(third|3rd)\b/.test(t)) return list[2] ?? null
    if (/\b(last|latest)\b/.test(t)) return list[list.length - 1] ?? null
    return null
  }

  private daysPhrase(days: string[]) {
    return days.length >= 6 ? 'Monday to Saturday' : days.join(', ')
  }
}
