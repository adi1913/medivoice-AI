import { useEffect, useLayoutEffect, useRef } from 'react'
import { cn } from '@/utils/utils'

/**
 * Animated waveform bars. Driven by an external level (0..1) — never reads the
 * microphone itself. Canvas-based to keep React renders out of the animation loop.
 */
export function AudioVisualizer({ level, active, bars = 28, className, color = 'var(--primary)' }: { level: number; active: boolean; bars?: number; className?: string; color?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const live = useRef({ level, active })
  useLayoutEffect(() => {
    live.current = { level, active }
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const heights = new Array(bars).fill(0.08)
    let raf = 0

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr
        canvas.height = h * dpr
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const { level: lv, active: on } = live.current
      const resolved = getComputedStyle(canvas).color || '#4f46e5'
      const gap = 3
      const bw = Math.max(2, (w - gap * (bars - 1)) / bars)
      for (let i = 0; i < bars; i++) {
        const center = 1 - Math.abs(i - (bars - 1) / 2) / (bars / 2)
        const wobble = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(t / 180 + i * 0.7) * Math.cos(t / 410 + i * 0.3)
        const target = on ? 0.08 + Math.min(1, lv * 1.4) * (0.35 + 0.65 * center) * (0.55 + 0.45 * wobble) : 0.08
        heights[i] += (target - heights[i]) * 0.25
        const bh = Math.max(3, heights[i] * h)
        ctx.fillStyle = resolved
        ctx.globalAlpha = on ? 0.35 + 0.65 * center : 0.25
        const x = i * (bw + gap)
        const y = (h - bh) / 2
        ctx.beginPath()
        ctx.roundRect(x, y, bw, bh, bw / 2)
        ctx.fill()
      }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [bars])

  return <canvas ref={canvasRef} aria-hidden className={cn('h-10 w-full', className)} style={{ color }} />
}
