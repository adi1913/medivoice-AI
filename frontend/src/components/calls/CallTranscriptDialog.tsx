import { Clock, Download, MessageSquare, Phone } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Transcript } from '@/components/voice/Transcript'
import type { CallRecord } from '@/types'
import { formatDuration, maskPhone } from '@/utils/utils'

function download(call: CallRecord) {
  const lines = [
    `MediVoice AI — call transcript`,
    `Caller: ${maskPhone(call.phoneNumber)}`,
    `Started: ${new Date(call.startedAt).toLocaleString('en-IN')}`,
    `Duration: ${formatDuration(call.durationSec)}  Status: ${call.status}  Mode: ${call.mode}`,
    '',
    ...call.transcript.map((m) => `[${new Date(m.timestamp).toLocaleTimeString('en-IN')}] ${m.role === 'assistant' ? 'MediVoice AI' : 'Patient'}: ${m.text}`),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `medivoice-call-${call.id}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

export function CallTranscriptDialog({ call, open, onOpenChange }: { call: CallRecord | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(760px,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-xl">
        {call && (
          <>
            <DialogHeader className="border-b p-5 pr-12">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle>Call transcript</DialogTitle>
                <StatusBadge status={call.status} />
                {call.mode === 'demo' && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Demo call</span>}
              </div>
              <DialogDescription asChild>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  <span className="inline-flex items-center gap-1.5 tabular">
                    <Phone className="size-3.5" aria-hidden /> {maskPhone(call.phoneNumber)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular">
                    <Clock className="size-3.5" aria-hidden /> {formatDuration(call.durationSec)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare className="size-3.5" aria-hidden /> {call.transcript.length} messages
                  </span>
                  <span>{new Date(call.startedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
              </DialogDescription>
            </DialogHeader>
            <Transcript messages={call.transcript} className="min-h-[200px] flex-1" emptyTitle="No transcript" emptyDescription={call.status === 'missed' ? 'The call was not answered.' : 'No messages were recorded for this call.'} />
            <div className="flex items-center justify-between gap-3 border-t p-4">
              <p className="text-[13px] text-muted-foreground">
                Outcome: <span className="font-medium text-foreground">{call.outcome ?? '—'}</span>
              </p>
              <Button variant="outline" size="sm" onClick={() => download(call)} disabled={!call.transcript.length}>
                <Download /> Export
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
