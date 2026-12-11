import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Building2, CheckCircle2, Mic, Monitor, Moon, Palette, RotateCcw, Server, Sun, Volume2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { ModeBadge } from '@/components/shared/ModeBadge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AudioVisualizer } from '@/components/voice/AudioVisualizer'
import { useApp } from '@/context/AppContext'
import { useVoiceCall } from '@/context/VoiceContext'
import { browserSpeechInputSupported } from '@/services/voice'
import type { AppSettings } from '@/types'
import { cn } from '@/utils/utils'

function Section({ id, icon: Icon, title, description, children }: { id: string; icon: typeof Bell; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-4 border-b py-7 first:pt-0 last:border-0 md:grid-cols-[260px_1fr] md:gap-10">
      <div>
        <h2 id={id} className="flex items-center gap-2 text-[15px] font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>
      </div>
      <div className="divide-y rounded-xl border bg-card shadow-xs">{children}</div>
    </section>
  )
}

function Row({ label, description, htmlFor, children }: { label: string; description?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="text-sm">
          {label}
        </Label>
        {description && <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

/** Short standalone mic test (only when no call is running, so it never competes with the call's mic). */
function MicTest() {
  const call = useVoiceCall()
  const { settings } = useApp()
  const [state, setState] = useState<'idle' | 'testing' | 'ok' | 'denied' | 'error'>('idle')
  const [level, setLevel] = useState(0)
  const cleanup = useRef<() => void>(() => undefined)

  useEffect(() => () => cleanup.current(), [])

  const run = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: settings.echoCancellation, noiseSuppression: settings.noiseSuppression } })
      setState('testing')
      const ctx = new AudioContext()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      let peak = 0
      const id = window.setInterval(() => {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += ((v - 128) / 128) ** 2
        const l = Math.min(1, Math.sqrt(sum / buf.length) * 4)
        peak = Math.max(peak, l)
        setLevel(l)
      }, 50)
      const stop = () => {
        clearInterval(id)
        stream.getTracks().forEach((t) => t.stop())
        void ctx.close()
        setLevel(0)
      }
      cleanup.current = stop
      window.setTimeout(() => {
        stop()
        setState('ok')
        toast[peak > 0.05 ? 'success' : 'warning'](peak > 0.05 ? 'Microphone is working' : 'Microphone is very quiet', { description: peak > 0.05 ? 'Audio input detected.' : 'No speech detected — check your input device.' })
      }, 4000)
    } catch (e) {
      setState(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'error')
    }
  }

  return (
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-64">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => void run()} disabled={state === 'testing' || call.isActive}>
          <Mic /> {state === 'testing' ? 'Listening…' : 'Test microphone'}
        </Button>
        {state === 'ok' && <CheckCircle2 className="size-4 text-success" aria-label="Test complete" />}
        {(state === 'denied' || state === 'error') && <XCircle className="size-4 text-destructive" aria-hidden />}
      </div>
      {state === 'testing' && <AudioVisualizer level={level} active bars={24} className="h-7" color="var(--success)" />}
      {state === 'denied' && <p className="text-xs text-destructive">Microphone access is blocked. Allow it from the browser’s site settings.</p>}
      {state === 'error' && <p className="text-xs text-destructive">No microphone was found.</p>}
      {call.isActive && <p className="text-xs text-muted-foreground">Unavailable during an active call.</p>}
    </div>
  )
}

export default function SettingsPage() {
  const { settings, updateSettings, voiceMode, dataMode, backend, resetDemoData, api } = useApp()
  const [resetOpen, setResetOpen] = useState(false)
  const [clinic, setClinic] = useState(settings.clinicName)
  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => updateSettings({ [key]: value } as Partial<AppSettings>)
  const speechSupported = browserSpeechInputSupported()

  return (
    <>
      <PageHeader title="Settings" description="Changes are saved automatically on this device." />

      <Section id="s-general" icon={Building2} title="General" description="Clinic details shown across the dashboard.">
        <Row label="Clinic name" htmlFor="clinic-name" description="Displayed under the MediVoice brand in the sidebar.">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!clinic.trim()) return
              set('clinicName', clinic.trim())
              toast.success('Clinic name updated')
            }}
          >
            <Input id="clinic-name" value={clinic} onChange={(e) => setClinic(e.target.value)} className="w-full sm:w-64" maxLength={60} />
            <Button type="submit" variant="outline" disabled={!clinic.trim() || clinic.trim() === settings.clinicName}>
              Save
            </Button>
          </form>
        </Row>
      </Section>

      <Section id="s-voice" icon={Server} title="Voice Assistant" description="Connection mode and conversation behaviour.">
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Current mode</p>
            <ModeBadge mode={voiceMode === 'live' && dataMode === 'live' ? 'live' : 'demo'} />
          </div>
          <dl className="grid gap-1.5 rounded-lg bg-muted/60 p-3 font-mono text-xs">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">VITE_API_BASE_URL</dt>
              <dd className={cn(backend.apiConfigured ? 'text-success' : 'text-muted-foreground')}>{backend.apiBaseUrl || 'not set'}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">VITE_VOICE_WS_URL</dt>
              <dd className={cn(backend.voiceConfigured ? 'text-success' : 'text-muted-foreground')}>{backend.voiceWsUrl || 'not set'}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">Data source</dt>
              <dd>{dataMode === 'live' ? 'Backend REST API' : 'Local demo store'}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">Voice transport</dt>
              <dd>{voiceMode === 'live' ? 'Pipecat WebSocket' : 'Local simulation'}</dd>
            </div>
          </dl>
        </div>
        <Row label="Force demo mode" htmlFor="force-demo" description={backend.apiConfigured || backend.voiceConfigured ? 'Ignore the configured backend and use local demo data.' : 'Backend URLs are not configured, so demo mode is always on.'}>
          <Switch id="force-demo" checked={settings.forceDemo || (!backend.apiConfigured && !backend.voiceConfigured)} disabled={!backend.apiConfigured && !backend.voiceConfigured} onCheckedChange={(v) => set('forceDemo', v)} />
        </Row>
        <Row label="Conversation language" htmlFor="lang" description="Used by browser speech input and spoken replies in demo mode.">
          <Select value={settings.language} onValueChange={(v) => set('language', v as AppSettings['language'])}>
            <SelectTrigger id="lang" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en-IN">English (India)</SelectItem>
              <SelectItem value="en-US">English (US)</SelectItem>
              <SelectItem value="hi-IN">Hindi (India)</SelectItem>
            </SelectContent>
          </Select>
        </Row>
        <Row label="Speak assistant replies" htmlFor="speak" description="Demo mode reads replies aloud with the browser’s built-in voice. Live mode uses ElevenLabs on the backend.">
          <Switch id="speak" checked={settings.speakResponses} onCheckedChange={(v) => set('speakResponses', v)} />
        </Row>
        <Row label="Browser speech input" htmlFor="stt" description={speechSupported ? 'In demo mode, transcribe your speech with the browser (Chrome/Edge).' : 'Not supported in this browser — type messages instead.'}>
          <Switch id="stt" checked={settings.browserSpeechInput && speechSupported} disabled={!speechSupported} onCheckedChange={(v) => set('browserSpeechInput', v)} />
        </Row>
        <Row label="Open call view on start" htmlFor="auto-panel" description="Show the full-screen phone-style call experience when a call starts.">
          <Switch id="auto-panel" checked={settings.autoOpenCallPanel} onCheckedChange={(v) => set('autoOpenCallPanel', v)} />
        </Row>
      </Section>

      <Section id="s-audio" icon={Volume2} title="Audio Preferences" description="Microphone processing and playback volume.">
        <Row label="Echo cancellation" htmlFor="echo" description="Recommended when using speakers.">
          <Switch id="echo" checked={settings.echoCancellation} onCheckedChange={(v) => set('echoCancellation', v)} />
        </Row>
        <Row label="Noise suppression" htmlFor="noise" description="Reduce background noise from the microphone.">
          <Switch id="noise" checked={settings.noiseSuppression} onCheckedChange={(v) => set('noiseSuppression', v)} />
        </Row>
        <Row label="Reply volume" description={`${settings.outputVolume}% — applies to spoken replies in demo mode.`}>
          <Slider className="w-full sm:w-56" value={[settings.outputVolume]} min={0} max={100} step={5} onValueChange={([v]) => set('outputVolume', v)} aria-label="Reply volume" />
        </Row>
        <Row label="Microphone check" description="Records 4 seconds locally to confirm input. Nothing is uploaded.">
          <MicTest />
        </Row>
      </Section>

      <Section id="s-appearance" icon={Palette} title="Appearance" description="Theme and motion.">
        <Row label="Theme">
          <div className="inline-flex rounded-lg bg-muted p-1" role="radiogroup" aria-label="Theme">
            {(
              [
                ['light', Sun, 'Light'],
                ['dark', Moon, 'Dark'],
                ['system', Monitor, 'System'],
              ] as const
            ).map(([value, Icon, label]) => (
              <button
                key={value}
                role="radio"
                aria-checked={settings.theme === value}
                onClick={() => set('theme', value)}
                className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring', settings.theme === value ? 'bg-surface text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Reduce motion" htmlFor="motion" description="Calmer orb and fewer animations. Your OS “reduce motion” setting is always respected.">
          <Switch id="motion" checked={settings.reducedMotion} onCheckedChange={(v) => set('reducedMotion', v)} />
        </Row>
      </Section>

      <Section id="s-notify" icon={Bell} title="Notification Preferences" description="What appears in the header notification centre.">
        <Row label="New bookings" htmlFor="n-book">
          <Switch id="n-book" checked={settings.notifyOnBooking} onCheckedChange={(v) => set('notifyOnBooking', v)} />
        </Row>
        <Row label="Cancellations" htmlFor="n-cancel">
          <Switch id="n-cancel" checked={settings.notifyOnCancellation} onCheckedChange={(v) => set('notifyOnCancellation', v)} />
        </Row>
        <Row label="Failed calls" htmlFor="n-missed" description="When a voice session ends before connecting.">
          <Switch id="n-missed" checked={settings.notifyOnMissedCall} onCheckedChange={(v) => set('notifyOnMissedCall', v)} />
        </Row>
      </Section>

      {api.reset && (
        <Section id="s-data" icon={RotateCcw} title="Demo data" description="Demo data is stored in this browser and regenerated daily.">
          <Row label="Reset demo data" description="Restore the original doctors, appointments and call history.">
            <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setResetOpen(true)}>
              <RotateCcw /> Reset
            </Button>
          </Row>
        </Section>
      )}

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset demo data?</DialogTitle>
            <DialogDescription>All bookings, cancellations and demo calls you made will be discarded.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              Keep my data
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setResetOpen(false)
                void resetDemoData()
              }}
            >
              Reset data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
