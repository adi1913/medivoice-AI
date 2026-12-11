import { motion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { DoctorAvatar } from '@/components/shared/DoctorAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { availabilityStatus, type DoctorView } from '@/hooks/useDoctors'
import { formatDate, formatTime } from '@/utils/utils'


export function DoctorTable({ doctors, onView }: { doctors: DoctorView[]; onView: (d: DoctorView) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Doctor</TableHead>
          <TableHead>Speciality</TableHead>
          <TableHead>Experience</TableHead>
          <TableHead>Available days</TableHead>
          <TableHead>Open slots</TableHead>
          <TableHead>Next available</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {doctors.map((d, i) => {
          const st = availabilityStatus(d)
          return (
            <motion.tr key={d.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="cursor-pointer border-b transition-colors hover:bg-muted/50" onClick={() => onView(d)}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <DoctorAvatar id={d.id} name={d.name} />
                  <span className="font-medium">{d.name}</span>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{d.speciality}</TableCell>
              <TableCell className="tabular">{d.experience} yrs</TableCell>
              <TableCell>
                <div className="flex gap-1">
                  {d.availableDays.map((day) => (
                    <span key={day} className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {day}
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="tabular">
                <span className="font-medium">{d.openSlots}</span>
                <span className="text-muted-foreground"> · {d.openToday} today</span>
              </TableCell>
              <TableCell className="text-[13px] text-muted-foreground">{d.nextAvailable ? `${formatDate(d.nextAvailable.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${formatTime(d.nextAvailable.time)}` : '—'}</TableCell>
              <TableCell>
                <StatusBadge status={st} label={st === 'limited' ? `${d.openToday} left today` : undefined} />
              </TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); onView(d) }} aria-label={`View ${d.name}`}>
                  View <ChevronRight />
                </Button>
              </TableCell>
            </motion.tr>
          )
        })}
      </TableBody>
    </Table>
  )
}
