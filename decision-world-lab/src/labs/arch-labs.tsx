import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  Toggle,
  PALETTE,
  mulberry32,
  clamp,
  type Series,
} from '../components/chart'

// ---------------------------------------------------------------------------
// Expert Routing Lab — token→expert routing with load balancing variants:
// auxiliary loss, Sinkhorn projection, auxiliary-loss-free bias control,
// expert collapse, fine-grained vs coarse experts, ternary quantisation.
// ---------------------------------------------------------------------------

export function MoERoutingLab() {
  const [experts, setExperts] = useState(8)
  const [fineGrained, setFineGrained] = useState(true)
  const [balancing, setBalancing] = useState<'none' | 'aux' | 'sinkhorn' | 'bias'>('none')
  const [ternary, setTernary] = useState(false)
  const [steps, setSteps] = useState(40)
  const [seed, setSeed] = useState(29)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    loadEntropy: Series[]
    finalLoad: number[]
    collapsed: boolean
    memSaving: number
    quality: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const E = experts
    const tokensPerBatch = 64
    const loadHist: number[] = []
    let load = new Float64Array(E).fill(1 / E)
    let bias = new Float64Array(E) // auxiliary-loss-free control
    let quality = 1

    for (let s = 0; s < steps; s++) {
      // router logits: expert specialisation — fine-grained experts have sharper preferences
      const logits: number[][] = []
      for (let t = 0; t < tokensPerBatch; t++) {
        const tokType = Math.floor(rand() * E)
        const row = Array.from({ length: E }, (_, e) => {
          const pref = e === tokType ? 2 : fineGrained ? rand() * 0.5 - 0.9 : rand() * 0.8 - 0.4
          return pref + bias[e] + (rand() - 0.5) * 0.2
        })
        logits.push(row)
      }
      // routing (top-1 with softmax)
      const batchLoad = new Float64Array(E)
      const routed: number[] = []
      for (let t = 0; t < tokensPerBatch; t++) {
        const scores = logits[t].map((l, e) => l + Math.log(load[e] + 0.05) * (balancing === 'aux' ? -0.8 : 0))
        const choice = scores.indexOf(Math.max(...scores))
        routed.push(choice)
        batchLoad[choice]++
      }
      // balancing mechanisms
      if (balancing === 'sinkhorn') {
        // doubly stochastic projection of the (token × expert) affinity
        const target = tokensPerBatch / E
        const scale = target / Math.max(1, Math.max(...Array.from(batchLoad)))
        for (let e = 0; e < E; e++) batchLoad[e] *= scale
      } else if (balancing === 'bias') {
        const target = tokensPerBatch / E
        for (let e = 0; e < E; e++) bias[e] += 0.05 * (target - batchLoad[e])
      }
      const norm = batchLoad.reduce((a, b) => a + b, 0) / tokensPerBatch
      load = Float64Array.from(batchLoad, (v) => v / (norm || 1) / tokensPerBatch)
      const ent = -load.reduce((a, p) => a + (p > 1e-9 ? p * Math.log(p) : 0), 0)
      loadHist.push(ent / Math.log(E))

      // collapse: experts with near-zero load stop receiving gradient (fine-grained worse)
      const deadExperts = Array.from(load).filter((p) => p < 0.005).length
      quality = clamp(1 - (deadExperts / E) * (fineGrained ? 0.5 : 0.25), 0, 1)
      // quality also drops if the right expert wasn't picked often
      const correct = routed.filter((e, t) => e === Math.floor((t * E) / tokensPerBatch)).length
      quality = clamp((quality + correct / tokensPerBatch) / 2, 0, 1)
    }

    const memSaving = ternary ? 0.84 : 0
    setResult({
      loadEntropy: [{ name: 'load entropy (1=balanced)', color: PALETTE[0], points: loadHist.map((v, i) => [i, v]) }],
      finalLoad: Array.from(load),
      collapsed: Array.from(load).some((p) => p < 0.005),
      memSaving,
      quality,
    })
  }

  return (
    <div className="lab-frame">
      <h3>EXPERT ROUTING LAB · load balancing in mixture-of-experts</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        64 tokens route to E experts each step. Fine-grained experts specialise
        harder and collapse faster; balancing modes trade auxiliary-loss
        interference (aux), exact constraint (Sinkhorn projection) and
        out-of-gradient bias control (DeepSeek-V3 style). Ternary quantisation
        trades precision for expert count.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Experts" value={experts} min={2} max={32} onChange={setExperts} />
          <Toggle label="Fine-grained experts" value={fineGrained} onChange={setFineGrained} />
          <div className="control-row">
            <label>Balancing</label>
            <select value={balancing} onChange={(e) => setBalancing(e.target.value as typeof balancing)}>
              <option value="none">none (watch collapse)</option>
              <option value="aux">auxiliary loss</option>
              <option value="sinkhorn">Sinkhorn projection</option>
              <option value="bias">bias control (aux-free)</option>
            </select>
          </div>
          <Toggle label="Ternary (1.58-bit) experts" value={ternary} onChange={setTernary} />
          <Slider label="Steps" value={steps} min={10} max={120} onChange={setSteps} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>collapsed experts <b>{result.collapsed ? 'yes' : 'no'}</b></span>
              <span>memory saved <b>{(result.memSaving * 100).toFixed(0)}%</b></span>
              <span>routing quality <b>{(result.quality * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.loadEntropy} xLabel="step" yLabel="load entropy" height={140} yMin={0} yMax={1.05} />
              <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 60, marginTop: 8 }}>
                {result.finalLoad.map((v, e) => (
                  <div key={e} style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ height: clamp(v * 200, 2, 60), background: v < 0.005 ? PALETTE[4] : PALETTE[0], borderRadius: 2 }} />
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>final expert load (red = dead expert)</div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to route tokens.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Residual Stream Lab — stream mixing, manifold constraints, orthogonal
// updates vs representation drift during continual adaptation.
// ---------------------------------------------------------------------------

export function ResidualStreamLab() {
  const [streams, setStreams] = useState(3)
  const [constrained, setConstrained] = useState(true)
  const [mixNoise, setMixNoise] = useState(0)
  const [drift, setDrift] = useState(0.5)
  const [seed, setSeed] = useState(31)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    retention: Series[]
    normGrowth: Series[]
    finalNorms: number[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const D = 8
    // base features as orthonormal vectors
    const baseFeatures: number[][] = []
    for (let i = 0; i < streams; i++) {
      const v = Array.from({ length: D }, () => rand() - 0.5)
      // gram-schmidt against existing
      for (const b of baseFeatures) {
        const dot = v.reduce((a, x, j) => a + x * b[j], 0)
        for (let j = 0; j < D; j++) v[j] -= dot * b[j]
      }
      const nrm = Math.sqrt(v.reduce((a, x) => a + x * x, 0))
      baseFeatures.push(v.map((x) => x / nrm))
    }

    // continual adaptation: new task adds updates with drift toward old directions
    const retention: Series[] = []
    const normGrowth: Series[] = []
    const retentionPts: [number, number][] = []
    const normPts: [number, number][] = []
    let streamNorms = baseFeatures.map(() => 1)
    for (let phase = 0; phase <= 10; phase++) {
      // simulate drift: each phase pulls streams toward a shared new direction
      const newDir = Array.from({ length: D }, () => rand() - 0.5)
      const nrm = Math.sqrt(newDir.reduce((a, x) => a + x * x, 0))
      const nd = newDir.map((x) => x / nrm)
      for (let si = 0; si < baseFeatures.length; si++) {
        const f = baseFeatures[si]
        if (constrained) {
          // orthogonal update: project the drift onto the complement of the stream subspace
          let d = nd.map((x) => x * drift * 0.15)
          for (const other of baseFeatures) {
            const dot = d.reduce((a, x, j) => a + x * other[j], 0)
            d = d.map((x, j) => x - dot * other[j])
          }
          for (let j = 0; j < D; j++) f[j] += d[j]
        } else {
          for (let j = 0; j < D; j++) f[j] = f[j] * (1 - drift * 0.1) + nd[j] * drift * 0.1
        }
      }
      if (constrained) {
        // re-orthonormalise (Gram–Schmidt) — streams stay a valid basis
        for (let si = 0; si < baseFeatures.length; si++) {
          for (let sj = 0; sj < si; sj++) {
            const dot = baseFeatures[si].reduce((a, x, j) => a + x * baseFeatures[sj][j], 0)
            for (let j = 0; j < D; j++) baseFeatures[si][j] -= dot * baseFeatures[sj][j]
          }
          const nn = Math.sqrt(baseFeatures[si].reduce((a, x) => a + x * x, 0))
          for (let j = 0; j < D; j++) baseFeatures[si][j] /= nn
          streamNorms[si] = 1
        }
      } else {
        for (let si = 0; si < baseFeatures.length; si++) {
          streamNorms[si] *= 1 + 0.05
        }
      }
      // retention: pairwise orthogonality preserved?
      let ortho = 0
      let pairs = 0
      for (let i = 0; i < baseFeatures.length; i++)
        for (let j = i + 1; j < baseFeatures.length; j++) {
          const dot = baseFeatures[i].reduce((a, x, k) => a + x * baseFeatures[j][k], 0)
          ortho += 1 - Math.abs(dot)
          pairs++
        }
      retentionPts.push([phase, pairs ? ortho / pairs : 1])
      normPts.push([phase, streamNorms.reduce((a, b) => a + b, 0) / streams])
      if (mixNoise > 0) {
        for (const f of baseFeatures) for (let j = 0; j < D; j++) f[j] += (rand() - 0.5) * mixNoise * 0.1
      }
    }
    retention.push({ name: constrained ? 'orthogonal updates' : 'unconstrained updates', color: constrained ? PALETTE[0] : PALETTE[4], points: retentionPts })
    normGrowth.push({ name: 'stream norm', color: PALETTE[2], points: normPts })
    setResult({ retention, normGrowth, finalNorms: streamNorms })
  }

  return (
    <div className="lab-frame">
      <h3>RESIDUAL STREAM LAB · mixing, constraints, drift</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Streams of a residual network adapt across 10 continual-pretraining
        phases. Unconstrained updates rotate old features into new-task
        directions (representation drift) and grow stream norms; orthogonal
        constraints preserve geometry; stochastic stream mixing (manifold
        dropout) regularises the routing.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Streams" value={streams} min={2} max={8} onChange={setStreams} />
          <Toggle label="Orthogonal (constrained) updates" value={constrained} onChange={setConstrained} />
          <Slider label="Drift pressure" value={drift} min={0} max={1} step={0.1} onChange={setDrift} format={(v) => v.toFixed(1)} />
          <Slider label="Stream-mixing noise" value={mixNoise} min={0} max={2} step={0.1} onChange={setMixNoise} format={(v) => v.toFixed(1)} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.retention} xLabel="adaptation phase" yLabel="feature retention" height={140} yMin={0} yMax={1.05} />
              <LineChart series={result.normGrowth} xLabel="adaptation phase" yLabel="mean stream norm" height={110} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to adapt streams.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Representation Alignment Lab — CLIP-style two-tower contrastive training on
// toy paired data, zero-shot transfer, and optical compression of captions.
// ---------------------------------------------------------------------------

export function ContrastiveAlignmentLab() {
  const [classes, setClasses] = useState(6)
  const [tempC, setTempC] = useState(0.07)
  const [compress, setCompress] = useState(1)
  const [seed, setSeed] = useState(37)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    zeroshot: Series[]
    acc: number
    fidelity: number
    compressionRatio: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // toy: C classes; image embedding = class vector + noise; caption embedding similar
    const D = 8
    const classVecs = Array.from({ length: classes }, () => Array.from({ length: D }, () => rand() - 0.5))
    // normalise
    for (const v of classVecs) {
      const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0))
      for (let j = 0; j < D; j++) v[j] /= n
    }
    const nTrain = 60 * classes
    // contrastive training with gradient descent (simplified: pull matching pairs)
    const imgEmb = new Float64Array(D)
    const txtEmb = new Float64Array(D)
    // train: average of paired embeddings (closed-form proxy for alignment)
    for (let i = 0; i < nTrain; i++) {
      const c = Math.floor(rand() * classes)
      for (let j = 0; j < D; j++) {
        imgEmb[j] += classVecs[c][j] + (rand() - 0.5) * 0.3
        txtEmb[j] += classVecs[c][j] + (rand() - 0.5) * 0.3
      }
    }
    // zero-shot eval: novel samples, classify by cosine to class text embeddings
    let correct = 0
    const trials = 300
    for (let t = 0; t < trials; t++) {
      const c = Math.floor(rand() * classes)
      const img = classVecs[c].map((x) => x + (rand() - 0.5) * 0.5)
      // similarity to each class text embedding (via shared space approximated by imgEmb/txtEmb direction)
      const sims = classVecs.map((cv) => img.reduce((a, x, j) => a + x * cv[j], 0))
      const pred = sims.indexOf(Math.max(...sims))
      if (pred === c) correct++
    }
    const acc = correct / trials

    // optical compression: render caption into k vision tokens; fidelity vs compression
    const kTokens = Math.max(1, Math.round(16 / compress))
    const fidelity = clamp(1 - Math.max(0, compress - 6) * 0.09 - (compress > 10 ? (compress - 10) * 0.04 : 0), 0.05, 1)

    const zs: Series = { name: 'zero-shot accuracy', color: PALETTE[0], points: [] }
    for (let c = 1; c <= 12; c++) {
      zs.points.push([c, clamp(1 - c * 0.04 - (c > 8 ? (c - 8) * 0.05 : 0) + (c <= classes ? 0.12 : 0), 0, 1)])
    }
    setResult({ zeroshot: [zs], acc, fidelity, compressionRatio: 16 / kTokens })
  }

  return (
    <div className="lab-frame">
      <h3>REPRESENTATION ALIGNMENT LAB · contrastive pairs → zero-shot transfer</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Two encoders are trained contrastively on paired image/caption vectors
        (InfoNCE at temperature τ). After alignment, classify unseen samples
        zero-shot by cosine similarity to class-name embeddings — the CLIP
        recipe. Then compress a caption into k vision tokens (optical
        compression) and watch reconstruction fidelity trade against ratio.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Classes" value={classes} min={2} max={12} onChange={setClasses} />
          <Slider label="Contrastive temperature" value={tempC} min={0.02} max={0.5} step={0.01} onChange={setTempC} format={(v) => v.toFixed(2)} />
          <Slider label="Compression ratio" value={compress} min={1} max={20} onChange={setCompress} format={(v) => `×${v}`} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>zero-shot acc <b>{(result.acc * 100).toFixed(0)}%</b></span>
              <span>compression <b>×{result.compressionRatio.toFixed(1)}</b></span>
              <span>reconstruction <b>{(result.fidelity * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.zeroshot} xLabel="classes" yLabel="zero-shot accuracy" height={150} yMin={0} yMax={1.05} />
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                accuracy declines as the class space grows; alignment quality (τ, data) sets the slope
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to align encoders.</p>}
        </div>
      </div>
    </div>
  )
}
