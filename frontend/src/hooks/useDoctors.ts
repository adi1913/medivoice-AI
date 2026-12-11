import { useMemo, useState } from 'react'
import { useApp } from '@/context/AppContext'
import type { Doctor } from '@/types'
import { todayISO } from '@/utils/utils'

export type AvailabilityFilter = 'all' | 'today' | 'week' | 'unavailable'

export interface DoctorView extends Doctor {
  openSlots: number
  openToday: number
  nextAvailable: { date: string; time: string } | null
  availableToday: boolean
}

function isFuture(date: string, time: string, now: Date) {
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min) > now
}

export function toDoctorView(doctor: Doctor): DoctorView {
  const now = new Date()
  const today = todayISO()
  const open = doctor.slots.filter((s) => s.status === 'available' && isFuture(s.date, s.time, now)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const openToday = open.filter((s) => s.date === today).length
  return {
    ...doctor,
    openSlots: open.length,
    openToday,
    nextAvailable: open[0] ? { date: open[0].date, time: open[0].time } : null,
    availableToday: openToday > 0,
  }
}

export function useDoctors() {
  const { doctors, loadState } = useApp()
  const [query, setQuery] = useState('')
  const [speciality, setSpeciality] = useState<string>('all')
  const [availability, setAvailability] = useState<AvailabilityFilter>('all')

  const views = useMemo(() => doctors.map(toDoctorView), [doctors])
  const specialities = useMemo(() => Array.from(new Set(doctors.map((d) => d.speciality))).sort(), [doctors])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const weekEnd = new Date()
    weekEnd.setDate(weekEnd.getDate() + 7)
    return views.filter((d) => {
      if (q && !`${d.name} ${d.speciality}`.toLowerCase().includes(q)) return false
      if (speciality !== 'all' && d.speciality !== speciality) return false
      if (availability === 'today' && !d.availableToday) return false
      if (availability === 'week' && !(d.nextAvailable && new Date(d.nextAvailable.date) <= weekEnd)) return false
      if (availability === 'unavailable' && d.availableToday) return false
      return true
    })
  }, [views, query, speciality, availability])

  const hasFilters = query !== '' || speciality !== 'all' || availability !== 'all'
  const clearFilters = () => {
    setQuery('')
    setSpeciality('all')
    setAvailability('all')
  }

  return { doctors: filtered, all: views, specialities, loading: loadState === 'loading', query, setQuery, speciality, setSpeciality, availability, setAvailability, hasFilters, clearFilters }
}

export function availabilityStatus(d: DoctorView): 'available' | 'limited' | 'unavailable' {
  return d.openToday > 2 ? 'available' : d.openToday > 0 ? 'limited' : 'unavailable'
}
