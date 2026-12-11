import { motion } from 'motion/react'
import { ArrowUpRight, ShieldCheck, Stethoscope } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModeBadge } from '@/components/shared/ModeBadge'
import { VoicePoweredOrb } from '@/components/voice/VoicePoweredOrb'
import { CallControls } from '@/components/voice/CallControls'
import { CallIndicators, CallStatusLabel } from '@/components/voice/CallStatusIndicators'
import { useVoiceCall } from '@/context/VoiceContext'
import { useRouter } from '@/utils/router'

/** Hero card on the dashboard — the visual highlight. */
export function AIAssistantCard() {
  const call = useVoiceCall()
  const { navigate } = useRouter()
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.15, duration: 0.4 }}
      aria-labelledby="assistant-card-title"
      className="relative flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      {/* subtle backdrop */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(60%_80%_at_50%_0%,oklch(0.62_0.17_268/0.10),transparent)]" />
      <div className="relative flex items-start justify-between gap-3 px-5 pt-5">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Stethoscope className="size-[18px]" aria-hidden />
          </div>
          <div>
            <h2 id="assistant-card-title" className="text-[15px] font-semibold tracking-tight">
              MediVoice AI
            </h2>
            <p className="text-xs text-muted-foreground">Voice receptionist</p>
          </div>
        </div>
        <ModeBadge mode={call.mode} compact />
      </div>

      <div className="relative flex flex-1 flex-col items-center px-5 pt-2 pb-5">
        <div className="w-full max-w-[220px]">
          <VoicePoweredOrb />
        </div>
        <CallStatusLabel className="-mt-3" />
        <p className="mt-3 max-w-xs text-center text-[13px] leading-relaxed text-muted-foreground">
          Patients can check availability, find open slots, book and cancel appointments — all by voice, 24/7.
        </p>
        <CallControls className="mt-5" />
        <CallIndicators className="mt-4" compact />
      </div>

      <div className="relative flex items-center justify-between border-t bg-surface-muted/50 px-5 py-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-success" aria-hidden /> API keys stay on the server
        </span>
        <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => navigate('/assistant')}>
          Open assistant <ArrowUpRight className="size-3" />
        </Button>
      </div>
    </motion.section>
  )
}
