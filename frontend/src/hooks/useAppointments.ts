import { useMemo, useState } from 'react'
import { useApp } from '@/context/AppContext'
import type { Appointment, AppointmentStatus, Doctor } from '@/types'
import { addDays, todayISO } from '@/utils/utils'

export type DateFilter = 'all' | 'today' | 'tomorrow' | 'week' | 'past' | 'custom'

export interface AppointmentRow extends Appointment {
  doctor?: Doctor
}

export function useAppointments() {
  const { appointments, doctors, loadState } = useApp()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<AppointmentStatus | 'all'>('all')
  const [doctorId, setDoctorId] = useState<string>('all')
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [customDate, setCustomDate] = useState<string>('')

  const rows = useMemo<AppointmentRow[]>(() => {
    const byId = new Map(doctors.map((d) => [d.id, d]))
    return appointments.map((a) => ({ ...a, doctor: byId.get(a.doctorId) }))
  }, [appointments, doctors])

  const filtered = useMemo(() => {
    const today = todayISO()
    const q = query.trim().toLowerCase()
    const qDigits = q.replace(/\D/g, '')
    return rows
      .filter((r) => {
        if (q) {
          const text = `${r.doctor?.name ?? ''} ${r.doctor?.speciality ?? ''} ${r.reason ?? ''}`.toLowerCase()
          const phoneHit = qDigits.length >= 3 && r.phoneNumber.replace(/\D/g, '').includes(qDigits)
          if (!text.includes(q) && !phoneHit) return false
        }
        if (status !== 'all' && r.status !== status) return false
        if (doctorId !== 'all' && r.doctorId !== doctorId) return false
        switch (dateFilter) {
          case 'today':
            return r.date === today
          case 'tomorrow':
            return r.date === addDays(today, 1)
          case 'week':
            return r.date >= today && r.date <= addDays(today, 6)
          case 'past':
            return r.date < today
          case 'custom':
            return !customDate || r.date === customDate
          default:
            return true
        }
      })
      .sort((a, b) => {
        // Upcoming first (ascending), then past (most recent first)
        const today = todayISO()
        const aPast = a.date < today
        const bPast = b.date < today
        if (aPast !== bPast) return aPast ? 1 : -1
        const cmp = (a.date + a.time).localeCompare(b.date + b.time)
        return aPast ? -cmp : cmp
      })
  }, [rows, query, status, doctorId, dateFilter, customDate])

  const hasFilters = query !== '' || status !== 'all' || doctorId !== 'all' || dateFilter !== 'all'
  const clearFilters = () => {
    setQuery('')
    setStatus('all')
    setDoctorId('all')
    setDateFilter('all')
    setCustomDate('')
  }

  return {
    rows: filtered,
    total: rows.length,
    loading: loadState === 'loading',
    query,
    setQuery,
    status,
    setStatus,
    doctorId,
    setDoctorId,
    dateFilter,
    setDateFilter,
    customDate,
    setCustomDate,
    hasFilters,
    clearFilters,
  }
}
