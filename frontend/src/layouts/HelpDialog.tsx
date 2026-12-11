import { BookOpen, Keyboard, Mic, Server } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useApp } from '@/context/AppContext'

const TRY = ['“Is the cardiologist available tomorrow?”', '“Book an appointment with Dr. Sneha Rao”', '“10:30 works” → “Use this number” → “Yes”', '“I want to cancel my appointment”']

export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { voiceMode, backend } = useApp()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Help & Support</DialogTitle>
          <DialogDescription>How to use MediVoice AI in this build.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          <section className="flex gap-3">
            <Mic className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div>
              <h3 className="font-medium">Try the assistant</h3>
              <p className="text-muted-foreground">Start a call from Overview or AI Assistant. Speak (Chrome/Edge support browser speech input in demo mode) or type. Some phrases to try:</p>
              <ul className="mt-2 grid gap-1 text-[13px]">
                {TRY.map((t) => (
                  <li key={t} className="rounded-md bg-muted px-2.5 py-1.5">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section className="flex gap-3">
            <Server className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div>
              <h3 className="font-medium">Demo vs live backend</h3>
              <p className="text-muted-foreground">
                Voice is currently in <strong className="text-foreground">{voiceMode === 'demo' ? 'demo mode' : 'live mode'}</strong>.{' '}
                {backend.voiceConfigured ? `Pipecat endpoint: ${backend.voiceWsUrl}.` : 'Set VITE_VOICE_WS_URL and VITE_API_BASE_URL to connect the Python Pipecat backend.'} Demo mode uses local data and a scripted receptionist; the assistant’s voice activity is simulated.
              </p>
            </div>
          </section>
          <section className="flex gap-3">
            <Keyboard className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div>
              <h3 className="font-medium">Keyboard</h3>
              <p className="text-muted-foreground">Everything is reachable with Tab / Shift+Tab. Esc closes dialogs; closing the call panel ends the call.</p>
            </div>
          </section>
          <section className="flex gap-3">
            <BookOpen className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div>
              <h3 className="font-medium">Integration docs</h3>
              <p className="text-muted-foreground">See INTEGRATION.md in the project root for the REST and Pipecat contract the backend must implement.</p>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
