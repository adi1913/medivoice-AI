import { useMemo, useState } from 'react'
import { Eye, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOff, Search, SearchX } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { MiniStat } from '@/components/shared/MiniStat'
import { EmptyState } from '@/components/shared/EmptyState'
import { ErrorState } from '@/components/shared/ErrorState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { CallTranscriptDialog } from '@/components/calls/CallTranscriptDialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useApp } from '@/context/AppContext'
import { useVoiceCall } from '@/context/VoiceContext'
import type { CallRecord, CallRecordStatus } from '@/types'
import { formatDuration, maskPhone } from '@/utils/utils'

export default function CallHistoryPage() {
  const { calls, loadState, voiceMode } = useApp()
  const call = useVoiceCall()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<CallRecordStatus | 'all'>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  // Show the in-progress call at the top while it is running.
  const all = useMemo<CallRecord[]>(() => {
    if (!call.isActive) return calls
    const live: CallRecord = { id: 'current', phoneNumber: voiceMode === 'demo' ? '+91 98480 21345' : 'Web caller', startedAt: new Date(Date.now() - call.durationSec * 1000).toISOString(), durationSec: call.durationSec, status: 'in_progress', transcript: call.transcript.filter((m) => !m.interim), mode: voiceMode, outcome: 'In progress' }
    return [live, ...calls]
  }, [calls, call.isActive, call.durationSec, call.transcript, voiceMode])

  const rows = all.filter((c) => {
    const digits = query.replace(/\D/g, '')
    if (digits && !c.phoneNumber.replace(/\D/g, '').includes(digits)) return false
    if (query && !digits && !(c.outcome ?? '').toLowerCase().includes(query.toLowerCase())) return false
    return status === 'all' || c.status === status
  })

  if (loadState === 'error') return <ErrorState />
  const opened = all.find((c) => c.id === openId) ?? null
  const avg = calls.filter((c) => c.status === 'completed')
  const avgDur = avg.length ? avg.reduce((s, c) => s + c.durationSec, 0) / avg.length : 0

  return (
    <>
      <PageHeader title="Call History" description="Every call handled by MediVoice AI, with full transcripts." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat index={0} icon={PhoneCall} label="Total calls" value={calls.length} />
        <MiniStat index={1} icon={PhoneIncoming} label="Completed" value={calls.filter((c) => c.status === 'completed').length} tone="success" />
        <MiniStat index={2} icon={PhoneMissed} label="Missed / failed" value={calls.filter((c) => c.status === 'missed' || c.status === 'failed').length} tone="destructive" />
        <MiniStat index={3} icon={PhoneOff} label="Avg. duration" value={formatDuration(avgDur)} tone="warning" />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search phone digits or outcome…" className="pl-9" aria-label="Search calls" />
          </div>
          <Select value={status} onValueChange={(v) => setStatus(v as CallRecordStatus | 'all')}>
            <SelectTrigger className="sm:w-[160px]" aria-label="Filter by call status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="missed">Missed</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loadState === 'loading' ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={all.length ? SearchX : PhoneCall} title={all.length ? 'No calls match' : 'No calls yet'} description={all.length ? 'Try another search or status.' : voiceMode === 'live' ? 'Calls appear here once the backend exposes GET /calls.' : 'Start a call from the AI Assistant page.'} />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Caller</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Messages</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium tabular">{maskPhone(c.phoneNumber)}</TableCell>
                      <TableCell className="text-[13px] text-muted-foreground">{new Date(c.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</TableCell>
                      <TableCell className="tabular">{formatDuration(c.durationSec)}</TableCell>
                      <TableCell>
                        <StatusBadge status={c.status} />
                      </TableCell>
                      <TableCell className="tabular">{c.transcript.length}</TableCell>
                      <TableCell className="text-[13px] text-muted-foreground">{c.outcome ?? '—'}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setOpenId(c.id)} aria-label={`View transcript for call from ${maskPhone(c.phoneNumber)}`}>
                          <Eye /> Transcript
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y md:hidden">
              {rows.map((c) => (
                <li key={c.id}>
                  <button onClick={() => setOpenId(c.id)} className="flex w-full items-center gap-3 p-4 text-left outline-none hover:bg-muted/40 focus-visible:bg-muted">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium tabular">{maskPhone(c.phoneNumber)}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(c.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {formatDuration(c.durationSec)} · {c.transcript.length} msgs
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{c.outcome}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <CallTranscriptDialog call={opened} open={!!opened} onOpenChange={(o) => !o && setOpenId(null)} />
    </>
  )
}
