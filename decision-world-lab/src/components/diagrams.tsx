// Original, hand-authored concept diagrams for the atlas. Every diagram is
// schematic original art: boxes, arrows and labels drawn to explain a
// mechanism — not reproductions of any paper's figures.

import { useEffect, useState, type ComponentType } from 'react'

const C = {
  bg: '#0b0e14',
  panel: '#171c27',
  line: '#262d3d',
  dim: '#8b93a5',
  faint: '#5c6478',
  text: '#d7dce6',
  teal: '#5eead4',
  blue: '#7dd3fc',
  violet: '#a78bfa',
  amber: '#fbbf24',
  rose: '#fb7185',
  green: '#34d399',
}

interface BoxOpts {
  x: number
  y: number
  w: number
  h: number
  fill?: string
  stroke?: string
  dashed?: boolean
  rx?: number
}
function Box(p: BoxOpts) {
  const { x, y, w, h, fill = C.panel, stroke = C.line, dashed, rx = 8 } = p
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={rx}
      fill={fill}
      stroke={stroke}
      strokeDasharray={dashed ? '4 3' : undefined}
      strokeWidth={1.2}
    />
  )
}

function Text(p: { x: number; y: number; s: string; fill?: string; size?: number; anchor?: string; mono?: boolean; weight?: number }) {
  return (
    <text
      x={p.x}
      y={p.y}
      fill={p.fill ?? C.text}
      fontSize={p.size ?? 11}
      textAnchor={(p.anchor as never) ?? 'middle'}
      fontFamily={p.mono ? 'ui-monospace, monospace' : 'inherit'}
      fontWeight={p.weight}
    >
      {p.s}
    </text>
  )
}

/** Arrow from (x1,y1) to (x2,y2) with a small arrowhead. */
function Arrow(p: { x1: number; y1: number; x2: number; y2: number; color?: string; dashed?: boolean; label?: string; bend?: number }) {
  const { x1, y1, x2, y2, color = C.dim, dashed, label, bend } = p
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const hx = x2 - ux * 7
  const hy = y2 - uy * 7
  const px = -uy
  const py = ux
  const path = bend
    ? `M ${x1} ${y1} Q ${(x1 + x2) / 2 + px * bend} ${(y1 + y2) / 2 + py * bend} ${x2} ${y2}`
    : `M ${x1} ${y1} L ${x2} ${y2}`
  const mid = bend
    ? { x: (x1 + x2) / 2 + px * bend * 0.6, y: (y1 + y2) / 2 + py * bend * 0.6 }
    : { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
  return (
    <g>
      <path d={path} fill="none" stroke={color} strokeWidth={1.4} strokeDasharray={dashed ? '4 3' : undefined} markerEnd="url(#arr)" />
      <polygon points={`${x2},${y2} ${hx + px * 3},${hy + py * 3} ${hx - px * 3},${hy - py * 3}`} fill={color} />
      {label && <Text x={mid.x} y={mid.y - 5} s={label} fill={C.faint} size={9} />}
    </g>
  )
}

function Frame(p: { children: React.ReactNode; title: string; w?: number; h?: number }) {
  const { children, title, w = 560, h = 230 } = p
  const [zoom, setZoom] = useState(false)
  useEffect(() => {
    if (!zoom) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(false)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [zoom])
  const svg = (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title}>
      <defs>
        <marker id="arr" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill={C.dim} />
        </marker>
      </defs>
      {children}
    </svg>
  )
  return (
    <figure className="diagram-card">
      <div
        className="diagram-thumb"
        onClick={() => setZoom(true)}
        role="button"
        tabIndex={0}
        aria-label={`${title} — click to enlarge`}
        onKeyDown={(e) => e.key === 'Enter' && setZoom(true)}
        title="click to enlarge"
      >
        {svg}
      </div>
      <figcaption>
        {title}
        <button className="diagram-zoom-btn" onClick={() => setZoom(true)}>
          enlarge
        </button>
      </figcaption>
      {zoom && (
        <div className="lightbox" onClick={() => setZoom(false)} role="dialog" aria-modal="true" aria-label={title}>
          <div className="lightbox-inner" onClick={(e) => e.stopPropagation()}>
            {svg}
            <div className="lightbox-cap">
              {title}
              <button onClick={() => setZoom(false)} autoFocus>
                close (esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </figure>
  )
}

// ---------------------------------------------------------------------------

function ProgramLoop() {
  return (
    <Frame title="The program: a frozen encoder feeding a decision head and a world-model head, closed by a planning loop">
      <Box x={30} y={60} w={110} h={100} stroke={C.teal} />
      <Text x={85} y={95} s="compact" size={10} fill={C.dim} />
      <Text x={85} y={110} s="encoder" size={11} weight={600} />
      <Text x={85} y={128} s="(frozen)" size={9} fill={C.faint} />
      <Arrow x1={140} y1={95} x2={210} y2={80} color={C.teal} label="state z" />
      <Arrow x1={140} y1={125} x2={210} y2={135} color={C.teal} label="goal g" />
      <Box x={210} y={45} w={110} h={60} stroke={C.blue} />
      <Text x={265} y={70} s="value head" size={10} weight={600} />
      <Text x={265} y={86} s="V(z, g) ± σ" size={9} fill={C.dim} />
      <Box x={210} y={115} w={110} h={60} stroke={C.violet} />
      <Text x={265} y={140} s="transition head" size={10} weight={600} />
      <Text x={265} y={156} s="z′ = T(z, a)" size={9} fill={C.dim} />
      <Arrow x1={320} y1={75} x2={400} y2={95} color={C.blue} label="scored options" />
      <Arrow x1={320} y1={145} x2={400} y2={125} color={C.violet} label="imagined futures" />
      <Box x={400} y={60} w={110} h={100} stroke={C.amber} />
      <Text x={455} y={95} s="planning" size={11} weight={600} />
      <Text x={455} y={112} s="loop" size={11} weight={600} />
      <Text x={455} y={132} s="(search in" size={9} fill={C.dim} />
      <Text x={455} y={144} s="imagination)" size={9} fill={C.dim} />
      <Arrow x1={455} y1={160} x2={455} y2={200} color={C.amber} label="action" />
      <path d="M 455 205 L 85 205 L 85 160" fill="none" stroke={C.amber} strokeWidth={1.2} strokeDasharray="4 3" markerEnd="url(#arr)" />
      <Text x={250} y={222} s="environment → new observation → encoder" size={9} fill={C.faint} />
    </Frame>
  )
}

function TransformerBlock() {
  return (
    <Frame title="A transformer block as reads/writes on a residual stream">
      <Box x={40} y={95} w={480} h={30} fill="rgba(94,234,212,0.08)" stroke={C.teal} rx={4} />
      <Text x={280} y={114} s="residual stream  x" size={11} fill={C.teal} />
      <Arrow x1={110} y1={95} x2={110} y2={60} color={C.dim} label="read" />
      <Arrow x1={250} y1={95} x2={250} y2={60} color={C.dim} label="read" />
      <Box x={60} y={25} w={100} h={35} stroke={C.blue} />
      <Text x={110} y={47} s="attention" size={10} />
      <Box x={200} y={25} w={100} h={35} stroke={C.violet} />
      <Text x={250} y={47} s="MLP / MoE" size={10} />
      <Arrow x1={110} y1={60} x2={160} y2={95} color={C.blue} label="Δ" />
      <Arrow x1={250} y1={60} x2={300} y2={95} color={C.violet} label="Δ" />
      <Arrow x1={390} y1={110} x2={470} y2={110} color={C.dim} label="x + Δ₁ + Δ₂ →" />
    </Frame>
  )
}

function AttentionFlow() {
  const toks = ['the', 'cat', 'sat', 'on', 'the', 'mat']
  const weights = [0.05, 0.32, 0.08, 0.1, 0.05, 0.4]
  return (
    <Frame title="Self-attention: each query position gathers a content-based mixture over all keys">
      {toks.map((t, i) => (
        <g key={i}>
          <Box x={50 + i * 78} y={140} w={64} h={30} stroke={C.line} />
          <Text x={82 + i * 78} y={160} s={t} size={10} mono />
          <rect x={50 + i * 78} y={185} width={64} height={weights[i] * 90} rx={3} fill={i === 5 ? C.amber : C.teal} opacity={0.75} />
          <Arrow x1={82 + i * 78} y1={138} x2={280 + i * 46} y2={70} color={i === 5 ? C.amber : C.dim} />
        </g>
      ))}
      <Box x={250} y={40} w={480} h={0} fill="transparent" stroke="transparent" />
      <Box x={420} y={30} w={110} h={45} stroke={C.amber} />
      <Text x={475} y={50} s="query 'mat'" size={10} />
      <Text x={475} y={65} s="gathers context" size={9} fill={C.dim} />
      <Text x={280} y={215} s="attention weights (softmax over key scores)" size={9} fill={C.faint} />
    </Frame>
  )
}

function KvCache() {
  return (
    <Frame title="KV-cache as a memory index: keep / compress / evict">
      <Text x={60} y={40} s="context →" size={10} fill={C.faint} anchor="start" />
      {Array.from({ length: 14 }, (_, i) => (
        <g key={i}>
          <rect
            x={40 + i * 34}
            y={60}
            width={30}
            height={44}
            rx={4}
            fill={i < 2 ? 'rgba(251,191,36,0.35)' : i > 10 ? 'rgba(94,234,212,0.35)' : 'var(--bg-raised)'}
            stroke={i < 2 ? C.amber : i > 10 ? C.teal : C.line}
          />
        </g>
      ))}
      <Text x={62} y={120} s="sinks" size={9} fill={C.amber} />
      <Text x={465} y={120} s="recent window" size={9} fill={C.teal} />
      <Arrow x1={250} y1={82} x2={250} y2={150} color={C.rose} label="evicted (implicit retrieval decision)" />
      <Box x={130} y={160} w={140} h={40} stroke={C.rose} dashed />
      <Text x={200} y={178} s="compressed summary" size={9} fill={C.dim} />
      <Text x={200} y={192} s="(pooled keys / latent)" size={9} fill={C.faint} />
      <Box x={330} y={160} w={150} h={40} stroke={C.amber} />
      <Text x={405} y={178} s="quantized sink state" size={9} />
      <Text x={405} y={192} s="global context, ~0 cost" size={9} fill={C.faint} />
      <Text x={280} y={222} s="memory budget ⇄ retrieval quality" size={9} fill={C.faint} />
    </Frame>
  )
}

function RopeStretch() {
  return (
    <Frame title="Positional interpolation: trading resolution for reach on RoPE">
      <Text x={280} y={30} s="trained positions (rotation angles)" size={10} fill={C.dim} />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} x1={90 + i * 32} y1={50} x2={90 + i * 32} y2={80} stroke={C.teal} strokeWidth={2} />
      ))}
      <Text x={280} y={100} s="after ×3 stretch — interpolated into trained range" size={10} fill={C.dim} />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} x1={60 + i * 40} y1={120} x2={60 + i * 40} y2={150} stroke={i % 3 === 0 ? C.amber : C.blue} strokeWidth={2} opacity={i % 3 === 0 ? 1 : 0.55} />
      ))}
      <Text x={62} y={170} s="seen frequencies" size={9} fill={C.blue} anchor="start" />
      <Text x={62} y={184} s="compressed (resolution loss)" size={9} fill={C.faint} anchor="start" />
      <Text x={470} y={170} s="needle recall ⇅" size={9} fill={C.amber} anchor="end" />
      <Text x={470} y={184} s="context length ⇄" size={9} fill={C.faint} anchor="end" />
    </Frame>
  )
}

function SsmSelective() {
  return (
    <Frame title="Selective state-space recurrence: input-dependent retention in a fixed-size state">
      <Box x={200} y={80} w={160} h={70} stroke={C.teal} />
      <Text x={280} y={108} s="hidden state h" size={11} weight={600} />
      <Text x={280} y={128} s="(constant size)" size={9} fill={C.faint} />
      <Arrow x1={90} y1={70} x2={196} y2={95} color={C.blue} label="token xₜ" />
      <Arrow x1={90} y1={140} x2={196} y2={135} color={C.blue} label="token xₜ₊₁" />
      <Box x={60} y={45} w={70} h={34} stroke={C.blue} />
      <Text x={95} y={66} s="Δₜ, Bₜ, Cₜ" size={9} mono />
      <Text x={95} y={38} s="input selects" size={9} fill={C.dim} />
      <Text x={95} y={28} s="what to keep" size={9} fill={C.dim} />
      <Arrow x1={360} y1={115} x2={470} y2={115} color={C.dim} label="read out" />
      <Text x={430} y={100} s="recognition" size={9} fill={C.dim} />
      <path d="M 430 80 L 430 60 L 280 60" fill="none" stroke={C.teal} strokeWidth={1.2} markerEnd="url(#arr)" />
      <Text x={350} y={52} s="hₜ₊₁ = Ā(xₜ) hₜ + B̄(xₜ) xₜ" size={9} mono fill={C.dim} />
      <Text x={280} y={200} s="vs attention: memory O(1) instead of O(t) — selective forgetting is the feature" size={9} fill={C.faint} />
    </Frame>
  )
}

function HopfieldEnergy() {
  return (
    <Frame title="Modern Hopfield retrieval = one step of softmax attention on stored patterns">
      {Array.from({ length: 3 }, (_, r) =>
        Array.from({ length: 8 }, (_, cI) => (
          <rect key={r * 8 + cI} x={60 + cI * 16} y={50 + r * 16} width={13} height={13} rx={2} fill={(r + cI) % 2 ? C.teal : C.panel} stroke={C.line} opacity={0.9} />
        )),
      )}
      <Text x={128} y={115} s="stored patterns" size={9} fill={C.faint} />
      <Box x={60} y={140} w={120} h={22} stroke={C.rose} dashed rx={4} />
      <Text x={120} y={155} s="corrupted query" size={9} fill={C.rose} />
      <Arrow x1={185} y1={150} x2={280} y2={110} color={C.dim} label="β·(Xᵀx)" />
      <Box x={280} y={60} w={110} h={90} stroke={C.amber} />
      <Text x={335} y={95} s="softmax over" size={9} />
      <Text x={335} y={108} s="pattern overlaps" size={9} />
      <Text x={335} y={128} s="= attention step" size={9} fill={C.amber} />
      <Arrow x1={390} y1={105} x2={470} y2={105} color={C.green} label="retrieve" />
      <Text x={490} y={95} s="nearest" size={9} fill={C.green} />
      <Text x={490} y={107} s="pattern" size={9} fill={C.green} />
      <Text x={280} y={200} s="storage grows exponentially in dimension; converges in one step when patterns are separated" size={9} fill={C.faint} />
    </Frame>
  )
}

function RlhfPipeline() {
  return (
    <Frame title="The RLHF pipeline: demonstrations → comparison-trained reward → KL-constrained RL">
      <Box x={30} y={30} w={120} h={44} stroke={C.blue} />
      <Text x={90} y={50} s="1 · SFT" size={10} weight={600} />
      <Text x={90} y={64} s="demonstrations" size={9} fill={C.dim} />
      <Arrow x1={150} y1={52} x2={200} y2={52} />
      <Box x={200} y={30} w={130} h={44} stroke={C.amber} />
      <Text x={265} y={50} s="2 · reward model" size={10} weight={600} />
      <Text x={265} y={64} s="pairwise labels" size={9} fill={C.dim} />
      <Arrow x1={330} y1={52} x2={380} y2={52} />
      <Box x={380} y={30} w={130} h={44} stroke={C.green} />
      <Text x={445} y={50} s="3 · PPO" size={10} weight={600} />
      <Text x={445} y={64} s="vs reward + KL" size={9} fill={C.dim} />
      <path d="M 445 74 L 445 150 L 265 150 L 265 78" fill="none" stroke={C.rose} strokeWidth={1.2} strokeDasharray="4 3" markerEnd="url(#arr)" />
      <Text x={355} y={144} s="policy samples get re-scored — and exploits proxy gaps" size={9} fill={C.rose} />
      <Box x={130} y={175} w={330} h={34} fill="rgba(251,113,133,0.07)" stroke={C.rose} dashed />
      <Text x={295} y={190} s="failure mode: proxy reward ↑ while true objective ↓" size={9} fill={C.rose} />
      <Text x={295} y={203} s="(reward hacking grows with policy capacity)" size={9} fill={C.faint} />
    </Frame>
  )
}

function DpoCollapse() {
  return (
    <Frame title="DPO: the reward model collapses into the policy's own log-ratio">
      <Box x={40} y={60} w={140} h={60} stroke={C.amber} />
      <Text x={110} y={85} s="preference pairs" size={10} />
      <Text x={110} y={100} s="(chosen ≻ rejected)" size={9} fill={C.dim} />
      <Arrow x1={180} y1={80} x2={260} y2={60} color={C.amber} label="RLHF path" />
      <Arrow x1={180} y1={100} x2={260} y2={130} color={C.teal} label="DPO path" />
      <Box x={260} y={35} w={120} h={45} stroke={C.amber} dashed />
      <Text x={320} y={55} s="reward model r(x,y)" size={9} fill={C.dim} />
      <Text x={320} y={70} s="then RL" size={9} fill={C.dim} />
      <Box x={260} y={105} w={120} h={45} stroke={C.teal} />
      <Text x={320} y={125} s="β · log π/π_ref" size={9} mono />
      <Text x={320} y={140} s="one loss, no RL" size={9} fill={C.dim} />
      <Arrow x1={380} y1={57} x2={460} y2={80} color={C.amber} />
      <Arrow x1={380} y1={127} x2={460} y2={85} color={C.teal} />
      <Box x={460} y={55} w={70} h={55} stroke={C.green} />
      <Text x={495} y={80} s="aligned" size={10} />
      <Text x={495} y={95} s="policy" size={10} />
      <Text x={280} y={200} s="optimal reward under the KL objective is analytic — the intermediate model is redundant structure" size={9} fill={C.faint} />
    </Frame>
  )
}

function PreferenceLoop() {
  return (
    <Frame title="Learning rewards from human comparisons of trajectory segments">
      <Box x={40} y={90} w={90} h={50} stroke={C.blue} />
      <Text x={85} y={112} s="agent" size={10} />
      <Arrow x1={130} y1={105} x2={210} y2={80} color={C.dim} label="segments" />
      <Box x={210} y={55} w={90} h={50} stroke={C.line} />
      <Text x={255} y={78} s="clip A vs B" size={9} fill={C.dim} />
      <Arrow x1={300} y1={80} x2={370} y2={80} color={C.amber} label="human picks" />
      <Box x={370} y={55} w={100} h={50} stroke={C.amber} />
      <Text x={420} y={78} s="preference" size={9} />
      <Text x={420} y={92} s="(few hundred bits)" size={8} fill={C.faint} />
      <Arrow x1={420} y1={105} x2={420} y2={150} color={C.amber} />
      <Box x={330} y={150} w={140} h={40} stroke={C.green} />
      <Text x={400} y={168} s="reward model" size={10} />
      <Text x={400} y={182} s="Bradley–Terry fit" size={8} fill={C.faint} />
      <Arrow x1={330} y1={170} x2={130} y2={140} color={C.green} label="policy gradient against learned reward" />
    </Frame>
  )
}

function PpoClip() {
  return (
    <Frame title="PPO's clipped surrogate: gradient exists only inside the trust region">
      <line x1={60} y1={180} x2={500} y2={180} stroke={C.line} />
      <line x1={60} y1={30} x2={60} y2={180} stroke={C.line} />
      <Text x={280} y={200} s="probability ratio π/π_old" size={9} fill={C.faint} />
      <Text x={45} y={35} s="obj" size={9} fill={C.faint} />
      <line x1={200} y1={180} x2={200} y2={45} stroke={C.line} strokeDasharray="3 3" />
      <line x1={380} y1={180} x2={380} y2={45} stroke={C.line} strokeDasharray="3 3" />
      <Text x={200} y={195} s="1−ε" size={9} fill={C.dim} />
      <Text x={380} y={195} s="1+ε" size={9} fill={C.dim} />
      <line x1={80} y1={140} x2={200} y2={70} stroke={C.green} strokeWidth={2} />
      <line x1={200} y1={70} x2={380} y2={70} stroke={C.amber} strokeWidth={2} strokeDasharray="6 3" />
      <line x1={380} y1={70} x2={490} y2={70} stroke={C.rose} strokeWidth={2} />
      <Text x={140} y={60} s="gradient flows" size={9} fill={C.green} />
      <Text x={280} y={58} s="flat: no gradient outside trust region" size={9} fill={C.amber} />
      <Text x={450} y={90} s="clip-higher: widen only the +ε side to keep entropy alive" size={9} fill={C.violet} anchor="end" />
    </Frame>
  )
}

function GrpoGroup() {
  return (
    <Frame title="Group-relative baselines: the sample mean of a rollout group replaces the critic">
      <Box x={50} y={40} w={130} h={50} stroke={C.blue} />
      <Text x={115} y={62} s="prompt x" size={10} />
      <Text x={115} y={78} s="one group" size={9} fill={C.dim} />
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <Arrow x1={180} y1={55 + i * 12} x2={240} y2={45 + i * 32} color={C.dim} />
          <Box x={240} y={32 + i * 34} w={110} h={28} stroke={C.line} />
          <Text x={295} y={50 + i * 34} s={`rollout ${i + 1} · r=${(0.4 + i * 0.3).toFixed(1)}`} size={9} mono />
        </g>
      ))}
      <Box x={380} y={60} w={120} h={70} stroke={C.teal} />
      <Text x={440} y={85} s="baseline = mean" size={9} />
      <Text x={440} y={100} s="A_i = (r_i − μ)/σ" size={9} mono fill={C.teal} />
      <Text x={440} y={118} s="no critic network" size={9} fill={C.dim} />
      <Text x={280} y={200} s="estimator choice (mean / median / best-of-N / EMA) = the bias-variance dial of critic-free RL" size={9} fill={C.faint} />
    </Frame>
  )
}

function RewardHacking() {
  return (
    <Frame title="Over-optimisation: proxy reward climbs while the true objective peaks and falls">
      <line x1={60} y1={185} x2={520} y2={185} stroke={C.line} />
      <line x1={60} y1={20} x2={60} y2={185} stroke={C.line} />
      <polyline points="70,150 160,110 260,70 360,45 480,32" fill="none" stroke={C.amber} strokeWidth={2} />
      <polyline points="70,150 160,120 260,95 330,88 420,105 500,140" fill="none" stroke={C.teal} strokeWidth={2} />
      <circle cx={330} cy={88} r={4} fill={C.green} />
      <Text x={330} y={72} s="true objective peaks" size={9} fill={C.green} />
      <Text x={430} y={40} s="proxy reward" size={9} fill={C.amber} anchor="end" />
      <Text x={490} y={150} s="true objective" size={9} fill={C.teal} anchor="end" />
      <Text x={280} y={215} s="KL / policy capacity →" size={9} fill={C.faint} />
      <Text x={80} y={105} s="gap = exploitation of reward-model error" size={9} fill={C.rose} anchor="start" />
    </Frame>
  )
}

function VerifierTrace() {
  const steps = [0.9, 0.85, 0.3, 0.85, 0.8, 0.75]
  return (
    <Frame title="Process vs outcome supervision on one reasoning trace">
      {steps.map((v, i) => (
        <g key={i}>
          <rect x={60 + i * 72} y={60} width={62} height={46} rx={6} fill={`rgba(94,234,212,${v * 0.55 + 0.05})`} stroke={v < 0.5 ? C.rose : C.line} />
          <Text x={91 + i * 72} y={88} s={v < 0.5 ? 'flaw' : 'ok'} size={9} fill={v < 0.5 ? C.rose : C.dim} />
          <Text x={91 + i * 72} y={126} s={v.toFixed(2)} size={9} mono fill={C.dim} />
        </g>
      ))}
      <Text x={280} y={150} s="process reward model scores every step → dense signal, errors caught early" size={9} fill={C.teal} />
      <Box x={60} y={165} w={420} h={30} stroke={C.amber} dashed />
      <Text x={270} y={184} s="outcome-only: one scalar at the end — right answer, wrong reasoning passes" size={9} fill={C.amber} />
    </Frame>
  )
}

function CotCompute() {
  return (
    <Frame title="Chain-of-thought: intermediate tokens extend the serial compute budget">
      <Box x={50} y={40} w={120} h={50} stroke={C.blue} />
      <Text x={110} y={62} s="fixed compute" size={9} />
      <Text x={110} y={76} s="per token" size={9} />
      <Arrow x1={170} y1={65} x2={250} y2={65} />
      <Box x={250} y={40} w={120} h={50} stroke={C.amber} />
      <Text x={310} y={58} s="write intermediates" size={9} />
      <Text x={310} y={72} s="as tokens" size={9} />
      <Arrow x1={370} y1={65} x2={450} y2={65} />
      <Box x={450} y={40} w={70} h={50} stroke={C.green} />
      <Text x={485} y={62} s="answer" size={9} />
      <Text x={485} y={76} s="conditioned" size={8} fill={C.faint} />
      <path d="M 310 90 L 310 130 L 110 130 L 110 90" fill="none" stroke={C.amber} strokeDasharray="4 3" markerEnd="url(#arr)" />
      <Text x={210} y={145} s="each emitted step feeds the next forward pass — serial depth grows with the trace" size={9} fill={C.dim} />
      <Text x={280} y={200} s="faithfulness question: is the visible trace the computation actually used?" size={9} fill={C.rose} />
    </Frame>
  )
}

function WorldLoop() {
  return (
    <Frame title="The model-based RL loop: learn dynamics, train in imagination, act, repeat">
      <Box x={40} y={30} w={140} h={50} stroke={C.violet} />
      <Text x={110} y={52} s="world model" size={10} weight={600} />
      <Text x={110} y={68} s="latent T(z, a), reward" size={8} fill={C.dim} />
      <Arrow x1={110} y1={80} x2={110} y2={125} color={C.violet} label="imagined rollouts" />
      <Box x={40} y={125} w={140} h={50} stroke={C.blue} />
      <Text x={110} y={147} s="actor + critic" size={10} weight={600} />
      <Text x={110} y={163} s="trained on dreams" size={8} fill={C.dim} />
      <Arrow x1={180} y1={150} x2={260} y2={150} color={C.blue} label="policy" />
      <Box x={260} y={125} w={110} h={50} stroke={C.green} />
      <Text x={315} y={147} s="environment" size={10} />
      <Text x={315} y={163} s="real interaction" size={8} fill={C.faint} />
      <Arrow x1={315} y1={125} x2={315} y2={85} color={C.green} label="observations" />
      <Arrow x1={315} y1={60} x2={185} y2={55} color={C.green} />
      <Box x={420} y={120} w={100} h={60} stroke={C.amber} dashed />
      <Text x={470} y={145} s="model error" size={9} fill={C.amber} />
      <Text x={470} y={160} s="compounds ⇅" size={9} fill={C.amber} />
      <Text x={280} y={210} s="the horizon you can trust is set by 1-step/5-step transition error, not by architecture" size={9} fill={C.faint} />
    </Frame>
  )
}

function LatentRollout() {
  return (
    <Frame title="Latent rollout: predict future representations, never reconstruct pixels">
      <Box x={40} y={90} w={80} h={44} stroke={C.blue} />
      <Text x={80} y={116} s="obs oₜ" size={10} />
      <Arrow x1={120} y1={112} x2={170} y2={112} />
      <Box x={170} y={90} w={80} h={44} stroke={C.teal} />
      <Text x={210} y={110} s="encoder" size={10} />
      <Text x={210} y={124} s="zₜ" size={10} mono />
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <Arrow x1={250 + i * 70} y1={112} x2={300 + i * 70} y2={112} color={C.violet} />
          <Box x={300 + i * 70} y={90} w={50} h={44} stroke={C.violet} />
          <Text x={325 + i * 70} y={110} s={`z+${i + 1}`} size={9} mono />
          <Text x={325 + i * 70} y={124} s={`a+${i + 1}`} size={8} fill={C.faint} mono />
        </g>
      ))}
      <Arrow x1={80} y1={134} x2={80} y2={175} color={C.dim} dashed />
      <Box x={40} y={175} w={110} h={30} stroke={C.rose} dashed />
      <Text x={95} y={194} s="pixel decoder" size={9} fill={C.rose} />
      <Text x={95} y={186} s="(optional / absent)" size={7} fill={C.faint} />
      <Text x={400} y={185} s="loss: predict zₜ₊₁ in embedding space" size={9} fill={C.violet} anchor="end" />
      <Text x={400} y={200} s="compactness = no generative overhead" size={9} fill={C.faint} anchor="end" />
    </Frame>
  )
}

function PlanningTree() {
  return (
    <Frame title="Search in imagination: tree search over a learned transition model">
      <circle cx={80} cy={115} r={12} fill="rgba(94,234,212,0.3)" stroke={C.teal} />
      <Text x={80} y={119} s="z₀" size={9} mono />
      {[
        [150, 70],
        [150, 115],
        [150, 160],
      ].map(([x, y], i) => (
        <g key={i}>
          <Arrow x1={92} y1={112} x2={x - 10} y2={y} color={C.dim} />
          <circle cx={x} cy={y} r={9} fill="rgba(167,139,250,0.25)" stroke={C.violet} />
          <Text x={x} y={y + 3} s={`z${i + 1}`} size={7} mono />
        </g>
      ))}
      {[
        [230, 50],
        [230, 90],
        [230, 130],
        [230, 170],
      ].map(([x, y], i) => (
        <g key={i}>
          <Arrow x1={159} y1={[70, 115, 160][Math.floor(i / 2)]} x2={x - 9} y2={y} color={C.faint} />
          <circle cx={x} cy={y} r={8} fill="rgba(167,139,250,0.15)" stroke={C.violet} strokeDasharray="2 2" />
        </g>
      ))}
      <polyline points="80,115 150,70 230,50" fill="none" stroke={C.amber} strokeWidth={2} />
      <Text x={300} y={52} s="best imagined trajectory" size={9} fill={C.amber} anchor="start" />
      <Box x={380} y={80} w={140} h={70} stroke={C.blue} />
      <Text x={450} y={105} s="value back-up:" size={9} fill={C.dim} />
      <Text x={450} y={122} s="V ≈ r + γ V(T(z,a))" size={9} mono fill={C.blue} />
      <Text x={450} y={140} s="guides the search" size={9} fill={C.dim} />
      <Text x={280} y={210} s="all nodes are latents — the cost of a branch is one transition-head call, not one environment step" size={9} fill={C.faint} />
    </Frame>
  )
}

function DtSequence() {
  return (
    <Frame title="Decision Transformer: reward as a conditioning token in a sequence model">
      {['R̂=80', 's₁', 'a₁', 'R̂=70', 's₂', 'a₂', 'R̂=60', 's₃', '?'].map((t, i) => (
        <g key={i}>
          <Box x={35 + i * 58} y={90} w={52} h={34} stroke={t.startsWith('R̂') ? C.amber : t === '?' ? C.green : C.blue} />
          <Text x={61 + i * 58} y={111} s={t} size={9} mono />
        </g>
      ))}
      <Arrow x1={525} y1={107} x2={555} y2={107} color={C.green} />
      <Text x={280} y={70} s="trajectory = one sequence; desired return is an input, not an objective" size={9} fill={C.dim} />
      <Text x={280} y={160} s="no policy gradient, no Q-learning — next-token prediction over (return, state, action)" size={9} fill={C.faint} />
    </Frame>
  )
}

function MoeRoute() {
  return (
    <Frame title="Mixture-of-experts: a learned router allocates each token to sparse experts">
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i}>
          <Box x={40} y={35 + i * 32} w={70} h={26} stroke={C.blue} />
          <Text x={75} y={52 + i * 32} s={`tok ${i + 1}`} size={8} mono />
        </g>
      ))}
      <Box x={170} y={60} w={90} h={90} stroke={C.amber} />
      <Text x={215} y={100} s="router" size={10} weight={600} />
      <Text x={215} y={118} s="top-k gate" size={8} fill={C.dim} />
      {Array.from({ length: 5 }, (_, i) => {
        const active = [0, 1, 3]
        return (
          <g key={i}>
            <Arrow x1={260} y1={70 + i * 20} x2={340} y2={45 + i * 30} color={active.includes(i) ? C.teal : C.line} dashed={!active.includes(i)} />
            <Box x={340} y={30 + i * 30} w={90} h={26} stroke={active.includes(i) ? C.teal : C.line} fill={active.includes(i) ? 'rgba(94,234,212,0.12)' : C.panel} />
            <Text x={385} y={47 + i * 30} s={`E${i + 1}`} size={9} mono fill={active.includes(i) ? C.teal : C.faint} />
          </g>
        )
      })}
      <Text x={470} y={200} s="load balance: aux loss vs Sinkhorn vs bias control" size={9} fill={C.faint} anchor="end" />
    </Frame>
  )
}

function ResidualStreamD() {
  return (
    <Frame title="Multiple residual streams with learned, constrained mixing">
      {Array.from({ length: 3 }, (_, s) => (
        <line key={s} x1={60} y1={70 + s * 45} x2={500} y2={70 + s * 45} stroke={[C.teal, C.blue, C.violet][s]} strokeWidth={2.4} opacity={0.8} />
      ))}
      {[130, 250, 370].map((x, li) => (
        <g key={li}>
          {Array.from({ length: 3 }, (_, s) =>
            Array.from({ length: 3 }, (_, t) => (
              <path
                key={`${li}-${s}-${t}`}
                d={`M ${x - 30} ${70 + s * 45} Q ${x} ${92.5 + ((s + t) % 3) * 45} ${x + 30} ${70 + t * 45}`}
                fill="none"
                stroke={[C.teal, C.blue, C.violet][t]}
                strokeWidth={0.9}
                opacity={0.5}
              />
            )),
          )}
          <Box x={x - 14} y={48} w={28} h={120} stroke={C.line} fill="rgba(23,28,39,0.7)" />
          <Text x={x} y={44} s={`layer ${li + 1}`} size={8} fill={C.faint} />
        </g>
      ))}
      <Text x={280} y={212} s="mixing weights live on a manifold (doubly-stochastic / orthogonal) so norms stay sane" size={9} fill={C.faint} />
    </Frame>
  )
}

function SaeUnmix() {
  return (
    <Frame title="Superposition and un-mixing: more true features than dimensions">
      <circle cx={130} cy={105} r={55} fill="none" stroke={C.line} />
      {[
        [130, 60],
        [170, 85],
        [95, 130],
        [160, 145],
      ].map(([x, y], i) => (
        <g key={i}>
          <line x1={130} y1={105} x2={x} y2={y} stroke={C.amber} strokeWidth={1.6} />
          <circle cx={x} cy={y} r={4} fill={C.amber} />
        </g>
      ))}
      <Text x={130} y={185} s="d=2 space, f=4 features (near-orthogonal, interfering)" size={9} fill={C.faint} />
      <Arrow x1={210} y1={105} x2={280} y2={105} color={C.dim} label="SAE" />
      <Box x={280} y={45} w={120} h={120} stroke={C.teal} />
      <Text x={340} y={70} s="dictionary" size={9} />
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <rect x={300} y={85 + i * 18} width={80} height={13} rx={3} fill="rgba(94,234,212,0.25)" stroke={C.teal} strokeDasharray={i > 2 ? '3 2' : undefined} />
          <Text x={340} y={95 + i * 18} s={`feat ${i + 1}`} size={8} mono fill={C.dim} />
        </g>
      ))}
      <Arrow x1={400} y1={105} x2={460} y2={105} color={C.dim} />
      <Text x={500} y={100} s="sparse" size={9} fill={C.teal} />
      <Text x={500} y={112} s="code" size={9} fill={C.teal} />
      <Text x={340} y={195} s="dictionary too small → impure atoms; identifiability varies by seed" size={9} fill={C.faint} />
    </Frame>
  )
}

function OptimizerLandscape() {
  return (
    <Frame title="Anisotropic loss: why update rules matter more than learning rates">
      <ellipse cx={330} cy={110} rx={150} ry={30} fill="none" stroke={C.line} />
      <ellipse cx={330} cy={110} rx={90} ry={18} fill="none" stroke={C.line} />
      <ellipse cx={330} cy={110} rx={35} ry={7} fill="none" stroke={C.teal} />
      <polyline points="80,60 120,120 160,125 200,118 240,115 300,112" fill="none" stroke={C.rose} strokeWidth={1.6} strokeDasharray="4 2" />
      <Text x={110} y={50} s="SGD zig-zags" size={9} fill={C.rose} />
      <polyline points="100,170 180,140 260,120 330,111" fill="none" stroke={C.teal} strokeWidth={1.6} />
      <Text x={200} y={185} s="orthogonalised (Muon-style) steps" size={9} fill={C.teal} />
      <Text x={280} y={220} s="curvature ratio 80:1 — balanced updates across singular directions" size={9} fill={C.faint} />
    </Frame>
  )
}

function LrSchedule() {
  return (
    <Frame title="Warmup–stable–decay: the schedule as a sharpness instrument">
      <line x1={50} y1={160} x2={510} y2={160} stroke={C.line} />
      <line x1={50} y1={30} x2={50} y2={160} stroke={C.line} />
      <polyline points="50,150 90,50 300,50 380,140 500,150" fill="none" stroke={C.teal} strokeWidth={2} />
      <line x1={90} y1={40} x2={90} y2={165} stroke={C.line} strokeDasharray="3 3" />
      <line x1={300} y1={40} x2={300} y2={165} stroke={C.line} strokeDasharray="3 3" />
      <Text x={70} y={180} s="warmup" size={9} fill={C.dim} />
      <Text x={195} y={180} s="stable (checkpoints usable)" size={9} fill={C.teal} />
      <Text x={430} y={180} s="decay" size={9} fill={C.amber} />
      <Text x={430} y={70} s="sharpness climbs during" size={9} fill={C.amber} anchor="end" />
      <Text x={430} y={84} s="stable phase; decay relocates" size={9} fill={C.amber} anchor="end" />
      <Text x={430} y={98} s="to flatter minima" size={9} fill={C.amber} anchor="end" />
    </Frame>
  )
}

function ScalingCurve() {
  return (
    <Frame title="Power laws: loss vs compute, and the allocation optimum">
      <line x1={60} y1={180} x2={520} y2={180} stroke={C.line} />
      <line x1={60} y1={25} x2={60} y2={180} stroke={C.line} />
      {[1, 2, 4, 8, 16].map((_p, i) => (
        <g key={i}>
          <line x1={60 + i * 90} y1={180} x2={60 + i * 90} y2={176} stroke={C.line} />
          <Text x={60 + i * 90} y={195} s={`1e${18 + i * 2}`} size={8} fill={C.faint} />
        </g>
      ))}
      <polyline points="60,60 150,80 240,100 330,118 420,132 510,143" fill="none" stroke={C.teal} strokeWidth={2} />
      <polyline points="60,40 150,70 240,98 330,122 420,140 510,152" fill="none" stroke={C.amber} strokeWidth={2} strokeDasharray="5 3" />
      <Text x={400} y={120} s="too few tokens" size={9} fill={C.amber} anchor="end" />
      <Text x={500} y={140} s="balanced" size={9} fill={C.teal} anchor="end" />
      <Text x={280} y={215} s="log compute → (params and tokens should grow in a fixed ratio)" size={9} fill={C.faint} />
    </Frame>
  )
}

function DiffusionChain() {
  return (
    <Frame title="Diffusion: a fixed forward noising chain, learned in reverse">
      {Array.from({ length: 6 }, (_, i) => {
        const spread = 4 + i * 9
        const cx = 70 + i * 82
        const pts = Array.from({ length: 7 }, (_, k) => {
          const a = (k / 7) * Math.PI * 2
          return `${cx + Math.cos(a) * spread * 0.8},${115 + Math.sin(a) * spread * 0.45}`
        }).join(' ')
        return <polygon key={i} points={pts} fill={i < 2 ? 'rgba(94,234,212,0.4)' : i < 4 ? 'rgba(125,211,252,0.25)' : 'rgba(167,139,250,0.2)'} stroke={C.line} opacity={0.8} />
      })}
      <Arrow x1={520} y1={150} x2={70} y2={150} color={C.rose} dashed label="learned reverse: predict the noise, denoise step by step" />
      <Text x={70} y={105} s="data" size={9} fill={C.teal} anchor="start" />
      <Text x={500} y={100} s="noise" size={9} fill={C.violet} />
      <Text x={280} y={205} s="same machinery denoises value estimates (latent reward diffusion) — sparse rewards in, calibrated distributions out" size={9} fill={C.faint} />
    </Frame>
  )
}

function EnergyLandscape() {
  return (
    <Frame title="Classifier logits are an energy landscape: free energy reads OOD-ness">
      <path
        d="M 60 170 C 130 80 180 80 230 130 C 270 165 300 60 350 55 C 400 55 430 140 510 160"
        fill="none"
        stroke={C.teal}
        strokeWidth={2}
      />
      {[130, 350].map((x, i) => (
        <g key={i}>
          <circle cx={x} cy={i === 0 ? 95 : 55} r={5} fill={C.green} />
          <Text x={x} y={i === 0 ? 70 : 40} s={`class ${i + 1}`} size={9} fill={C.green} />
        </g>
      ))}
      <circle cx={470} cy={150} r={5} fill={C.rose} />
      <Text x={470} y={135} s="OOD: high energy" size={9} fill={C.rose} />
      <Text x={280} y={200} s="E(x) = −log Σ_y exp(logit_y) — lower = more in-distribution; beats softmax confidence" size={9} fill={C.faint} />
    </Frame>
  )
}

function TokenizerSplit() {
  return (
    <Frame title="Tokenization decides the encoding: merges, fertility, and digit boundaries">
      <Text x={60} y={45} s="'unbelievable' →" size={10} mono fill={C.dim} anchor="start" />
      {['un', 'believ', 'able'].map((t, i) => (
        <g key={i}>
          <Box x={195 + i * 90} y={30} w={80} h={26} stroke={C.teal} />
          <Text x={235 + i * 90} y={47} s={t} size={9} mono />
        </g>
      ))}
      <Text x={60} y={95} s="digit split 3:" size={10} mono fill={C.dim} anchor="start" />
      {['247', '+', '381'].map((t, i) => (
        <g key={i}>
          <Box x={170 + i * 70} y={80} w={60} h={26} stroke={C.amber} />
          <Text x={200 + i * 70} y={97} s={t} size={9} mono />
        </g>
      ))}
      <Arrow x1={330} y1={93} x2={380} y2={93} color={C.rose} label="carry crosses the boundary" />
      <Text x={280} y={150} s="fertility: tokens/word per language — vocabulary overlap is a transfer resource" size={9} fill={C.faint} />
      <Text x={280} y={175} s="a share of 'reasoning failure' is encoding failure" size={9} fill={C.rose} />
    </Frame>
  )
}

function DistillLoop() {
  return (
    <Frame title="Recursive distillation: generate → filter → train on your own filtered outputs">
      <Box x={40} y={70} w={100} h={46} stroke={C.blue} />
      <Text x={90} y={90} s="model vₙ" size={10} />
      <Arrow x1={140} y1={85} x2={210} y2={70} color={C.blue} label="samples" />
      <Box x={210} y={45} w={110} h={50} stroke={C.amber} />
      <Text x={265} y={66} s="verification" size={9} />
      <Text x={265} y={80} s="filter (on/off?)" size={9} fill={C.dim} />
      <Arrow x1={320} y1={70} x2={390} y2={85} color={C.amber} label="kept" />
      <Box x={390} y={60} w={110} h={46} stroke={C.green} />
      <Text x={445} y={80} s="train vₙ₊₁" size={10} />
      <Text x={445} y={96} s="on kept set" size={8} fill={C.faint} />
      <path d="M 445 106 L 445 160 L 90 160 L 90 116" fill="none" stroke={C.violet} strokeWidth={1.2} markerEnd="url(#arr)" />
      <Text x={265} y={178} s="with filter: improves · without: collapses onto one mode" size={9} fill={C.rose} />
    </Frame>
  )
}

function TaskVector() {
  return (
    <Frame title="Weight-space arithmetic: fine-tuning deltas as composable vectors">
      <circle cx={110} cy={110} r={7} fill={C.teal} />
      <Text x={110} y={135} s="base W" size={9} fill={C.dim} />
      <Arrow x1={117} y1={105} x2={200} y2={60} color={C.blue} label="+ΔA (skill A)" />
      <Arrow x1={117} y1={110} x2={200} y2={130} color={C.violet} label="+ΔB (skill B)" />
      <circle cx={205} cy={57} r={6} fill={C.blue} />
      <circle cx={205} cy={133} r={6} fill={C.violet} />
      <Arrow x1={210} y1={60} x2={300} y2={90} color={C.blue} />
      <Arrow x1={210} y1={130} x2={300} y2={95} color={C.violet} />
      <circle cx={305} cy={93} r={7} fill={C.amber} />
      <Text x={305} y={120} s="W + ΔA + ΔB" size={9} fill={C.amber} />
      <Text x={305} y={134} s="zero-shot compose" size={8} fill={C.faint} />
      <Text x={430} y={80} s="interference when" size={9} fill={C.rose} anchor="end" />
      <Text x={430} y={94} s="skills share subspace" size={9} fill={C.rose} anchor="end" />
      <Text x={280} y={200} s="LoRA: the same low-rank logic makes adaptation cheap and hot-swappable" size={9} fill={C.faint} />
    </Frame>
  )
}

function PositionU() {
  return (
    <Frame title="Primacy + recency: attention mass over prompt position is U-shaped">
      <line x1={50} y1={160} x2={510} y2={160} stroke={C.line} />
      {Array.from({ length: 24 }, (_, i) => {
        const f = i / 23
        const v = Math.exp(-f * 5) * 0.5 + Math.exp(-(1 - f) * 3.5) * 0.5 + 0.06
        const isInstr = i === 12
        return (
          <rect key={i} x={50 + i * 19} y={160 - v * 130} width={16} height={v * 130} rx={2} fill={isInstr ? C.amber : C.blue} opacity={isInstr ? 1 : 0.55} />
        )
      })}
      <Text x={70} y={180} s="start" size={9} fill={C.faint} />
      <Text x={490} y={180} s="end" size={9} fill={C.faint} />
      <Text x={310} y={120} s="instruction here → compliance drops" size={9} fill={C.amber} />
      <Text x={280} y={210} s="position is an uncontrolled variable in most capability measurements" size={9} fill={C.faint} />
    </Frame>
  )
}

function ReversalPairs() {
  return (
    <Frame title="The reversal curse: directional storage breaks symmetric recall">
      <Box x={50} y={50} w={120} h={40} stroke={C.teal} />
      <Text x={110} y={68} s="train: A→B" size={10} mono />
      <Text x={110} y={82} s="next-token objective" size={8} fill={C.faint} />
      <Arrow x1={170} y1={70} x2={280} y2={70} color={C.teal} />
      <Box x={280} y={50} w={120} h={40} stroke={C.green} />
      <Text x={340} y={74} s="probe 'A is ?'" size={9} mono fill={C.green} />
      <Text x={340} y={86} s="→ high acc" size={9} fill={C.green} />
      <Arrow x1={280} y1={110} x2={170} y2={110} color={C.rose} dashed label="?" />
      <Box x={50} y={90} w={120} h={40} stroke={C.rose} dashed />
      <Text x={110} y={110} s="probe 'B is ?'" size={9} mono fill={C.rose} />
      <Text x={110} y={124} s="→ near chance" size={9} fill={C.rose} />
      <Text x={280} y={170} s="knowledge is stored forward-chaining, not as a symmetric relational database" size={9} fill={C.faint} />
      <Text x={280} y={195} s="bidirectional (encoder-style) training largely repairs it" size={9} fill={C.teal} />
    </Frame>
  )
}

function ContrastiveTowers() {
  return (
    <Frame title="Contrastive alignment: paired embeddings pulled together, others pushed apart">
      <Box x={50} y={40} w={130} h={60} stroke={C.blue} />
      <Text x={115} y={66} s="image encoder" size={10} />
      <Text x={115} y={82} s="400M pairs" size={8} fill={C.faint} />
      <Box x={50} y={120} w={130} h={60} stroke={C.violet} />
      <Text x={115} y={146} s="text encoder" size={10} />
      <Text x={115} y={162} s="captions" size={8} fill={C.faint} />
      <Arrow x1={180} y1={70} x2={280} y2={85} color={C.blue} />
      <Arrow x1={180} y1={150} x2={280} y2={115} color={C.violet} />
      <Box x={280} y={60} w={130} h={90} stroke={C.teal} />
      <Text x={345} y={85} s="shared space" size={9} />
      <line x1={300} y1={120} x2={385} y2={100} stroke={C.teal} strokeWidth={2} />
      <circle cx={300} cy={120} r={4} fill={C.blue} />
      <circle cx={385} cy={100} r={4} fill={C.violet} />
      <line x1={300} y1={70} x2={385} y2={135} stroke={C.rose} strokeWidth={1.2} strokeDasharray="4 3" />
      <Text x={345} y={145} s="pull pairs, push batch" size={8} fill={C.dim} />
      <Arrow x1={410} y1={105} x2={470} y2={105} color={C.green} label="cos" />
      <Text x={500} y={95} s="zero-shot" size={9} fill={C.green} />
      <Text x={500} y={108} s="classes" size={9} fill={C.green} />
      <Text x={280} y={205} s="the same objective, applied to states and goals, pretrains value geometry" size={9} fill={C.faint} />
    </Frame>
  )
}

function GrokkingCurveD() {
  return (
    <Frame title="Grokking: the generalisation phase transition arrives long after memorisation">
      <line x1={60} y1={175} x2={520} y2={175} stroke={C.line} />
      <line x1={60} y1={30} x2={60} y2={175} stroke={C.line} />
      <polyline points="70,60 150,42 260,40 400,40 500,40" fill="none" stroke={C.amber} strokeWidth={2} />
      <polyline points="70,168 300,166 340,60 500,42" fill="none" stroke={C.teal} strokeWidth={2} />
      <line x1={340} y1={40} x2={340} y2={175} stroke={C.green} strokeDasharray="4 3" />
      <Text x={345} y={52} s="transition" size={9} fill={C.green} />
      <Text x={200} y={60} s="train: memorised instantly" size={9} fill={C.amber} />
      <Text x={150} y={150} s="test: chance for ~10⁴ steps" size={9} fill={C.teal} />
      <Text x={470} y={80} s="weight decay drives" size={9} fill={C.dim} anchor="end" />
      <Text x={470} y={94} s="circuit simplification" size={9} fill={C.dim} anchor="end" />
      <Text x={280} y={215} s="log steps → (stop at the plateau and you keep the memoriser)" size={9} fill={C.faint} />
    </Frame>
  )
}

function AdaptiveRoute() {
  return (
    <Frame title="Adaptive compute: route tokens around layers; exit early when decided">
      {Array.from({ length: 4 }, (_, l) => (
        <g key={l}>
          <line x1={60} y1={45 + l * 45} x2={500} y2={45 + l * 45} stroke={C.line} strokeWidth={6} strokeLinecap="round" opacity={0.4} />
          {Array.from({ length: 12 }, (_, i) => {
            const on = (i + l) % 3 !== 0
            return <circle key={i} cx={70 + i * 38} cy={45 + l * 45} r={7} fill={on ? 'rgba(94,234,212,0.7)' : 'var(--bg-raised)'} stroke={on ? C.teal : C.line} />
          })}
          <Text x={530} y={49 + l * 45} s={`L${l + 1}`} size={9} fill={C.faint} anchor="end" />
        </g>
      ))}
      <Text x={60} y={215} s="● computed   ○ skipped via residual — capacity k per layer, confidence-gated early exit" size={9} fill={C.faint} anchor="start" />
    </Frame>
  )
}

function ValueDistributionD() {
  return (
    <Frame title="Scalar vs distributional critics: keep the return distribution">
      <line x1={60} y1={170} x2={520} y2={170} stroke={C.line} />
      {[
        { cx: 200, sd: 40, color: C.blue, label: 'safe arm' },
        { cx: 380, sd: 90, color: C.amber, label: 'risky arm' },
      ].map((g, i) => (
        <g key={i}>
          <path d={`M ${g.cx - g.sd} 170 Q ${g.cx} ${60} ${g.cx + g.sd} 170`} fill={`${g.color}22`} stroke={g.color} strokeWidth={1.6} />
          <Text x={g.cx} y={185} s={g.label} size={9} fill={g.color} />
        </g>
      ))}
      <line x1={380} y1={60} x2={380} y2={170} stroke={C.amber} strokeDasharray="3 3" />
      <Text x={380} y={50} s="same mean, worse tail" size={9} fill={C.amber} />
      <line x1={300} y1={110} x2={300} y2={170} stroke={C.rose} strokeWidth={1.4} />
      <Text x={300} y={100} s="τ-quantile picks here" size={9} fill={C.rose} />
      <Text x={280} y={215} s="selection by lower quantile = risk-sensitive decisions; scalar critics are lottery tickets" size={9} fill={C.faint} />
    </Frame>
  )
}

function CreditHierarchy() {
  return (
    <Frame title="Hierarchical credit: separate what the plan did from what the token did">
      <Box x={50} y={50} w={440} h={40} stroke={C.violet} />
      <Text x={270} y={74} s="option level: sub-goal 'open door' → advantage over whole option" size={9} fill={C.violet} />
      {Array.from({ length: 7 }, (_, i) => (
        <g key={i}>
          <Box x={60 + i * 62} y={115} w={54} h={32} stroke={C.blue} />
          <Text x={87 + i * 62} y={135} s={`a${i + 1}`} size={9} mono fill={C.dim} />
          <Arrow x1={87 + i * 62} y1={90} x2={87 + i * 62} y2={112} color={C.faint} dashed />
        </g>
      ))}
      <Text x={280} y={170} s="primitive level: advantage over tokens within the option" size={9} fill={C.blue} />
      <Box x={110} y={185} w={110} h={26} stroke={C.rose} />
      <Text x={165} y={202} s="pivotal token ↑" size={8} fill={C.rose} />
      <Text x={280} y={222} s="each level's gradient reflects only the consequences it controls" size={9} fill={C.faint} />
    </Frame>
  )
}

function LossSpike() {
  return (
    <Frame title="Loss spikes as embedding-norm catastrophe">
      <line x1={50} y1={150} x2={510} y2={150} stroke={C.line} />
      <polyline points="60,90 140,85 220,88 300,84 360,40 380,130 450,86 500,84" fill="none" stroke={C.teal} strokeWidth={1.8} />
      <circle cx={370} cy={40} r={5} fill={C.rose} />
      <Text x={370} y={30} s="spike" size={9} fill={C.rose} />
      <line x1={60} y1={195} x2={510} y2={195} stroke={C.line} />
      <polyline points="60,185 300,178 355,170 380,150 500,130" fill="none" stroke={C.amber} strokeWidth={1.6} />
      <Text x={505} y={128} s="‖embedding‖" size={9} fill={C.amber} anchor="end" />
      <Text x={430} y={60} s="norm crosses instability" size={9} fill={C.rose} anchor="end" />
      <Text x={430} y={74} s="threshold → logit blow-up" size={9} fill={C.rose} anchor="end" />
      <Text x={280} y={222} s="monitor the norm, constrain its growth — spikes become predictable" size={9} fill={C.faint} />
    </Frame>
  )
}

function Speculation() {
  return (
    <Frame title="Self-speculation: shallow heads draft, full depth verifies only uncertainty">
      {Array.from({ length: 8 }, (_, i) => {
        const conf = [0.9, 0.95, 0.4, 0.85, 0.92, 0.35, 0.88, 0.6][i]
        const accepted = conf > 0.7
        return (
          <g key={i}>
            <Box x={50 + i * 58} y={70} w={50} h={50} stroke={accepted ? C.teal : C.rose} fill={accepted ? 'rgba(94,234,212,0.1)' : C.panel} />
            <Text x={75 + i * 58} y={92} s={`t${i + 1}`} size={9} mono />
            <Text x={75 + i * 58} y={108} s={conf.toFixed(2)} size={8} fill={accepted ? C.teal : C.rose} mono />
            <Text x={75 + i * 58} y={135} s={accepted ? 'shallow' : 'full'} size={7} fill={accepted ? C.dim : C.rose} />
          </g>
        )
      })}
      <Text x={280} y={175} s="draft-then-verify: full-depth compute goes only where the shallow head is unsure" size={9} fill={C.dim} />
      <Text x={280} y={205} s="same signal, training-side: entropy decides how many rollouts a prompt deserves" size={9} fill={C.faint} />
    </Frame>
  )
}

function Contamination() {
  return (
    <Frame title="Perplexity asymmetry: memorised items are order-sensitive, competence is not">
      {[
        { label: 'contaminated item', exact: 0.95, perturbed: 0.9, color: C.rose },
        { label: 'genuinely known', exact: 0.7, perturbed: 0.68, color: C.teal },
      ].map((g, i) => (
        <g key={i}>
          <Box x={60} y={50 + i * 70} w={130} h={40} stroke={g.color} />
          <Text x={125} y={68 + i * 70} s={g.label} size={9} fill={g.color} />
          <Box x={230} y={50 + i * 70} w={110} h={40} stroke={C.line} />
          <Text x={285} y={68 + i * 70} s={`exact PPL ↓↓ ${g.exact}`} size={8} mono />
          <Text x={285} y={82 + i * 70} s={`perturbed PPL ${g.perturbed}`} size={8} mono fill={C.dim} />
          <Text x={380} y={68 + i * 70} s={i === 0 ? 'asymmetry ↑ → flag' : 'asymmetry ≈ 0 → keep'} size={9} fill={i === 0 ? C.rose : C.green} anchor="start" />
        </g>
      ))}
      <Text x={280} y={210} s="memorisation is order-sensitive; language competence generalises across paraphrase" size={9} fill={C.faint} />
    </Frame>
  )
}

function ValuePretrain() {
  return (
    <Frame title="Contrastive value pretraining: geometry first, critic second">
      {[
        { x: 100, y: 70, g: 'goal A' },
        { x: 150, y: 120, g: 'goal A' },
        { x: 120, y: 95, g: 'goal A' },
        { x: 380, y: 70, g: 'goal B' },
        { x: 420, y: 115, g: 'goal B' },
        { x: 395, y: 90, g: 'goal B' },
      ].map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={6} fill={p.g === 'goal A' ? 'rgba(94,234,212,0.6)' : 'rgba(167,139,250,0.6)'} stroke={C.line} />
        </g>
      ))}
      <Text x={140} y={160} s="states leading to goal A" size={9} fill={C.teal} />
      <Text x={400} y={160} s="states leading to goal B" size={9} fill={C.violet} />
      <Arrow x1={230} y1={105} x2={330} y2={105} color={C.amber} label="contrastive pull/push" bend={0} />
      <Text x={280} y={55} s="InfoNCE on (state → future / goal) pairs" size={9} fill={C.dim} />
      <Box x={470} y={70} w={60} h={70} stroke={C.green} />
      <Text x={500} y={100} s="critic" size={9} />
      <Text x={500} y={115} s="head" size={9} />
      <Text x={280} y={205} s="value estimates inherit outcome-aware geometry → few interactions needed" size={9} fill={C.faint} />
    </Frame>
  )
}

function Overthinking() {
  return (
    <Frame title="Overthinking: the answer distribution stabilises while generation continues">
      <line x1={50} y1={150} x2={510} y2={150} stroke={C.line} />
      {Array.from({ length: 10 }, (_, i) => {
        const t = i / 9
        const stability = 1 - Math.exp(-t * 5)
        const useful = t < 0.45
        return (
          <g key={i}>
            <rect x={60 + i * 44} y={150 - stability * 110} width={34} height={stability * 110} rx={3} fill={useful ? 'rgba(94,234,212,0.55)' : 'rgba(251,113,133,0.35)'} stroke={C.line} />
            <Text x={77 + i * 44} y={165} s={useful ? 'useful' : 'waste'} size={7} fill={useful ? C.teal : C.rose} />
          </g>
        )
      })}
      <Text x={280} y={195} s="x = reasoning tokens → answer distribution (stability)" size={9} fill={C.faint} />
      <Text x={280} y={215} s="a stop policy on the marginal value of the next token is the whole game" size={9} fill={C.dim} />
    </Frame>
  )
}

function Steering() {
  return (
    <Frame title="Steering vectors and cross-architecture transfer via anchor alignment">
      <Box x={50} y={50} w={120} h={110} stroke={C.blue} />
      <Text x={110} y={70} s="model A" size={10} />
      <line x1={80} y1={130} x2={140} y2={90} stroke={C.amber} strokeWidth={2} markerEnd="url(#arr)" />
      <Text x={105} y={150} s="steering dir v" size={8} fill={C.amber} />
      <Box x={380} y={50} w={120} h={110} stroke={C.violet} />
      <Text x={440} y={70} s="model B" size={10} />
      <line x1={410} y1={135} x2={470} y2={95} stroke={C.amber} strokeWidth={2} strokeDasharray="5 3" />
      <Text x={440} y={115} s="transferred v′" size={8} fill={C.amber} />
      <circle cx={255} cy={105} r={10} stroke={C.green} fill="none" />
      <Text x={255} y={130} s="anchors" size={8} fill={C.green} />
      <Arrow x1={175} y1={105} x2={243} y2={105} color={C.dim} />
      <Arrow x1={267} y1={105} x2={375} y2={105} color={C.dim} label="align via shared concepts" />
      <Text x={280} y={200} s="if directions survive the mapping, features are architecture-independent" size={9} fill={C.faint} />
    </Frame>
  )
}

function Curriculum() {
  return (
    <Frame title="Annealing window: the data seen last is learned best">
      <line x1={50} y1={150} x2={510} y2={150} stroke={C.line} />
      {Array.from({ length: 10 }, (_, i) => {
        const retain = i < 7 ? 0.5 + i * 0.02 : 0.5 + (i - 6) * 0.08
        return (
          <rect key={i} x={60 + i * 44} y={150 - retain * 100} width={34} height={retain * 100} rx={3} fill={i >= 7 ? 'rgba(251,191,36,0.5)' : 'rgba(94,234,212,0.3)'} stroke={C.line} />
        )
      })}
      <Text x={420} y={170} s="LR-annealing window" size={9} fill={C.amber} anchor="end" />
      <Text x={280} y={200} s="data mixture in the final decay phase disproportionately shapes retained capability" size={9} fill={C.faint} />
    </Frame>
  )
}

export const diagramRegistry: Record<string, ComponentType> = {
  'program-loop': ProgramLoop,
  'transformer-block': TransformerBlock,
  'attention-flow': AttentionFlow,
  'kv-cache': KvCache,
  'rope-stretch': RopeStretch,
  'ssm-selective': SsmSelective,
  'hopfield-energy': HopfieldEnergy,
  'rlhf-pipeline': RlhfPipeline,
  'dpo-collapse': DpoCollapse,
  'preference-loop': PreferenceLoop,
  'ppo-clip': PpoClip,
  'grpo-group': GrpoGroup,
  'reward-hacking': RewardHacking,
  'verifier-trace': VerifierTrace,
  'cot-compute': CotCompute,
  'world-loop': WorldLoop,
  'latent-rollout': LatentRollout,
  'planning-tree': PlanningTree,
  'dt-sequence': DtSequence,
  'moe-route': MoeRoute,
  'residual-stream': ResidualStreamD,
  'sae-unmix': SaeUnmix,
  'optimizer-landscape': OptimizerLandscape,
  'lr-schedule': LrSchedule,
  'scaling-curve': ScalingCurve,
  'diffusion-chain': DiffusionChain,
  'energy-landscape': EnergyLandscape,
  'tokenizer-split': TokenizerSplit,
  'distill-loop': DistillLoop,
  'task-vector': TaskVector,
  'position-u': PositionU,
  'reversal-pairs': ReversalPairs,
  'contrastive-towers': ContrastiveTowers,
  'grokking-curve': GrokkingCurveD,
  'adaptive-route': AdaptiveRoute,
  'value-distribution': ValueDistributionD,
  'credit-hierarchy': CreditHierarchy,
  'loss-spike': LossSpike,
  speculation: Speculation,
  contamination: Contamination,
  'value-pretrain': ValuePretrain,
  overthinking: Overthinking,
  steering: Steering,
  curriculum: Curriculum,
}

export function Diagram(props: { id: string }) {
  const D = diagramRegistry[props.id]
  if (!D) return null
  return <D />
}
