import type { CallStatus, MicPermission } from '@/types'

export const STATUS_META: Record<CallStatus, { label: string; hint: string; tone: 'muted' | 'info' | 'success' | 'warning' | 'destructive' }> = {
  idle: { label: 'Ready', hint: 'Start a call to talk to the receptionist', tone: 'muted' },
  initializing: { label: 'Initializing', hint: 'Preparing audio devices…', tone: 'info' },
  connecting: { label: 'Connecting', hint: 'Reaching the voice assistant…', tone: 'info' },
  listening: { label: 'Listening', hint: 'Go ahead, I’m listening', tone: 'success' },
  processing: { label: 'Processing', hint: 'Understanding your request…', tone: 'warning' },
  speaking: { label: 'Speaking', hint: 'MediVoice is responding', tone: 'info' },
  ended: { label: 'Call Ended', hint: 'Thanks for calling', tone: 'muted' },
  error: { label: 'Error', hint: 'Something went wrong with the call', tone: 'destructive' },
}

export const MIC_META: Record<MicPermission, { label: string; tone: 'success' | 'warning' | 'destructive' | 'muted' }> = {
  granted: { label: 'Microphone allowed', tone: 'success' },
  prompt: { label: 'Microphone: will ask', tone: 'warning' },
  denied: { label: 'Microphone blocked', tone: 'destructive' },
  unsupported: { label: 'No microphone', tone: 'muted' },
  unknown: { label: 'Microphone: not checked', tone: 'muted' },
}
