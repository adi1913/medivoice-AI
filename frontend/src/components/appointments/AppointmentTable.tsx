import { motion } from 'motion/react'
import { Eye, MoreHorizontal, XCircle } from 'lucide-react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import type { AppointmentRow } from '@/hooks/useAppointments'
import { formatDate, formatTime, maskPhone, todayISO } from '@/utils/utils'
import { useApp } from '@/context/AppContext'

interface Props {
  rows: AppointmentRow[]
  onView: (a: AppointmentRow) => void
  onCancel: (a: AppointmentRow) => void
}

const canCancel = (a: AppointmentRow) => a.status === 'confirmed' || a.status === 'pending'

function RowActions({ a, onView, onCancel }: { a: AppointmentRow; onView: Props['onView']; onCancel: Props['onCancel'] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for appointment with ${a.doctor?.name ?? 'doctor'} on ${a.date} at ${a.time}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onView(a)}>
          <Eye /> View details
        </DropdownMenuItem>
        {canCancel(a) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onCancel(a)}>
              <XCircle /> Cancel appointment
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppointmentTable({ rows, onView, onCancel }: Props) {
  const today = todayISO()
  const { highlightedIds } = useApp()
  const hl = (id: string) => (highlightedIds.has(id) ? ' row-highlight' : '')
  return (
    <>
      {/* Desktop / tablet table */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Patient phone</TableHead>
              <TableHead>Doctor</TableHead>
              <TableHead>Speciality</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((a, i) => (
              <motion.tr key={a.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }} className={`border-b transition-colors hover:bg-muted/50${hl(a.id)}`}>
                <TableCell className="font-medium tabular">{maskPhone(a.phoneNumber)}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    {a.doctor && <DoctorAvatar id={a.doctor.id} name={a.doctor.name} className="size-7" />}
                    <span>{a.doctor?.name ?? '—'}</span>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{a.doctor?.speciality ?? '—'}</TableCell>
                <TableCell className="tabular">
                  {a.date === today ? <span className="font-medium text-primary">Today</span> : formatDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                </TableCell>
                <TableCell className="tabular">{formatTime(a.time)}</TableCell>
                <TableCell>
                  <StatusBadge status={a.status} />
                </TableCell>
                <TableCell className="text-right">
                  <RowActions a={a} onView={onView} onCancel={onCancel} />
                </TableCell>
              </motion.tr>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <ul className="divide-y md:hidden">
        {rows.map((a) => (
          <li key={a.id} className={`flex items-start gap-3 p-4${hl(a.id)}`}>
            {a.doctor && <DoctorAvatar id={a.doctor.id} name={a.doctor.name} />}
            <button className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => onView(a)}>
              <p className="truncate font-medium">{a.doctor?.name}</p>
              <p className="text-xs text-muted-foreground">{a.doctor?.speciality}</p>
              <p className="mt-1 text-[13px] tabular">
                {a.date === today ? 'Today' : formatDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTime(a.time)}
              </p>
              <p className="text-xs text-muted-foreground tabular">{maskPhone(a.phoneNumber)}</p>
            </button>
            <div className="flex flex-col items-end gap-2">
              <StatusBadge status={a.status} />
              <RowActions a={a} onView={onView} onCancel={onCancel} />
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
