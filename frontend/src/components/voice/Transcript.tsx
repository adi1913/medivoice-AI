import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bot, MessageSquareText, SendHorizontal, User } from 'lucide-react'
import type { TranscriptMessage } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/shared/EmptyState'
import { clockTime, cn } from '@/utils/utils'

interface TranscriptProps {
  messages: TranscriptMessage[]
  /** Show the "assistant is thinking" indicator */
  thinking?: boolean
  className?: string
  emptyTitle?: string
  emptyDescription?: string
  variant?: 'default' | 'compact'
}

export function Transcript({ messages, thinking, className, emptyTitle = 'No conversation yet', emptyDescription = 'Start a call and the live transcript will appear here.', variant = 'default' }: TranscriptProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)

  // Auto-scroll unless the user has scrolled up to read history
  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickRef.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, thinking])

  const compact = variant === 'compact'

  return (
    <div ref={scrollRef} onScroll={onScroll} className={cn('overflow-y-auto overscroll-contain', className)} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversation transcript">
      {messages.length === 0 && !thinking ? (
        <EmptyState icon={MessageSquareText} title={emptyTitle} description={emptyDescription} className="h-full" />
      ) : (
        <ol className={cn('flex flex-col', compact ? 'gap-2.5 p-3' : 'gap-4 p-4 sm:p-5')}>
          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <MessageRow key={m.id} message={m} compact={compact} />
            ))}
            {thinking && (
              <motion.li key="thinking" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5">
                <Avatar role="assistant" compact={compact} />
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-muted px-3.5 py-3" aria-label="Assistant is thinking">
                  {[0, 1, 2].map((i) => (
                    <motion.span key={i} className="size-1.5 rounded-full bg-muted-foreground/60" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }} />
                  ))}
                </div>
              </motion.li>
            )}
          </AnimatePresence>
        </ol>
      )}
    </div>
  )
}

function Avatar({ role, compact }: { role: TranscriptMessage['role']; compact?: boolean }) {
  const ai = role === 'assistant'
  return (
    <div className={cn('grid shrink-0 place-items-center rounded-full', compact ? 'size-6' : 'size-7', ai ? 'bg-primary text-primary-foreground' : 'border bg-surface text-muted-foreground')} aria-hidden>
      {ai ? <Bot className={compact ? 'size-3' : 'size-3.5'} /> : <User className={compact ? 'size-3' : 'size-3.5'} />}
    </div>
  )
}

function MessageRow({ message: m, compact }: { message: TranscriptMessage; compact: boolean }) {
  const ai = m.role === 'assistant'
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 30 }} className={cn('flex gap-2.5', !ai && 'flex-row-reverse')}>
      <Avatar role={m.role} compact={compact} />
      <div className={cn('flex max-w-[82%] flex-col gap-1', !ai && 'items-end')}>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground/80">{ai ? 'MediVoice AI' : 'Patient'}</span>
          <time dateTime={m.timestamp} className="tabular">{clockTime(m.timestamp)}</time>
          {m.interim && <span className="italic">transcribing…</span>}
        </div>
        <div className={cn('rounded-2xl px-3.5 py-2.5 leading-relaxed', compact ? 'text-[13px]' : 'text-sm', ai ? 'rounded-tl-sm bg-muted text-foreground' : 'rounded-tr-sm bg-primary text-primary-foreground', m.interim && 'opacity-70')}>{m.text}</div>
      </div>
    </motion.li>
  )
}

export function TranscriptComposer({ onSend, disabled, placeholder, hint }: { onSend: (text: string) => void | Promise<void>; disabled?: boolean; placeholder?: string; hint?: string }) {
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || disabled) return
    setText('')
    void onSend(t)
  }
  return (
    <form onSubmit={submit} className="border-t bg-surface-muted/50 p-3">
      <div className="flex items-center gap-2">
        <label htmlFor="transcript-input" className="sr-only">
          Type a message to the assistant
        </label>
        <Input id="transcript-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder ?? 'Type a message…'} disabled={disabled} autoComplete="off" className="h-10 bg-surface" />
        <Button type="submit" size="icon" className="size-10 shrink-0" disabled={disabled || !text.trim()} aria-label="Send message">
          <SendHorizontal />
        </Button>
      </div>
      {hint && <p className="mt-2 px-1 text-[11px] text-muted-foreground">{hint}</p>}
    </form>
  )
}
