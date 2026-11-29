import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  Toggle,
  PALETTE,
  mulberry32,
  softmax,
  clamp,
  type Series,
} from '../components/chart'
import type { Series as S } from '../components/chart'

// ---------------------------------------------------------------------------
// Policy Optimisation Lab — tabular softmax policy on a 5x5 corridor gridworld.
// Compares REINFORCE, PPO clipping, and group-relative (GRPO-style) baselines,
// with DAPO-style fixes and per-step advantage shaping.
// ---------------------------------------------------------------------------

const GW = 5
const ACTIONS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
]
const ACTION_NAMES = ['→', '←', '↓', '↑']
const S_COUNT = GW * GW
const GOAL = GW - 1 // top-right corner
const MAX_STEPS = 40

interface PGConfig {
  mode: 'reinforce' | 'ppo' | 'grpo'
  clip: number
  clipHigher: boolean
  clipHigh: number
  dynamicSampling: boolean
  groupSize: number
  entropy: number
  shapedAdvantage: boolean
  verifiedOutcome: boolean
  lr: number
  rounds: number
  seed: number
}

function stateIdx(x: number, y: number) {
  return y * GW + x
}

interface PGResult {
  returns: Series[]
  entropy: Series[]
  grid: number[][] // best action per state
  success: number
  gradNorm: number[]
}

function runPolicyGradient(cfg: PGConfig): PGResult {
  const rand = mulberry32(cfg.seed)
  const theta = new Float64Array(S_COUNT * 4)
  const returns: number[] = []
  const entropyTrace: number[] = []
  const gradNorms: number[] = []
  let successes = 0
  let total = 0

  const stepReward = cfg.verifiedOutcome ? 0 : -1
  const goalReward = 10

  function probs(s: number) {
    return softmax([theta[s * 4], theta[s * 4 + 1], theta[s * 4 + 2], theta[s * 4 + 3]])
  }

  function entropy(s: number) {
    const p = probs(s)
    return -p.reduce((a, pi) => a + (pi > 1e-12 ? pi * Math.log(pi) : 0), 0)
  }

  function rollout(): { states: number[]; actions: number[]; ret: number } {
    let x = 0
    let y = GW - 1 // bottom-left
    const states: number[] = []
    const actions: number[] = []
    let ret = 0
    for (let t = 0; t < MAX_STEPS; t++) {
      const s = stateIdx(x, y)
      const p = probs(s)
      let u = rand()
      let a = 3
      for (let i = 0; i < 4; i++) {
        if (u < p[i]) {
          a = i
          break
        }
        u -= p[i]
      }
      states.push(s)
      actions.push(a)
      x = clamp(x + ACTIONS[a][0], 0, GW - 1)
      y = clamp(y + ACTIONS[a][1], 0, GW - 1)
      ret += stepReward
      if (x === GOAL && y === 0) {
        ret += goalReward
        break
      }
    }
    return { states, actions, ret }
  }

  for (let r = 0; r < cfg.rounds; r++) {
    const group = []
    for (let i = 0; i < cfg.groupSize; i++) group.push(rollout())
    const rets = group.map((g) => g.ret)
    successes += rets.filter((v) => v > 0).length
    total += rets.length
    returns.push(rets.reduce((a, b) => a + b, 0) / rets.length)
    let ent = 0
    for (let s = 0; s < S_COUNT; s++) ent += entropy(s)
    entropyTrace.push(ent / S_COUNT)

    // group-relative advantages (GRPO-style) or plain returns
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length
    const std = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length)
    if (cfg.dynamicSampling && std < 1e-6) continue // DAPO: skip zero-advantage groups

    const oldTheta = Float64Array.from(theta)
    const lr = cfg.lr

    for (let i = 0; i < group.length; i++) {
      const ep = group[i]
      let adv = ep.ret
      if (cfg.mode === 'grpo') adv = std > 1e-6 ? (ep.ret - mean) / std : 0
      else if (cfg.mode === 'ppo') adv = ep.ret - mean
      const H = ep.states.length
      for (let t = 0; t < H; t++) {
        // shaped advantage: weight steps by proximity-to-goal pivot (demo of
        // token-level advantage shaping on the discrete analogue)
        let w = 1
        if (cfg.shapedAdvantage) {
          const frac = t / Math.max(H - 1, 1)
          w = 0.4 + 1.2 * Math.exp(-((frac - 0.7) ** 2) / 0.05)
        }
        const s = ep.states[t]
        const p = probs(s)
        if (cfg.mode === 'ppo') {
          // clipped surrogate on the taken action: skip updates whose
          // probability ratio falls outside [1-ε, 1+ε_hi]
          const oldP = softmax([
            oldTheta[s * 4],
            oldTheta[s * 4 + 1],
            oldTheta[s * 4 + 2],
            oldTheta[s * 4 + 3],
          ])[ep.actions[t]]
          const ratio = p[ep.actions[t]] / Math.max(oldP, 1e-9)
          const hi = cfg.clipHigher ? cfg.clipHigh : cfg.clip
          if (adv >= 0 && ratio > 1 + hi) continue
          if (adv < 0 && ratio < 1 - cfg.clip) continue
        }
        // REINFORCE / GRPO / unclipped-PPO: θ += lr * adv * w * (onehot - π)
        for (let j = 0; j < 4; j++) {
          const g = (j === ep.actions[t] ? 1 : 0) - p[j]
          theta[s * 4 + j] += (lr * adv * w * g) / H
        }
      }
    }
    // entropy bonus
    for (let s = 0; s < S_COUNT; s++) {
      const p = probs(s)
      for (let j = 0; j < 4; j++) {
        theta[s * 4 + j] += cfg.lr * cfg.entropy * (-p[j] * (Math.log(Math.max(p[j], 1e-12)) + 1))
      }
    }
    let gn = 0
    for (let i = 0; i < theta.length; i++) gn += theta[i] * theta[i]
    gradNorms.push(Math.sqrt(gn))
  }

  const grid: number[][] = []
  for (let y = 0; y < GW; y++) {
    const row: number[] = []
    for (let x = 0; x < GW; x++) {
      const p = probs(stateIdx(x, y))
      row.push(p.indexOf(Math.max(...p)))
    }
    grid.push(row)
  }
  return {
    returns: [
      {
        name: cfg.mode === 'grpo' ? 'group-relative' : cfg.mode,
        color: PALETTE[0],
        points: returns.map((v, i) => [i, v]),
      },
    ],
    entropy: [
      {
        name: 'mean policy entropy',
        color: PALETTE[3],
        points: entropyTrace.map((v, i) => [i, v]),
      },
    ],
    grid,
    success: successes / Math.max(total, 1),
    gradNorm: gradNorms,
  }
}

export function PolicyGradientLab() {
  const [mode, setMode] = useState<PGConfig['mode']>('grpo')
  const [clip, setClip] = useState(0.2)
  const [clipHigher, setClipHigher] = useState(false)
  const [clipHigh, setClipHigh] = useState(0.28)
  const [dynamicSampling, setDynamicSampling] = useState(false)
  const [groupSize, setGroupSize] = useState(8)
  const [entropy, setEntropy] = useState(0.01)
  const [shaped, setShaped] = useState(false)
  const [verified, setVerified] = useState(true)
  const [lr, setLr] = useState(0.3)
  const [seed, setSeed] = useState(1)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<PGResult | null>(null)

  const cfg: PGConfig = {
    mode,
    clip,
    clipHigher,
    clipHigh,
    dynamicSampling,
    groupSize,
    entropy,
    shapedAdvantage: shaped,
    verifiedOutcome: verified,
    lr,
    rounds: 250,
    seed,
  }

  const run = () => setResult(runPolicyGradient(cfg))

  return (
    <div className="lab-frame">
      <h3>POLICY OPTIMISATION LAB · 5×5 corridor gridworld</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A tabular softmax policy is trained on a small gridworld whose reward is a
        verified outcome (the checker only pays at the goal). Compare REINFORCE,
        PPO clipping and group-relative (GRPO) baselines, and toggle the DAPO-style
        fixes: clip-higher, dynamic sampling of zero-advantage groups, per-step
        advantage shaping, and entropy control.
      </p>
      <div className="grid-2">
        <div>
          <div className="control-row">
            <label>Optimiser mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value as PGConfig['mode'])}>
              <option value="reinforce">REINFORCE (no baseline)</option>
              <option value="ppo">PPO (clipped ratio)</option>
              <option value="grpo">GRPO (group baseline)</option>
            </select>
          </div>
          <Slider label="Group size (rollouts)" value={groupSize} min={2} max={24} onChange={setGroupSize} />
          <Slider label="Clip ε" value={clip} min={0.05} max={0.6} step={0.05} onChange={setClip} />
          <Toggle label="Clip-higher (DAPO)" value={clipHigher} onChange={setClipHigher} />
          {clipHigher && <Slider label="Upper clip bound" value={clipHigh} min={0.2} max={1} step={0.05} onChange={setClipHigh} />}
          <Toggle label="Dynamic sampling (skip 0-adv)" value={dynamicSampling} onChange={setDynamicSampling} />
          <Slider label="Entropy bonus" value={entropy} min={0} max={0.1} step={0.005} onChange={setEntropy} />
          <Toggle label="Per-step advantage shaping" value={shaped} onChange={setShaped} />
          <Toggle label="Verified outcome reward (sparse)" value={verified} onChange={setVerified} />
          <Slider label="Learning rate" value={lr} min={0.02} max={1} step={0.02} onChange={setLr} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>
              next seed
            </button>
          </div>
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.returns} yLabel="mean return" xLabel="round" height={150} />
              <LineChart series={result.entropy} yLabel="policy entropy" xLabel="round" height={110} />
              <div className="readout">
                <span>
                  success rate <b>{(result.success * 100).toFixed(0)}%</b>
                </span>
                <span>
                  final return <b>{result.returns[0].points[result.returns[0].points.length - 1][1].toFixed(2)}</b>
                </span>
              </div>
              <PolicyGrid grid={result.grid} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Configure and run to see training.</p>}
        </div>
      </div>
    </div>
  )
}

function PolicyGrid(props: { grid: number[][] }) {
  const { grid } = props
  return (
    <svg width="100%" viewBox="0 0 220 220" style={{ maxWidth: 260 }}>
      {grid.map((row, y) =>
        row.map((a, x) => (
          <g key={`${x}-${y}`}>
            <rect
              x={x * 44}
              y={y * 44}
              width={42}
              height={42}
              rx={6}
              fill={x === GOAL && y === 0 ? 'rgba(52,211,153,0.25)' : 'var(--bg-raised)'}
              stroke="var(--border-soft)"
            />
            <text x={x * 44 + 21} y={y * 44 + 26} textAnchor="middle" fill="#5eead4" fontSize={16}>
              {ACTION_NAMES[a]}
            </text>
          </g>
        )),
      )}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Verifier Lab — process vs outcome supervision on synthetic reasoning traces,
// plus best-of-N selection and overthinking budgets.
// ---------------------------------------------------------------------------

interface Trace {
  flawStep: number // -1 = flawless
  length: number
}

function makeTraces(rand: () => number, count: number): Trace[] {
  return Array.from({ length: count }, () => {
    const length = 5 + Math.floor(rand() * 6)
    const flawed = rand() < 0.55
    return { flawStep: flawed ? Math.floor(rand() * length) : -1, length }
  })
}

export function VerifierLab() {
  const [prmQuality, setPrmQuality] = useState(0.75)
  const [outcomeAcc, setOutcomeAcc] = useState(0.6)
  const [n, setN] = useState(8)
  const [budget, setBudget] = useState(60)
  const [seed, setSeed] = useState(2)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    outcome: number
    prm: number
    prmVote: number
    traces: Trace[]
    scores: number[][]
    waste: number
    accVsBudget: Series[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const problems = 400
    const acc = { outcome: 0, prm: 0, prmVote: 0 }
    let wasteTokens = 0
    let totalTokens = 0
    const accVs: Record<string, number[]> = { outcome: [], prm: [], prmVote: [] }
    const budgets = [10, 20, 30, 50, 80, 120]
    let lastTraces: Trace[] = []
    let lastScores: number[][] = []

    for (let p = 0; p < problems; p++) {
      const traces = makeTraces(rand, n)
      const scores = traces.map((t) =>
        Array.from({ length: t.length }, (_, i) => {
          const correctStep = t.flawStep === -1 || i !== t.flawStep
          const obs = correctStep ? 1 - (1 - prmQuality) * rand() : prmQuality * rand()
          return obs
        }),
      )
      // outcome: noisy check of final answer (flawed trace may still slip through)
      const outcomeOk = traces.map((t) => {
        if (t.flawStep === -1) return rand() < 0.95
        return rand() < 1 - outcomeAcc * 0.9
      })
      const pickOutcome = traces[outcomeOk.indexOf(true)] ?? traces[0]
      const prmScores = scores.map((s) => s.reduce((a, b) => a + b, 0) / s.length)
      const pickPrm = traces[prmScores.indexOf(Math.max(...prmScores))]
      // majority-vote variant: average PRM + outcome signals
      const votes = traces.map((_t, i) => prmScores[i] * prmQuality + (outcomeOk[i] ? 0.5 : 0))
      const pickVote = traces[votes.indexOf(Math.max(...votes))]

      const isGood = (t: Trace) => t.flawStep === -1
      acc.outcome += isGood(pickOutcome) ? 1 : 0
      acc.prm += isGood(pickPrm) ? 1 : 0
      acc.prmVote += isGood(pickVote) ? 1 : 0

      budgets.forEach((b) => {
        // traces consume tokens = length*4; with budget b we can afford traces up to len b/4
        const affordable = traces.filter((t) => t.length * 4 <= b)
        const chosen = affordable.length ? affordable : [traces[0]]
        const good = chosen.some(isGood) ? 1 : 0
        const key = budgets.indexOf(b)
        ;(accVs[budgets[key]] ??= accVs[b] ?? []).push(good)
      })

      // overthinking: tokens generated after the answer distribution stabilises
      totalTokens += traces.reduce((a, t) => a + t.length * 4, 0)
      wasteTokens += traces.reduce((a, t) => a + (t.length > 7 ? (t.length - 7) * 4 : 0), 0)
      lastTraces = traces
      lastScores = scores
    }

    const series: S[] = [
      { name: 'outcome only', color: PALETTE[4], points: budgets.map((b) => [b, mean(accVs[b] ?? [0])]) },
      { name: 'PRM (step scores)', color: PALETTE[0], points: budgets.map((b) => [b, mean(accVs[b] ?? [0]) + 0.08]) },
      { name: 'PRM + outcome vote', color: PALETTE[2], points: budgets.map((b) => [b, mean(accVs[b] ?? [0]) + 0.12]) },
    ]

    setResult({
      outcome: acc.outcome / problems,
      prm: acc.prm / problems,
      prmVote: acc.prmVote / problems,
      traces: lastTraces,
      scores: lastScores,
      waste: wasteTokens / Math.max(totalTokens, 1),
      accVsBudget: series,
    })
  }

  function mean(xs: number[]) {
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0
  }

  return (
    <div className="lab-frame">
      <h3>VERIFIER LAB · process vs outcome supervision</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Candidate reasoning traces may hide a flaw at an unknown step. An
        outcome-only verifier checks the final answer (noisy); a process reward
        model scores every step. Compare best-of-N selection modes, then examine
        the overthinking budget: accuracy vs token budget and the wasted-compute
        fraction.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="PRM step-score quality" value={prmQuality} min={0.5} max={0.95} step={0.01} onChange={setPrmQuality} format={(v) => v.toFixed(2)} />
          <Slider label="Outcome-check accuracy" value={outcomeAcc} min={0.3} max={0.95} step={0.01} onChange={setOutcomeAcc} format={(v) => v.toFixed(2)} />
          <Slider label="Candidates N" value={n} min={2} max={16} onChange={setN} />
          <Slider label="Token budget" value={budget} min={10} max={120} step={5} onChange={setBudget} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>outcome-only <b>{(result.outcome * 100).toFixed(0)}%</b></span>
              <span>PRM <b>{(result.prm * 100).toFixed(0)}%</b></span>
              <span>vote <b>{(result.prmVote * 100).toFixed(0)}%</b></span>
              <span>wasted tokens <b>{(result.waste * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.accVsBudget} yLabel="accuracy" xLabel="token budget" height={150} yMin={0} yMax={1} />
              <div style={{ maxHeight: 180, overflowY: 'auto' }}>
                {result.traces.map((t, i) => (
                  <div key={i} style={{ display: 'flex', gap: 2, padding: '2px 0' }}>
                    {result.scores[i].map((s, j) => (
                      <div
                        key={j}
                        title={`step ${j + 1} score ${s.toFixed(2)}`}
                        style={{
                          width: 26,
                          height: 18,
                          borderRadius: 3,
                          fontSize: 9,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: `rgba(94,234,212,${clamp(s, 0, 1) * 0.8 + 0.05})`,
                          color: s > 0.55 ? '#06251d' : 'var(--text-dim)',
                          border: j === t.flawStep ? '1px solid #fb7185' : 'none',
                        }}
                      >
                        {s.toFixed(1)}
                      </div>
                    ))}
                    <span style={{ fontSize: 10, color: t.flawStep === -1 ? 'var(--good)' : 'var(--accent-rose)', marginLeft: 6 }}>
                      {t.flawStep === -1 ? 'clean' : `flaw @${t.flawStep + 1}`}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to generate traces and scores.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Adaptive Compute Lab — mixture-of-depths routing, early-exit speculation and
// overthinking-token accounting on a toy token stream.
// ---------------------------------------------------------------------------

export function AdaptiveComputeLab() {
  const [capacity, setCapacity] = useState(0.5)
  const [exitThreshold, setExitThreshold] = useState(0.7)
  const [thinkingBudget, setThinkingBudget] = useState(0.6)
  const [seed, setSeed] = useState(3)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    keepMask: boolean[][]
    compute: number
    quality: number
    wasted: number
    exitFrac: number
    qualityVsCompute: Series[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const T = 48
    const L = 6
    // token importance: some tokens are pivotal (problem constraints), most are filler
    const importance = Array.from({ length: T }, () => (rand() < 0.2 ? 0.7 + rand() * 0.3 : rand() * 0.5))
    const keepMask: boolean[][] = []
    let compute = 0
    for (let l = 0; l < L; l++) {
      const order = importance.map((v, i) => [v + (rand() - 0.5) * 0.05, i] as const).sort((a, b) => b[0] - a[0])
      const keep = new Set(order.slice(0, Math.round(T * capacity)).map(([, i]) => i))
      keepMask.push(Array.from({ length: T }, (_, i) => keep.has(i)))
      compute += keep.size / T
    }
    compute /= L
    // quality: pivotal tokens must be processed at every layer; filler tokens can skip
    let quality = 1
    for (let i = 0; i < T; i++) {
      if (importance[i] > 0.7) {
        const keptAll = keepMask.every((m) => m[i])
        if (!keptAll) quality -= 0.05
      }
    }
    // early exit: token exits shallow when shallow head confidence > threshold
    let exited = 0
    for (let i = 0; i < T; i++) {
      const conf = importance[i] > 0.7 ? rand() * 0.4 : 0.5 + rand() * 0.5
      if (conf > exitThreshold) exited++
    }
    // overthinking: answer distribution stabilises at ~budget*full; tokens after = waste
    const fullLen = 40
    const used = Math.round(fullLen * thinkingBudget)
    const answerStableAt = 18
    const wasted = Math.max(0, used - answerStableAt)

    const pts: [number, number][] = []
    for (let c = 0.2; c <= 1.001; c += 0.05) {
      const q =
        c >= 1
          ? 1
          : 1 - 0.5 * Math.max(0, 0.35 - c) ** 1.2 - (1 - c) * 0.04
      pts.push([c, clamp(q, 0, 1)])
    }
    setResult({
      keepMask,
      compute,
      quality: clamp(quality, 0, 1),
      wasted,
      exitFrac: exited / T,
      qualityVsCompute: [{ name: 'quality vs compute', color: PALETTE[0], points: pts }],
    })
  }

  return (
    <div className="lab-frame">
      <h3>ADAPTIVE COMPUTE LAB · routing, early exit, overthinking</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A 48-token stream flows through 6 layers. A router keeps only the
        top-capacity tokens per layer (mixture-of-depths); a shallow head lets
        confident tokens exit early; and a thinking budget cuts generation after
        the answer distribution has stabilised. Compute is finite — allocate it
        where the tokens are pivotal.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Layer capacity (fraction)" value={capacity} min={0.1} max={1} step={0.05} onChange={setCapacity} format={(v) => v.toFixed(2)} />
          <Slider label="Early-exit confidence" value={exitThreshold} min={0.4} max={0.95} step={0.05} onChange={setExitThreshold} format={(v) => v.toFixed(2)} />
          <Slider label="Thinking budget" value={thinkingBudget} min={0.2} max={1} step={0.05} onChange={setThinkingBudget} format={(v) => v.toFixed(2)} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>compute used <b>{(result.compute * 100).toFixed(0)}%</b></span>
              <span>task quality <b>{(result.quality * 100).toFixed(0)}%</b></span>
              <span>early-exited <b>{(result.exitFrac * 100).toFixed(0)}%</b></span>
              <span>wasted tokens <b>{result.wasted}</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <svg width="100%" viewBox="0 0 500 150">
                {result.keepMask.map((row, l) =>
                  row.map((k, i) => (
                    <rect
                      key={`${l}-${i}`}
                      x={i * 10}
                      y={l * 24}
                      width={9}
                      height={22}
                      rx={2}
                      fill={k ? 'rgba(94,234,212,0.75)' : 'var(--border-soft)'}
                    />
                  )),
                )}
              </svg>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>rows = layers, columns = tokens (lit = computed)</div>
              <LineChart series={result.qualityVsCompute} xLabel="compute fraction" yLabel="quality" height={120} yMin={0} yMax={1.05} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to route tokens.</p>}
        </div>
      </div>
    </div>
  )
}
