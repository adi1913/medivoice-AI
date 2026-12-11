import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useApp } from '@/context/AppContext'

export function ErrorState() {
  const { loadError, refresh, dataMode } = useApp()
  return (
    <div role="alert" className="mx-auto mt-10 max-w-md rounded-xl border border-destructive/25 bg-destructive-soft/50 p-6 text-center">
      <AlertTriangle className="mx-auto size-6 text-destructive" aria-hidden />
      <h2 className="mt-3 font-semibold">Couldn’t load clinic data</h2>
      <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
      {dataMode === 'live' && <p className="mt-2 text-xs text-muted-foreground">Live mode is on because VITE_API_BASE_URL is set. Enable “Force demo mode” in Settings to explore without a backend.</p>}
      <Button className="mt-4" variant="outline" onClick={() => void refresh()}>
        <RotateCw /> Retry
      </Button>
    </div>
  )
}
