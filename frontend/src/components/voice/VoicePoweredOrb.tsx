import { VoicePoweredOrb as Orb } from '@/components/ui/voice-powered-orb'
import { useVoiceCall } from '@/context/VoiceContext'
import { useApp } from '@/context/AppContext'
import { STATUS_META } from './callStatus'

/** Orb bound to the shared voice session. Audio levels come from the session, never from the orb. */
export function VoicePoweredOrb({ className }: { className?: string }) {
  const call = useVoiceCall()
  const { settings } = useApp()
  return (
    <Orb
      className={className}
      audioLevel={call.audioLevel}
      callStatus={call.status}
      isListening={call.status === 'listening'}
      isSpeaking={call.status === 'speaking'}
      reducedMotion={settings.reducedMotion}
      label={`MediVoice AI assistant — ${STATUS_META[call.status].label}`}
    />
  )
}
