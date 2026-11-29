import { useState } from 'react'

// Shared simulation and chart primitives. All randomness is seeded so every
// run of the same configuration is reproducible.

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function gaussian(rand: () => number): number {
  let u = 0
  let v = 0
  while (u === 0) u = rand()
  while (v === 0) v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export function softmax(xs: number[] | Float64Array, temp = 1): number[] {
  const arr = Array.from(xs)
  const m = Math.max(...arr)
  const exps = arr.map((x) => Math.exp((x - m) / temp))
  const s = exps.reduce((a, b) => a + b, 0)
  return exps.map((e) => e / s)
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

export interface Series {
  name: string
  color: string
  points: [number, number][]
}

export const PALETTE = [
  '#5eead4',
  '#7dd3fc',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#34d399',
  '#f472b6',
  '#94a3b8',
]

/** Minimal responsive SVG line chart. */
export function LineChart(props: {
  series: Series[]
  height?: number
  xLabel?: string
  yLabel?: string
  yMax?: number
  yMin?: number
  logX?: boolean
}) {
  const { series, height = 180, xLabel, yLabel, yMax, yMin, logX } = props
  const W = 520
  const H = height
  const pad = { l: 44, r: 12, t: 10, b: 24 }
  const allPts = series.flatMap((s) => s.points)
  if (allPts.length === 0) return <svg width="100%" viewBox={`0 0 ${W} ${H}`} />
  const xs = allPts.map((p) => p[0])
  const ys = allPts.map((p) => p[1])
  let x0 = Math.min(...xs)
  let x1 = Math.max(...xs)
  if (logX) {
    x0 = Math.log10(Math.max(x0, 1e-9))
    x1 = Math.log10(Math.max(x1, 1e-8))
  }
  const y0 = yMin ?? Math.min(...ys)
  const y1 = yMax ?? Math.max(...ys)
  const spanX = x1 - x0 || 1
  const spanY = y1 - y0 || 1
  const tx = (x: number) =>
    pad.l +
    (((logX ? Math.log10(Math.max(x, 1e-9)) : x) - x0) / spanX) * (W - pad.l - pad.r)
  const ty = (y: number) =>
    H - pad.b - ((y - y0) / spanY) * (H - pad.t - pad.b)

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => y0 + f * spanY)

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={yLabel ?? 'chart'}>
      {yTicks.map((t, i) => (
        <g key={i}>
          <line x1={pad.l} x2={W - pad.r} y1={ty(t)} y2={ty(t)} stroke="#1d2331" strokeWidth={1} />
          <text x={pad.l - 4} y={ty(t) + 3} fill="#5c6478" fontSize={9} textAnchor="end">
            {fmt(t)}
          </text>
        </g>
      ))}
      {series.map((s, i) => (
        <polyline
          key={i}
          fill="none"
          stroke={s.color}
          strokeWidth={1.8}
          points={s.points.map((p) => `${tx(p[0])},${ty(p[1])}`).join(' ')}
        />
      ))}
      {xLabel && (
        <text x={(W + pad.l) / 2} y={H - 4} fill="#5c6478" fontSize={9} textAnchor="middle">
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text x={12} y={pad.t + 8} fill="#5c6478" fontSize={9}>
          {yLabel}
        </text>
      )}
    </svg>
  )
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1000) return v.toExponential(0)
  if (Math.abs(v) >= 10) return v.toFixed(0)
  if (Math.abs(v) >= 1) return v.toFixed(1)
  return v.toFixed(2)
}

export function BarRow(props: {
  label: string
  value: number
  max: number
  color?: string
}) {
  const { label, value, max, color = '#5eead4' } = props
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '2px 0' }}>
      <span className="mono" style={{ color: 'var(--text-dim)', minWidth: 90, fontSize: 11 }}>
        {label}
      </span>
      <div
        style={{
          flex: 1,
          height: 10,
          background: 'var(--border-soft)',
          borderRadius: 5,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${clamp((value / (max || 1)) * 100, 0, 100)}%`,
            height: '100%',
            background: color,
            borderRadius: 5,
          }}
        />
      </div>
      <span className="mono" style={{ color: 'var(--text)', minWidth: 42, textAlign: 'right' }}>
        {fmt(value)}
      </span>
    </div>
  )
}

export function RunButton(props: { onClick: () => void; label?: string }) {
  const [running, setRunning] = useState(false)
  return (
    <button
      className="primary"
      disabled={running}
      aria-busy={running}
      onClick={() => {
        setRunning(true)
        // defer so the browser can paint the running state before the
        // (synchronous) simulation blocks the main thread
        setTimeout(() => {
          try {
            props.onClick()
          } finally {
            setRunning(false)
          }
        }, 30)
      }}
    >
      {running ? 'Running…' : (props.label ?? 'Run / reseed')}
    </button>
  )
}

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  const { label, value, min, max, step = 1, onChange, format } = props
  return (
    <div className="control-row">
      <label>{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <span className="val">{format ? format(value) : String(value)}</span>
    </div>
  )
}

export function Toggle(props: {
  label: string
  value: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <div className="control-row">
      <label>{props.label}</label>
      <button
        onClick={() => props.onChange(!props.value)}
        style={{ minWidth: 64 }}
        aria-pressed={props.value}
      >
        {props.value ? 'on' : 'off'}
      </button>
    </div>
  )
}
