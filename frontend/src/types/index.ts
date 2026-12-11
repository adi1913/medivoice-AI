// ─── Core domain models (match the backend integration contract in INTEGRATION.md) ───

export interface AppointmentSlot {
  id: string
  doctorId: string
  date: string // YYYY-MM-DD
  time: string // HH:mm (24h)
  status: 'available' | 'booked'
}

export interface Doctor {
  id: string
  name: string
  speciality: string
  experience: number // years
  availableDays: string[] // "Mon", "Tue", ...
  slots: AppointmentSlot[]
  /** Optional presentation fields (not required from the backend). */
  qualification?: string
  room?: string
  bio?: string
}

export type AppointmentStatus = 'confirmed' | 'cancelled' | 'completed' | 'pending'

export interface Appointment {
  id: string
  phoneNumber: string
  doctorId: string
  slotId: string
  date: string
  time: string
  status: AppointmentStatus
  /** Optional metadata */
  createdAt?: string // ISO datetime
  cancelledAt?: string | null // ISO datetime (live backend)
  source?: 'voice' | 'dashboard'
  reason?: string
}

export interface TranscriptMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string // ISO datetime
  /** Interim (non-final) STT text in real mode */
  interim?: boolean
}

// ─── Calls ───

export type CallRecordStatus = 'completed' | 'missed' | 'failed' | 'in_progress'

export interface CallRecord {
  id: string
  phoneNumber: string
  startedAt: string // ISO
  durationSec: number
  status: CallRecordStatus
  transcript: TranscriptMessage[]
  mode: 'demo' | 'live'
  outcome?: string
}

// ─── Activity ───

export type ActivityType = 'booked' | 'cancelled' | 'availability_checked' | 'call_completed'

export interface ActivityEvent {
  id: string
  type: ActivityType
  title: string
  description: string
  timestamp: string // ISO
}

// ─── Voice session ───

/** Fine-grained assistant state used for the orb and status label. */
export type CallStatus =
  | 'idle' // Ready
  | 'initializing'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'ended'
  | 'error'

/** Coarse phone-style phase derived from CallStatus. */
export type CallPhase = 'idle' | 'initializing' | 'connecting' | 'connected' | 'ended'

export type MicPermission = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported'

export type VoiceMode = 'demo' | 'live'

export interface BookingNotice {
  id: string
  kind: 'booked' | 'cancelled'
  doctorName: string
  date: string
  time: string
}

// ─── Settings ───

export interface AppSettings {
  clinicName: string
  theme: 'light' | 'dark' | 'system'
  reducedMotion: boolean
  /** Prefer demo mode even when backend env vars are present. */
  forceDemo: boolean
  language: 'en-IN' | 'en-US' | 'hi-IN'
  speakResponses: boolean // demo: use browser speechSynthesis for assistant replies
  browserSpeechInput: boolean // demo: use browser SpeechRecognition for patient speech
  autoOpenCallPanel: boolean
  echoCancellation: boolean
  noiseSuppression: boolean
  outputVolume: number // 0-100
  notifyOnBooking: boolean
  notifyOnCancellation: boolean
  notifyOnMissedCall: boolean
}

export interface Notification {
  id: string
  title: string
  description: string
  timestamp: string
  read: boolean
  kind: 'booked' | 'cancelled' | 'missed' | 'info'
}
