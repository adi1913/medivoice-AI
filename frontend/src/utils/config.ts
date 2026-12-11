/**
 * Runtime configuration. Only PUBLIC values belong here: Vite inlines every
 * VITE_* variable into the client bundle. Gemini / ElevenLabs keys must live on
 * the Python backend only.
 */
const trim = (v: string | undefined) => (v ?? '').trim().replace(/\/+$/, '')

export const config = {
  apiBaseUrl: trim(import.meta.env.VITE_API_BASE_URL),
  voiceWsUrl: trim(import.meta.env.VITE_VOICE_WS_URL),
} as const

export const isApiConfigured = config.apiBaseUrl.length > 0
export const isVoiceConfigured = config.voiceWsUrl.length > 0
