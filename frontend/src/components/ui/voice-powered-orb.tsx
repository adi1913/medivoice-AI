/**
 * VoicePoweredOrb — adapted from the 21st.dev "Voice Powered Orb" (OGL shader orb).
 *
 * Key change vs. the original: this orb NEVER opens the microphone itself.
 * When Pipecat manages the call it owns the mic; audio activity is passed in
 * through `audioLevel` (0..1) together with `callStatus` / `isListening` /
 * `isSpeaking`. The orb only renders.
 *
 * - WebGL via OGL, single full-screen triangle + fragment shader.
 * - Props are read through refs inside the render loop (no re-init on change).
 * - Cleans up RAF, ResizeObserver, visibility listener and the GL context.
 * - Falls back to a CSS orb when WebGL is unavailable.
 * - Honours prefers-reduced-motion (slower, calmer motion).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mesh, Program, Renderer, Triangle } from 'ogl'
import type { CallStatus } from '@/types'
import { cn } from '@/utils/utils'

export interface VoicePoweredOrbProps {
  audioLevel?: number
  callStatus?: CallStatus
  isListening?: boolean
  isSpeaking?: boolean
  className?: string
  /** Accessible label; the orb is decorative by default. */
  label?: string
  reducedMotion?: boolean
}

const VERT = /* glsl */ `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
uniform float uEnergy;
uniform float uLevel;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;

// Ashima 3D simplex noise
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}

void main(){
  vec2 uv=(gl_FragCoord.xy-0.5*uResolution)/min(uResolution.x,uResolution.y);
  float r=length(uv);
  float t=uTime;
  float ang=atan(uv.y,uv.x);

  // Organic, breathing silhouette — deforms more with energy and audio level
  float edgeNoise=snoise(vec3(cos(ang)*1.1,sin(ang)*1.1,t*0.55));
  float edgeNoise2=snoise(vec3(cos(ang)*2.4,sin(ang)*2.4,t*0.9+7.0));
  float radius=0.33+edgeNoise*(0.008+0.03*uEnergy)+edgeNoise2*(0.02*uLevel)+uLevel*0.035;

  // Domain-warped fluid interior
  vec2 p=uv*2.4;
  float w1=snoise(vec3(p*1.05,t*0.35));
  float w2=snoise(vec3(p*1.6+w1,t*0.5+3.1));
  float f=snoise(vec3(p+vec2(w1,w2)*(0.55+uEnergy*0.9),t*0.3));
  vec3 col=mix(uColorA,uColorB,smoothstep(-0.7,0.9,f));
  col=mix(col,uColorC,smoothstep(0.25,1.0,w2)*0.55);

  // Sphere shading + soft specular highlight
  float d=clamp(r/radius,0.0,1.0);
  float sphere=sqrt(max(0.0,1.0-d*d));
  col*=0.62+0.5*sphere;
  float hl=max(0.0,1.0-length(uv-vec2(-0.32,0.36)*radius)/(radius*0.75));
  col+=pow(hl,3.0)*0.28;

  // Fresnel rim
  float rim=smoothstep(0.55,1.0,d)*(0.45+uEnergy*0.7+uLevel*0.6);
  col+=uColorC*rim*0.45;

  float inside=1.0-smoothstep(radius-0.004,radius+0.004,r);
  float glow=exp(-max(0.0,r-radius)*(16.0-uEnergy*7.0))*(0.18+0.45*uEnergy+uLevel*0.45);
  vec3 outCol=mix(uColorB,col,inside);
  float alpha=max(inside,glow*(1.0-inside));
  gl_FragColor=vec4(outCol,alpha);
}
`

type RGB = [number, number, number]
const PALETTE: Record<'default' | 'error', [RGB, RGB, RGB]> = {
  default: [
    [0.22, 0.2, 0.78], // deep indigo
    [0.36, 0.72, 0.95], // soft cyan
    [0.78, 0.74, 1.0], // pale violet highlight
  ],
  error: [
    [0.55, 0.2, 0.22],
    [0.82, 0.42, 0.4],
    [1.0, 0.78, 0.74],
  ],
}

/** Target animation energy per state (0..1). Audio level is layered on top. */
function targetEnergy(status: CallStatus, level: number, t: number, sinceChange: number): number {
  switch (status) {
    case 'initializing':
      return 0.2
    case 'connecting':
      return Math.min(0.55, 0.22 + sinceChange * 0.18) // gradually ramps up
    case 'listening':
      return 0.32 + level * 0.55
    case 'processing':
      return 0.42 + 0.14 * Math.sin(t * 3.2) // smooth pulse
    case 'speaking':
      return 0.5 + level * 0.5
    case 'error':
      return 0.12
    case 'ended':
    case 'idle':
    default:
      return 0.12 // slow, subtle idle
  }
}

function supportsWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function VoicePoweredOrb({
  audioLevel = 0,
  callStatus = 'idle',
  isListening,
  isSpeaking,
  className,
  label,
  reducedMotion,
}: VoicePoweredOrbProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [webgl] = useState(() => (typeof window === 'undefined' ? false : supportsWebGL()))
  const [glFailed, setGlFailed] = useState(false)

  // Live props for the render loop
  const live = useRef({ audioLevel, callStatus, isListening, isSpeaking, reducedMotion })
  useLayoutEffect(() => {
    live.current = { audioLevel, callStatus, isListening, isSpeaking, reducedMotion }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container || !webgl) return

    let renderer: Renderer
    try {
      renderer = new Renderer({ alpha: true, premultipliedAlpha: false, antialias: true, dpr: Math.min(window.devicePixelRatio || 1, 2) })
    } catch {
      queueMicrotask(() => setGlFailed(true))
      return
    }
    const gl = renderer.gl
    gl.clearColor(0, 0, 0, 0)
    const canvas = gl.canvas as HTMLCanvasElement
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.display = 'block'
    canvas.setAttribute('aria-hidden', 'true')
    container.appendChild(canvas)

    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uResolution: { value: [1, 1] },
        uEnergy: { value: 0.12 },
        uLevel: { value: 0 },
        uColorA: { value: [...PALETTE.default[0]] },
        uColorB: { value: [...PALETTE.default[1]] },
        uColorC: { value: [...PALETTE.default[2]] },
      },
    })
    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })

    const resize = () => {
      const { width, height } = container.getBoundingClientRect()
      if (!width || !height) return
      renderer.setSize(width, height)
      program.uniforms.uResolution.value = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    }
    const ro = new ResizeObserver(resize)
    ro.observe(container)
    resize()

    const mql = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0
    let last = performance.now()
    let time = 0
    let energy = 0.12
    let level = 0
    let prevStatus: CallStatus = live.current.callStatus
    let statusChangedAt = last
    const colors = { a: [...PALETTE.default[0]], b: [...PALETTE.default[1]], c: [...PALETTE.default[2]] }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const p = live.current
      if (p.callStatus !== prevStatus) {
        prevStatus = p.callStatus
        statusChangedAt = now
      }
      const calm = p.reducedMotion || mql.matches
      // Only react to audio while the matching role is active
      const rawLevel = p.callStatus === 'speaking' || p.isSpeaking ? p.audioLevel : p.callStatus === 'listening' || p.isListening ? p.audioLevel : 0
      level += (Math.max(0, Math.min(1, rawLevel)) - level) * (rawLevel > level ? 0.35 : 0.08)
      const target = targetEnergy(p.callStatus, level, now / 1000, (now - statusChangedAt) / 1000)
      // "ended" eases back to idle slowly
      const ease = p.callStatus === 'ended' ? 0.015 : 0.06
      energy += (target - energy) * ease
      time += dt * (calm ? 0.25 : 0.35 + energy * 1.2)

      const pal = p.callStatus === 'error' ? PALETTE.error : PALETTE.default
      for (let i = 0; i < 3; i++) {
        colors.a[i] += (pal[0][i] - colors.a[i]) * 0.05
        colors.b[i] += (pal[1][i] - colors.b[i]) * 0.05
        colors.c[i] += (pal[2][i] - colors.c[i]) * 0.05
      }
      program.uniforms.uTime.value = time
      program.uniforms.uEnergy.value = calm ? energy * 0.5 : energy
      program.uniforms.uLevel.value = calm ? level * 0.4 : level
      program.uniforms.uColorA.value = colors.a
      program.uniforms.uColorB.value = colors.b
      program.uniforms.uColorC.value = colors.c
      renderer.render({ scene: mesh })
    }

    // Pause rendering while the tab is hidden
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf)
      else {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      if (canvas.parentNode === container) container.removeChild(canvas)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [webgl])

  const useFallback = !webgl || glFailed
  const level = Math.max(0, Math.min(1, audioLevel))
  const active = callStatus !== 'idle' && callStatus !== 'ended' && callStatus !== 'error'

  return (
    <div
      ref={containerRef}
      className={cn('relative aspect-square w-full', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-status={callStatus}
    >
      {useFallback && (
        <div className="absolute inset-0 grid place-items-center">
          <div
            className="orb-fallback size-[66%] rounded-full"
            style={
              {
                '--orb-level': level,
                '--orb-speed': active ? '4s' : '9s',
                background:
                  callStatus === 'error'
                    ? 'radial-gradient(circle at 35% 30%, oklch(0.9 0.05 25), oklch(0.6 0.15 25) 55%, oklch(0.4 0.1 25))'
                    : 'radial-gradient(circle at 35% 30%, oklch(0.93 0.05 280), oklch(0.62 0.17 268) 50%, oklch(0.42 0.18 268) 80%), conic-gradient(from 90deg, oklch(0.8 0.1 210 / 0.6), transparent 40%)',
                boxShadow: `0 0 ${30 + level * 50}px oklch(0.75 0.11 210 / ${0.25 + level * 0.4})`,
              } as React.CSSProperties
            }
          />
        </div>
      )}
    </div>
  )
}

export default VoicePoweredOrb
