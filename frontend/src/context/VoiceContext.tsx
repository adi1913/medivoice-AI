/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, type ReactNode } from 'react'
import { useVoiceCallController, type VoiceCallController } from '@/hooks/useVoiceCall'

/** A single voice session shared app-wide, so a call survives page navigation. */
const VoiceContext = createContext<VoiceCallController | null>(null)

export function VoiceProvider({ children }: { children: ReactNode }) {
  const controller = useVoiceCallController()
  return <VoiceContext.Provider value={controller}>{children}</VoiceContext.Provider>
}

export function useVoiceCall(): VoiceCallController {
  const ctx = useContext(VoiceContext)
  if (!ctx) throw new Error('useVoiceCall must be used inside <VoiceProvider>')
  return ctx
}
