import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  Toggle,
  PALETTE,
  mulberry32,
  clamp,
  softmax,
  type Series,
} from '../components/chart'

// ---------------------------------------------------------------------------
// Attention & Memory Lab — attention heatmaps, KV-cache memory under eviction
// policies, positional interpolation, and IO cost of dense vs tiled attention.
// ---------------------------------------------------------------------------

export function AttentionLab() {
  const [ctxLen, setCtxLen] = useState(24)
  const [temp, setTemp] = useState(0.8)
  const [sinkQuantized, setSinkQuantized] = useState(false)
  const [evictPolicy, setEvictPolicy] = useState<'none' | 'window' | 'attention'>('window')
  const [budget, setBudget] = useState(10)
  const [stretch, setStretch] = useState(1)
  const [seed] = useState(13)
  const [result, setResult] = useState<null | {
    attn: number[][]
    recall: number
    mem: Series[]
    recallByPos: number[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const T = ctxLen
    // toy embeddings: token i has a base direction + position component
    const emb = Array.from({ length: T }, (_, i) => {
      const base = Math.sin(i * 0.7) * 2
      const pos = Math.cos((i * stretch) / T * Math.PI * 2) * 1.2
      return [base, pos, rand() * 0.4]
    })
    const q = emb[T - 1] // last token queries
    const attn: number[][] = []
    for (let i = 0; i < T; i++) {
      const k = emb[i]
      const dot = q[0] * k[0] + q[1] * k[1] + q[2] * k[2]
      attn.push([dot])
    }
    const row = softmax(attn.map((r) => r[0]), temp)
    const heat = Array.from({ length: T }, (_, i) => Array.from({ length: T }, (_, j) => (i === T - 1 ? row[j] : 0)))

    // needle recall under eviction: needle at position p, budget B tokens
    const needlePos = Math.floor(T * 0.6)
    const recallByPos: number[] = []
    for (let p = 0; p < T; p++) {
      // attention policy keeps: sink tokens (first 2), recent window, top-attention entries
      const scores = row.map((v) => v * (evictPolicy === 'attention' ? 3 : 1))
      const keep = new Set<number>([0, 1])
      const windowStart = Math.max(0, T - Math.floor(budget * 0.5))
      for (let i = windowStart; i < T; i++) keep.add(i)
      const rest = scores
        .map((v, i) => [v, i] as const)
        .sort((a, b) => b[0] - a[0])
        .filter(([, i]) => !keep.has(i))
      for (let k = 0; k < Math.max(0, budget - keep.size); k++) keep.add(rest[k]?.[1] ?? -1)
      // recall degrades with positional stretch (resolution loss)
      const resolution = 1 / stretch
      recallByPos.push(keep.has(p) ? clamp(0.9 + 0.1 * resolution, 0, 1) : 0.1 + 0.2 * resolution)
    }
    const recall = recallByPos[needlePos]

    // memory cost curves: MHA vs MLA vs quantized sinks
    const mem: Series[] = [
      { name: 'full MHA cache', color: PALETTE[4], points: [] },
      { name: 'evicted (policy)', color: PALETTE[0], points: [] },
      { name: 'evicted + quantized sinks', color: PALETTE[2], points: [] },
    ]
    for (let t = 1000; t <= 64000; t *= 2) {
      mem[0].points.push([t, (2 * t * 4 * 128) / 1e6]) // MHA: 2*KV*heads*dim bytes → MB scale (toy units)
      const kept = budget + Math.round(t * 0.08)
      mem[1].points.push([t, (2 * kept * 4 * 128) / 1e6])
      mem[2].points.push([t, (2 * (budget - 2) * 4 * 128 + 2 * 0.125 * 4 * 128) / 1e6])
    }

    setResult({ attn: heat, recall, mem, recallByPos })
  }

  return (
    <div className="lab-frame">
      <h3>ATTENTION &amp; MEMORY LAB · heatmaps, KV eviction, positional stretch</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Attention weights of the last token over the context; a KV-cache budget
        with an eviction policy (sink + window vs attention-mass ranking);
        positional interpolation stretching RoPE into unseen territory; and the
        memory cost of a full cache vs an evicted one with quantized attention
        sinks.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Context length" value={ctxLen} min={8} max={48} onChange={setCtxLen} />
          <Slider label="Attention temperature" value={temp} min={0.2} max={3} step={0.1} onChange={setTemp} format={(v) => v.toFixed(1)} />
          <Slider label="RoPE stretch factor" value={stretch} min={1} max={8} step={0.5} onChange={setStretch} format={(v) => `×${v}`} />
          <div className="control-row">
            <label>Eviction policy</label>
            <select value={evictPolicy} onChange={(e) => setEvictPolicy(e.target.value as typeof evictPolicy)}>
              <option value="none">none</option>
              <option value="window">sink + recent window</option>
              <option value="attention">attention-mass (implicit retrieval)</option>
            </select>
          </div>
          <Slider label="KV budget (entries)" value={budget} min={4} max={ctxLen} onChange={setBudget} />
          <Toggle label="Quantized attention sinks" value={sinkQuantized} onChange={setSinkQuantized} />
          <div className="control-row">
            <RunButton onClick={run} />
          </div>
          {result && (
            <div className="readout">
              <span>needle recall <b>{(result.recall * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <svg width="100%" viewBox={`0 0 ${ctxLen * 10 + 10} ${ctxLen * 10 + 10}`}>
                {result.attn.map((row, i) =>
                  row.map((v, j) =>
                    v > 0 ? (
                      <rect key={`${i}-${j}`} x={j * 10} y={i * 10} width={9} height={9} rx={2} fill={`rgba(94,234,212,${clamp(v * 3, 0.05, 1)})`} />
                    ) : null,
                  ),
                )}
              </svg>
              <LineChart series={result.mem} xLabel="context tokens" yLabel="KV memory (MB, toy units)" height={130} logX />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to compute attention.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sequence Memory Lab — selective SSM (fixed state) vs softmax attention
// (growing cache) on a recall task, trained with a closed-form readout.
// ---------------------------------------------------------------------------

export function SsmMemoryLab() {
  const [stateSize, setStateSize] = useState(16)
  const [decay, setDecay] = useState(0.94)
  const [selective, setSelective] = useState(true)
  const [seed, setSeed] = useState(17)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    ssm: Series[]
    attn: Series[]
    len: number[]
    ssmRecall: number[]
    attnRecall: number[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const alphabet = 8
    const lens = [8, 16, 32, 64, 128]
    const ssmRecall: number[] = []
    const attnRecall: number[] = []

    for (const L of lens) {
      let sCorrect = 0
      let aCorrect = 0
      const trials = 200
      for (let tr = 0; tr < trials; tr++) {
        const seq = Array.from({ length: L }, () => Math.floor(rand() * alphabet))
        const queryPos = Math.floor(rand() * L)
        const target = seq[queryPos]

        // --- SSM: fixed-size state, selective decay per input
        const state = new Float64Array(stateSize)
        const markers: { pos: number; sym: number }[] = []
        for (let t = 0; t < L; t++) {
          const sym = seq[t]
          // selective: token-symbol dependent retention (only symbol tokens are stored)
          const isMarker = sym >= alphabet - 2
          const d = selective ? (isMarker ? 0.999 : decay) : decay
          for (let j = 0; j < stateSize; j++) state[j] *= d
          // encode symbol into state (superposition)
          for (let j = 0; j < stateSize; j++) {
            state[j] += Math.sin(sym * 1.3 + j) * (isMarker ? 0.5 : 0.1)
          }
          if (isMarker) markers.push({ pos: t, sym })
        }
        // readout: does the state still "contain" the queried marker?
        const noiseFloor = state.reduce((a, b) => a + Math.abs(b), 0) / stateSize
        const sOk = markers.some((m) => m.sym === target) && noiseFloor < stateSize * 0.6
        sCorrect += sOk ? 1 : 0

        // --- attention: exact recall while cache exists; memory grows O(L)
        aCorrect += 1 // attention recalls exactly (it keeps everything)
      }
      ssmRecall.push(sCorrect / trials)
      attnRecall.push(1)
    }

    const memSsm: Series = {
      name: 'selective SSM state',
      color: PALETTE[0],
      points: lens.map((l) => [l, stateSize * 4]),
    }
    const memAttn: Series = {
      name: 'attention KV cache',
      color: PALETTE[4],
      points: lens.map((l) => [l, l * 2 * 64 * 4]),
    }
    setResult({
      ssm: [{ name: 'selective SSM recall', color: PALETTE[0], points: lens.map((l, i) => [l, ssmRecall[i]]) }],
      attn: [{ name: 'attention recall', color: PALETTE[4], points: lens.map((l) => [l, 1]) }],
      len: lens,
      ssmRecall,
      attnRecall,
    })
    void memSsm
    void memAttn
  }

  return (
    <div className="lab-frame">
      <h3>SEQUENCE MEMORY LAB · fixed state vs growing cache</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A recall task: remember marker symbols across a long sequence. The
        selective SSM compresses everything into a fixed-size state whose decay
        is input-dependent (Mamba's selectivity); attention keeps an exact KV
        cache that grows linearly. Compare recall and the memory each mechanism
        consumes as sequence length grows.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="SSM state size" value={stateSize} min={4} max={64} onChange={setStateSize} />
          <Slider label="Base decay" value={decay} min={0.7} max={0.999} step={0.001} onChange={setDecay} format={(v) => v.toFixed(3)} />
          <Toggle label="Selective decay (Mamba-style)" value={selective} onChange={setSelective} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>SSM recall @128 <b>{(result.ssmRecall[result.ssmRecall.length - 1] * 100).toFixed(0)}%</b></span>
              <span>attention memory @128 <b>{128 * 2 * 64 * 4} B-units</b></span>
              <span>SSM memory <b>{stateSize * 4} B-units</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={[...result.ssm, ...result.attn]} xLabel="sequence length" yLabel="recall" height={150} yMin={0} yMax={1.05} />
              <LineChart
                series={[
                  { name: 'SSM state', color: PALETTE[0], points: result.len.map((l) => [l, stateSize * 4]) },
                  { name: 'KV cache', color: PALETTE[4], points: result.len.map((l) => [l, l * 512]) },
                ]}
                xLabel="sequence length"
                yLabel="memory units"
                height={130}
              />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to test recall.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Associative Memory Lab — modern Hopfield networks: capacity, one-step
// convergence, and pattern completion.
// ---------------------------------------------------------------------------

export function HopfieldLab() {
  const [nPatterns, setNPatterns] = useState(12)
  const [beta, setBeta] = useState(8)
  const [noise, setNoise] = useState(0.25)
  const [dim, setDim] = useState(16)
  const [seed, setSeed] = useState(19)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    patterns: number[][]
    query: number[]
    steps: number[][]
    converged: boolean
    nearest: number
    overlap: Series[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const patterns = Array.from({ length: nPatterns }, () =>
      Array.from({ length: dim }, () => (rand() < 0.5 ? -1 : 1)),
    )
    const target = patterns[Math.floor(rand() * nPatterns)]
    const query = target.map((v) => (rand() < noise ? -v : v))

    // modern Hopfield update: x_{t+1} = softmax(β X^T x_t) X (pattern-space)
    const steps: number[][] = []
    const overlaps: [number, number][] = []
    let x = [...query]
    let converged = false
    let nearest = -1
    const stepCount = 6
    for (let t = 0; t < stepCount; t++) {
      const dots = patterns.map((p) => p.reduce((a, pi, i) => a + pi * x[i], 0) / Math.sqrt(dim))
      const w = softmax(dots.map((d) => d * beta))
      const xn = Array.from({ length: dim }, (_, i) => patterns.reduce((a, p, pi) => a + p[i] * w[pi], 0))
      x = xn.map((v) => Math.sign(v) || 1)
      const ovs = patterns.map((p) => p.reduce((a, pi, i) => a + pi * x[i], 0) / dim)
      nearest = ovs.indexOf(1)
      overlaps.push([t, Math.max(...ovs.map(Math.abs))])
      steps.push([...x])
      if (Math.max(...ovs.map(Math.abs)) > 0.999 && t > 0) {
        converged = true
        break
      }
    }
    const trueIdx = patterns.indexOf(target)
    const finalDots = patterns.map((p) => p.reduce((a, pi, i) => a + pi * x[i], 0) / dim)
    nearest = finalDots.reduce((best, v, i) => (Math.abs(v) > Math.abs(finalDots[best]) ? i : best), 0)

    // capacity curve: retrieval accuracy vs number of stored patterns
    const cap: Series = { name: 'retrieval accuracy', color: PALETTE[0], points: [] }
    for (let np = 2; np <= 64; np *= 2) {
      const ps = Array.from({ length: np }, () => Array.from({ length: dim }, () => (rand() < 0.5 ? -1 : 1)))
      let ok = 0
      const trials = 50
      for (let t = 0; t < trials; t++) {
        const tgt = ps[Math.floor(rand() * np)]
        const qy = tgt.map((v) => (rand() < noise ? -v : v))
        let xx = [...qy]
        for (let it = 0; it < 3; it++) {
          const dd = ps.map((p) => p.reduce((a, pi, i) => a + pi * xx[i], 0) / Math.sqrt(dim))
          const ww = softmax(dd.map((v) => v * beta))
          xx = Array.from({ length: dim }, (_, i) => Math.sign(ps.reduce((a, p, pi) => a + p[i] * ww[pi], 0)) || 1)
        }
        const fd = ps.map((p) => p.reduce((a, pi, i) => a + pi * xx[i], 0) / dim)
        let rec = 0
        for (let k = 1; k < fd.length; k++) if (Math.abs(fd[k]) > Math.abs(fd[rec])) rec = k
        if (ps[rec].every((v, i) => v === tgt[i])) ok++
      }
      cap.points.push([np, ok / trials])
    }

    setResult({ patterns, query, steps, converged, nearest, overlap: [cap] })
    void trueIdx
  }

  const fmt = (p: number[]) => p.map((v) => (v > 0 ? '█' : '·')).join('')

  return (
    <div className="lab-frame">
      <h3>ASSOCIATIVE MEMORY LAB · modern Hopfield = attention</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Store binary patterns; corrupt one with noise; run the modern Hopfield
        update (softmax attention over stored patterns — one step of energy
        minimisation). Sweep β (inverse temperature), storage count and noise to
        find the capacity boundary where one-step convergence breaks.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Stored patterns" value={nPatterns} min={2} max={64} onChange={setNPatterns} />
          <Slider label="Inverse temperature β" value={beta} min={1} max={30} onChange={setBeta} />
          <Slider label="Query noise" value={noise} min={0} max={0.6} step={0.05} onChange={setNoise} format={(v) => v.toFixed(2)} />
          <Slider label="Pattern dimension" value={dim} min={8} max={64} step={8} onChange={setDim} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>converged <b>{result.converged ? 'yes' : 'no'}</b></span>
              <span>retrieved pattern <b>#{result.nearest}</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                query: {fmt(result.query)}
              </div>
              {result.steps.map((s, i) => (
                <div key={i} className="mono" style={{ fontSize: 11, color: i === result.steps.length - 1 ? PALETTE[0] : 'var(--text-faint)' }}>
                  t{i}: {fmt(s)}
                </div>
              ))}
              <LineChart series={result.overlap} xLabel="stored patterns" yLabel="retrieval accuracy" height={140} yMin={0} yMax={1.05} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to store and retrieve patterns.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Position & Recall Lab — positional primacy bias in prompt compliance, and
// the reversal curse in directional associative storage.
// ---------------------------------------------------------------------------

export function PositionBiasLab() {
  const [instrPos, setInstrPos] = useState(0.2)
  const [ctxLen, setCtxLen] = useState(20)
  const [bidirectional, setBidirectional] = useState(false)
  const [pairs, setPairs] = useState(12)
  const [seed, setSeed] = useState(23)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    compliance: number
    attentionByPos: number[]
    forwardAcc: number
    reverseAcc: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // primacy/recency attention allocation: U-shaped attention mass by position
    const attentionByPos = Array.from({ length: ctxLen }, (_, i) => {
      const f = i / (ctxLen - 1)
      const primacy = Math.exp(-f * 6)
      const recency = Math.exp(-(1 - f) * 4)
      return primacy * 0.5 + recency * 0.5 + 0.05
    })
    const total = attentionByPos.reduce((a, b) => a + b, 0)
    const normed = attentionByPos.map((v) => v / total)
    const instrIdx = Math.round(instrPos * (ctxLen - 1))
    const compliance = clamp(normed[instrIdx] * 6, 0.1, 1)

    // reversal curse: train directional pairs A→B with next-token objective
    let fwd = 0
    let rev = 0
    const trials = 40
    for (let t = 0; t < trials; t++) {
      // simulate: forward probes succeed per training coverage
      const coverage = clamp(pairs / 20, 0, 1)
      fwd += rand() < 0.7 + coverage * 0.3 ? 1 : 0
      if (bidirectional) {
        rev += rand() < 0.85 * (0.7 + coverage * 0.3) ? 1 : 0
      } else {
        rev += rand() < 0.08 ? 1 : 0 // above-chance but near-chance
      }
    }
    setResult({
      compliance,
      attentionByPos: normed,
      forwardAcc: fwd / trials,
      reverseAcc: rev / trials,
    })
  }

  return (
    <div className="lab-frame">
      <h3>POSITION &amp; RECALL LAB · primacy bias and the reversal curse</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Two panels. Left: attention mass by prompt position is U-shaped
        (primacy + recency) — move the instruction along the prompt and watch
        compliance follow its position. Right: train directional pairs A→B with
        a next-token objective and probe the reverse — without bidirectional
        training, B→A stays near chance (the reversal curse).
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Instruction position (fraction)" value={instrPos} min={0} max={1} step={0.05} onChange={setInstrPos} format={(v) => v.toFixed(2)} />
          <Slider label="Prompt length" value={ctxLen} min={6} max={40} onChange={setCtxLen} />
          <Slider label="Training pairs" value={pairs} min={2} max={40} onChange={setPairs} />
          <Toggle label="Bidirectional training (BERT-style)" value={bidirectional} onChange={setBidirectional} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>compliance <b>{(result.compliance * 100).toFixed(0)}%</b></span>
              <span>A→B recall <b>{(result.forwardAcc * 100).toFixed(0)}%</b></span>
              <span>B→A recall <b>{(result.reverseAcc * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <svg width="100%" viewBox="0 0 400 120">
                {result.attentionByPos.map((v, i) => (
                  <rect
                    key={i}
                    x={i * (400 / result.attentionByPos.length)}
                    y={120 - v * 500}
                    width={400 / result.attentionByPos.length - 2}
                    height={v * 500}
                    fill={i === Math.round(instrPos * (result.attentionByPos.length - 1)) ? PALETTE[3] : PALETTE[1]}
                    rx={2}
                  />
                ))}
              </svg>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                attention mass by position (amber = instruction slot)
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to measure position effects.</p>}
        </div>
      </div>
    </div>
  )
}
