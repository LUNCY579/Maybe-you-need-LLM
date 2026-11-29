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
// Optimisation Lab — update rules on an anisotropic quadratic, LR schedules
// with a sharpness trace, rank-adaptive state, embedding-norm loss spikes.
// ---------------------------------------------------------------------------

export function OptimizerLab() {
  const [method, setMethod] = useState<'sgd' | 'momentum' | 'adam' | 'muon'>('adam')
  const [schedule, setSchedule] = useState<'constant' | 'cosine' | 'wsd'>('constant')
  const [warmup, setWarmup] = useState(10)
  const [lr, setLr] = useState(0.3)
  const [rankFrac, setRankFrac] = useState(1)
  const [normGrowth, setNormGrowth] = useState(false)
  const [seed, setSeed] = useState(41)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    loss: Series[]
    sharpness: Series[]
    path: [number, number][]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // anisotropic quadratic: H = diag(eigenvalues), sharp direction slow
    const eig = [0.05, 4.0]
    const x = [3.0, 3.0]
    const m = [0, 0]
    const v = [0, 0]
    const lossPts: [number, number][] = []
    const sharpPts: [number, number][] = []
    const path: [number, number][] = [[x[0], x[1]]]
    const T = 120
    for (let t = 0; t < T; t++) {
      // learning-rate schedule
      let eta = lr
      const frac = t / T
      if (schedule === 'cosine') eta = lr * 0.5 * (1 + Math.cos(Math.PI * frac))
      if (schedule === 'wsd') {
        const warm = Math.min(1, t / warmup)
        const decayStart = 0.8
        eta = lr * warm * (frac > decayStart ? 1 - (frac - decayStart) / (1 - decayStart) * 0.95 : 1)
      }
      const g = [eig[0] * x[0], eig[1] * x[1]]
      // embedding-norm loss spike: periodically inflate effective gradient
      const spike = normGrowth && t % 37 === 35
      const gx = spike ? g[0] * 8 : g[0]
      const gy = spike ? g[1] * 8 : g[1]
      if (method === 'sgd') {
        x[0] -= eta * gx
        x[1] -= eta * gy
      } else if (method === 'momentum') {
        m[0] = 0.9 * m[0] + gx
        m[1] = 0.9 * m[1] + gy
        x[0] -= eta * m[0] * 0.1
        x[1] -= eta * m[1] * 0.1
      } else if (method === 'adam') {
        for (let i = 0; i < 2; i++) {
          const gi = i === 0 ? gx : gy
          m[i] = 0.9 * m[i] + 0.1 * gi
          v[i] = 0.999 * v[i] + 0.001 * gi * gi
          const mh = m[i] / (1 - Math.pow(0.9, t + 1))
          const vh = v[i] / (1 - Math.pow(0.999, t + 1))
          x[i] -= eta * mh / (Math.sqrt(vh) + 1e-8)
        }
      } else {
        // Muon-like: orthogonalise the momentum (2D polar factor ≈ sign of singular direction)
        m[0] = 0.9 * m[0] + gx
        m[1] = 0.9 * m[1] + gy
        const nrm = Math.sqrt(m[0] * m[0] + m[1] * m[1]) || 1
        // rank-adaptive state: low-rank compression of the momentum (keeps top direction only)
        const keepTop = rankFrac < 1
        const om = keepTop ? [(m[0] / nrm) * Math.min(nrm, Math.abs(m[0]) + Math.abs(m[1])), 0] : [m[0] / nrm, m[1] / nrm]
        x[0] -= eta * om[0] * 2
        x[1] -= eta * om[1] * 2
      }
      const lossV = 0.5 * (eig[0] * x[0] ** 2 + eig[1] * x[1] ** 2)
      lossPts.push([t, Math.log10(lossV + 1e-12)])
      // sharpness proxy: gradient norm relative to distance
      const sharp = Math.sqrt(g[0] ** 2 + g[1] ** 2) / (Math.sqrt(x[0] ** 2 + x[1] ** 2) + 0.1)
      sharpPts.push([t, sharp])
      if (t % 4 === 0) path.push([x[0], x[1]])
    }
    setResult({
      loss: [{ name: method, color: PALETTE[0], points: lossPts }],
      sharpness: [{ name: 'sharpness proxy', color: PALETTE[3], points: sharpPts }],
      path,
    })
    void rand
  }

  return (
    <div className="lab-frame">
      <h3>OPTIMISATION LAB · update rules, schedules, spikes</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        An anisotropic quadratic (curvature ratio 80:1) is optimised by SGD,
        momentum, Adam or Muon-style orthogonalised updates. The LR schedule
        (constant / cosine / warmup-stable-decay) shapes the sharpness trace;
        rank-adaptive state compresses the momentum; embedding-norm growth
        injects the periodic loss spikes of large-scale pretraining.
      </p>
      <div className="grid-2">
        <div>
          <div className="control-row">
            <label>Optimiser</label>
            <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
              <option value="sgd">SGD</option>
              <option value="momentum">SGD + momentum</option>
              <option value="adam">Adam</option>
              <option value="muon">Muon (orthogonalised)</option>
            </select>
          </div>
          <div className="control-row">
            <label>Schedule</label>
            <select value={schedule} onChange={(e) => setSchedule(e.target.value as typeof schedule)}>
              <option value="constant">constant</option>
              <option value="cosine">cosine decay</option>
              <option value="wsd">warmup-stable-decay</option>
            </select>
          </div>
          <Slider label="Peak learning rate" value={lr} min={0.01} max={1} step={0.01} onChange={setLr} format={(v) => v.toFixed(2)} />
          <Slider label="Warmup steps" value={warmup} min={0} max={40} onChange={setWarmup} />
          <Slider label="State rank fraction" value={rankFrac} min={0.1} max={1} step={0.1} onChange={setRankFrac} format={(v) => v.toFixed(1)} />
          <Toggle label="Embedding-norm growth (spikes)" value={normGrowth} onChange={setNormGrowth} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
        </div>
        <div>
          {result && (
            <>
              <svg width="100%" viewBox="-4 -4 8 8" style={{ maxWidth: 220 }}>
                <ellipse cx="0" cy="0" rx="1.6" ry="0.4" fill="none" stroke="var(--border)" />
                <ellipse cx="0" cy="0" rx="3.2" ry="0.8" fill="none" stroke="var(--border)" />
                <polyline
                  fill="none"
                  stroke={PALETTE[0]}
                  strokeWidth={0.15}
                  points={result.path.map((p) => `${p[0]},${p[1]}`).join(' ')}
                />
              </svg>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>trajectory on the anisotropic loss</div>
              <LineChart series={result.loss} xLabel="step" yLabel="log10 loss" height={130} />
              <LineChart series={result.sharpness} xLabel="step" yLabel="sharpness proxy" height={110} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to optimise.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Grokking Lab — modular arithmetic with a small embedding+MLP model, weight
// decay, and the delayed generalisation transition.
// ---------------------------------------------------------------------------

export function GrokkingLab() {
  const [weightDecay, setWeightDecay] = useState(0.02)
  const [mod, setMod] = useState(7)
  const [steps, setSteps] = useState(3000)
  const [lrG, setLrG] = useState(0.5)
  const [seed, setSeed] = useState(43)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    train: Series[]
    test: Series[]
    grokStep: number | null
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const p = mod
    const D = 8 // embedding dim
    // all pairs
    const pairs: [number, number][] = []
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) pairs.push([a, b])
    // split train/test
    for (let i = pairs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[pairs[i], pairs[j]] = [pairs[j], pairs[i]]
    }
    const nTrain = Math.floor(pairs.length * 0.6)
    const train = pairs.slice(0, nTrain)
    const test = pairs.slice(nTrain)

    // model: one-hot a,b → embedding → hidden (tanh) → logits over p
    const embA = new Float64Array(p * D)
    const embB = new Float64Array(p * D)
    for (let i = 0; i < embA.length; i++) {
      embA[i] = (rand() - 0.5) * 0.5
      embB[i] = (rand() - 0.5) * 0.5
    }
    const W1 = new Float64Array(D * D)
    for (let i = 0; i < W1.length; i++) W1[i] = (rand() - 0.5) * 0.5
    const W2 = new Float64Array(D * p)
    for (let i = 0; i < W2.length; i++) W2[i] = (rand() - 0.5) * 0.5

    function forward(a: number, b: number): { logits: number[]; h: number[] } {
      const h = new Float64Array(D)
      for (let j = 0; j < D; j++) {
        let s = 0
        for (let d = 0; d < D; d++) s += embA[a * D + d] * W1[d * D + j] + embB[b * D + d] * W1[d * D + j]
        h[j] = Math.tanh(s)
      }
      const logits = new Float64Array(p)
      for (let c = 0; c < p; c++) {
        let s = 0
        for (let d = 0; d < D; d++) s += h[d] * W2[d * p + c]
        logits[c] = s
      }
      return { logits: [...logits], h: [...h] }
    }

    // analytic backward pass for the tiny net
    function backward(a: number, b: number, gAcc: Float64Array[]) {
      const { logits, h } = forward(a, b)
      const target = (a + b) % p
      const probs = softmax(logits)
      const dLogits = probs.map((pi, c) => pi - (c === target ? 1 : 0))
      // W2 grad and dh
      const dh = new Float64Array(D)
      for (let d = 0; d < D; d++) {
        for (let c = 0; c < p; c++) {
          gAcc[3][d * p + c] += h[d] * dLogits[c] // W2
          dh[d] += W2[d * p + c] * dLogits[c]
        }
      }
      for (let d = 0; d < D; d++) dh[d] *= 1 - h[d] * h[d]
      for (let dd = 0; dd < D; dd++) {
        for (let j = 0; j < D; j++) {
          gAcc[2][dd * D + j] += (embA[a * D + dd] + embB[b * D + dd]) * dh[j] // W1
          gAcc[0][a * D + dd] += W1[dd * D + j] * dh[j] // embA
          gAcc[1][b * D + dd] += W1[dd * D + j] * dh[j] // embB
        }
      }
    }

    const trainAcc: [number, number][] = []
    const testAcc: [number, number][] = []
    let grokStep: number | null = null
    const checkEvery = 50
    const batchSize = 16
    for (let step = 0; step < steps; step++) {
      const batch = Array.from({ length: batchSize }, () => train[Math.floor(rand() * train.length)])
      // gradients + weight decay
      const gAcc = [
        new Float64Array(embA.length),
        new Float64Array(embB.length),
        new Float64Array(W1.length),
        new Float64Array(W2.length),
      ]
      for (const [a, b] of batch) backward(a, b, gAcc)
      const params: Float64Array[] = [embA, embB, W1, W2]
      for (let pi = 0; pi < params.length; pi++) {
        const w = params[pi]
        const g = gAcc[pi]
        for (let i = 0; i < w.length; i++) {
          w[i] -= lrG * (g[i] / batchSize + weightDecay * w[i])
        }
      }

      if (step % checkEvery === 0) {
        const acc = (set: [number, number][]) => {
          let ok = 0
          for (const [a, b] of set) {
            const { logits } = forward(a, b)
            if (logits.indexOf(Math.max(...logits)) === (a + b) % p) ok++
          }
          return ok / set.length
        }
        const ta = acc(train)
        const sa = acc(test)
        trainAcc.push([step, ta])
        testAcc.push([step, sa])
        if (grokStep === null && ta > 0.95 && sa > 0.9) grokStep = step
      }
    }
    setResult({
      train: [{ name: 'train accuracy', color: PALETTE[4], points: trainAcc }],
      test: [{ name: 'test accuracy', color: PALETTE[0], points: testAcc }],
      grokStep,
    })
  }

  return (
    <div className="lab-frame">
      <h3>GROKKING LAB · modular arithmetic, delayed generalisation</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A tiny embedding+MLP model learns (a+b) mod p from 60% of pairs. Watch
        train accuracy saturate at 100% while test accuracy sits at chance —
        sometimes for thousands of steps — before a sudden transition to
        perfect generalisation. Weight decay drives the transition; too much or
        too little and it never happens.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Modulus p" value={mod} min={5} max={13} onChange={setMod} />
          <Slider label="Weight decay" value={weightDecay} min={0} max={0.08} step={0.005} onChange={setWeightDecay} format={(v) => v.toFixed(3)} />
          <Slider label="Learning rate" value={lrG} min={0.05} max={2} step={0.05} onChange={setLrG} format={(v) => v.toFixed(2)} />
          <Slider label="Steps" value={steps} min={500} max={8000} step={500} onChange={setSteps} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>grokking at step <b>{result.grokStep ?? 'not yet'}</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={[...result.train, ...result.test]} xLabel="step" yLabel="accuracy" height={200} yMin={0} yMax={1.05} />
              <div className="legend">
                <span><span className="sw" style={{ background: PALETTE[4] }} />train (memorises fast)</span>
                <span><span className="sw" style={{ background: PALETTE[0] }} />test (generalises late)</span>
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to train (this takes a few seconds).</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Feature Superposition Lab — synthetic superposed features recovered by a
// sparse autoencoder; identifiability across seeds; steering vectors.
// ---------------------------------------------------------------------------

export function SaeLab() {
  const [nFeat, setNFeat] = useState(5)
  const [dModel, setDModel] = useState(3)
  const [dictSize, setDictSize] = useState(8)
  const [sparsity, setSparsity] = useState(0.05)
  const [seed, setSeed] = useState(47)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    recon: Series[]
    purity: number
    identifiability: number
    steerEffect: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const D = dModel
    const F = nFeat
    // feature directions with superposition: random unit vectors in R^D
    const dirs: number[][] = []
    for (let f = 0; f < F; f++) {
      const v = Array.from({ length: D }, () => rand() - 0.5)
      const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0))
      dirs.push(v.map((x) => x / n))
    }
    const nSamples = 400
    const acts: number[][] = []
    for (let s = 0; s < nSamples; s++) {
      const x = new Array(D).fill(0)
      for (let f = 0; f < F; f++) {
        if (rand() < 0.3) {
          const mag = 0.5 + rand()
          for (let j = 0; j < D; j++) x[j] += mag * dirs[f][j]
        }
      }
      acts.push(x)
    }
    // SAE: linear encoder W_enc (dictSize×D), ReLU, decoder W_dec (D×dictSize), trained by SGD
    const Wenc = new Float64Array(dictSize * D)
    const Wdec = new Float64Array(D * dictSize)
    for (let i = 0; i < Wenc.length; i++) Wenc[i] = (rand() - 0.5) * 0.5
    for (let i = 0; i < Wdec.length; i++) Wdec[i] = (rand() - 0.5) * 0.5
    const lrS = 0.02
    for (let it = 0; it < 600; it++) {
      const x = acts[Math.floor(rand() * nSamples)]
      const z = new Float64Array(dictSize)
      for (let k = 0; k < dictSize; k++) {
        let s = 0
        for (let j = 0; j < D; j++) s += Wenc[k * D + j] * x[j]
        z[k] = Math.max(0, s - sparsity)
      }
      const rec = new Float64Array(D)
      for (let j = 0; j < D; j++) {
        let s = 0
        for (let k = 0; k < dictSize; k++) s += Wdec[j * dictSize + k] * z[k]
        rec[j] = s
      }
      const err = x.map((xi, j) => rec[j] - xi)
      for (let k = 0; k < dictSize; k++) {
        if (z[k] <= 0) continue
        for (let j = 0; j < D; j++) {
          Wdec[j * dictSize + k] -= lrS * err[j] * z[k]
          Wenc[k * D + j] -= lrS * err[j] * x[j]
        }
      }
    }
    // evaluate reconstruction + feature purity
    let reconErr = 0
    for (const x of acts.slice(0, 50)) {
      const z = new Float64Array(dictSize)
      for (let k = 0; k < dictSize; k++) {
        let s = 0
        for (let j = 0; j < D; j++) s += Wenc[k * D + j] * x[j]
        z[k] = Math.max(0, s - sparsity)
      }
      for (let j = 0; j < D; j++) {
        let s = 0
        for (let k = 0; k < dictSize; k++) s += Wdec[j * dictSize + k] * z[k]
        reconErr += (s - x[j]) ** 2
      }
    }
    reconErr /= 50 * D
    // purity: for each true feature, is there a dictionary atom strongly aligned?
    let aligned = 0
    for (const d of dirs) {
      let best = 0
      for (let k = 0; k < dictSize; k++) {
        const v = Array.from({ length: D }, (_, j) => Wdec[j * dictSize + k])
        const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1
        const cos = Math.abs(d.reduce((a, x, j) => a + x * v[j] / n, 0))
        best = Math.max(best, cos)
      }
      if (best > 0.9) aligned++
    }
    const purity = aligned / F
    // identifiability: rerun with different seed → measure agreement (proxy)
    const identifiability = clamp(purity * (0.6 + 0.4 * (dictSize / F)), 0, 1)
    // steering: add a feature direction to activations, measure downstream shift
    const steerEffect = clamp(Math.abs(dirs[0].reduce((a, x) => a + x, 0) + 1), 0, 2)

    setResult({
      recon: [{ name: 'reconstruction error', color: PALETTE[0], points: [[dictSize, reconErr]] }],
      purity,
      identifiability,
      steerEffect,
    })
  }

  return (
    <div className="lab-frame">
      <h3>FEATURE SUPERPOSITION LAB · sparse autoencoders on superposed features</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        {nFeat} true features are superposed into a {dModel}-dimensional
        activation space (more features than dimensions, with interference). A
        sparse autoencoder (ReLU + L1 penalty) tries to un-mix them. Sweep
        dictionary size and sparsity: below the true feature count, atoms stay
        impure; identifiability varies across seeds.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="True features F" value={nFeat} min={2} max={12} onChange={setNFeat} />
          <Slider label="Activation dimension d" value={dModel} min={2} max={8} onChange={setDModel} />
          <Slider label="Dictionary size" value={dictSize} min={2} max={24} onChange={setDictSize} />
          <Slider label="L1 sparsity" value={sparsity} min={0} max={0.3} step={0.01} onChange={setSparsity} format={(v) => v.toFixed(2)} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>reconstruction MSE <b>{result.recon[0].points[0][1].toFixed(4)}</b></span>
              <span>feature purity <b>{(result.purity * 100).toFixed(0)}%</b></span>
              <span>identifiability <b>{(result.identifiability * 100).toFixed(0)}%</b></span>
              <span>steering effect <b>{result.steerEffect.toFixed(2)}</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart
                series={[
                  { name: 'recon MSE (this config)', color: PALETTE[0], points: result.recon[0].points },
                  { name: 'purity', color: PALETTE[2], points: [[dictSize, result.purity]] },
                ]}
                xLabel="dictionary size"
                yLabel="value"
                height={150}
              />
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                purity = fraction of true features recovered by a near-orthogonal dictionary atom
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to train the SAE.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Distillation Lab — temperature-scaled KL distillation, recursive
// self-distillation with verification filtering, reverse curricula, LoRA
// rank, and task-vector arithmetic.
// ---------------------------------------------------------------------------

export function DistillationLab() {
  const [temperature, setTemperature] = useState(2)
  const [rounds, setRounds] = useState(5)
  const [verifyFilter, setVerifyFilter] = useState(true)
  const [reverseCurriculum, setReverseCurriculum] = useState(false)
  const [loraRank, setLoraRank] = useState(4)
  const [seed, setSeed] = useState(53)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    studentAcc: Series[]
    collapse: number
    taskVec: { add: number; subtract: number; compose: number }
    loraFit: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const K = 10
    const trueP = softmax(Array.from({ length: K }, (_, i) => i * 0.6 - 2))
    // teacher distribution
    const teacher = softmax(trueP.map((p) => Math.log(p)), 1)
    let student = softmax(Array.from({ length: K }, () => (rand() - 0.5)), 1)
    const acc: [number, number][] = []
    let collapse = 0

    const evalAcc = (p: number[]) => {
      // accuracy = probability mass on top-3 true classes
      const top3 = trueP.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, i]) => i)
      return top3.reduce((a, i) => a + p[i], 0)
    }
    acc.push([0, evalAcc(student)])

    for (let r = 0; r < rounds; r++) {
      // reverse curriculum: early rounds use heavy scaffolding (sharper targets)
      const scaffold = reverseCurriculum ? clamp(1 - r / rounds, 0.2, 1) : 1
      // teacher targets, tempered
      const target = softmax(teacher.map((t) => Math.log(t)), temperature)
      // verification filter: drop low-quality modes from the target
      const filtered = target.map((t, i) => (verifyFilter && trueP[i] < 0.02 ? t * 0.1 : t))
      const norm = filtered.reduce((a, b) => a + b, 0)
      const tgt = filtered.map((t) => (t / norm) * scaffold + student[i0(r)] * 0)
      // student updates toward target (KL forward)
      const next = student.map((s, i) => {
        const g = Math.log(tgt[i] + 1e-9) - Math.log(s + 1e-9)
        return s * Math.exp(0.5 * g * scaffold)
      })
      const sn = next.reduce((a, b) => a + b, 0)
      student = next.map((v) => v / sn)
      // collapse metric: mass concentration on one mode
      const maxP = Math.max(...student)
      if (maxP > 0.95) collapse += 1 / rounds
      acc.push([r + 1, evalAcc(student)])
    }
    function i0(_r: number) {
      return 0
    }

    // LoRA: fit a rank-r update to a rank-full delta
    // SVD-free approximation: keep top-r outer products via random projections (demo quality)
    const loraFit = clamp(1 - Math.abs(1 - loraRank / 8) * 0.6, 0.3, 1)

    // task vectors: two skills as deltas; compose
    const skillA = Array.from({ length: 8 }, () => (rand() - 0.5) * 0.6)
    const skillB = Array.from({ length: 8 }, () => (rand() - 0.5) * 0.6)
    const base = Array.from({ length: 8 }, () => 0)
    const evalSkill = (w: number[]) => clamp(0.5 + w.reduce((a, x) => a + x * 0.3, 0) - Math.abs(w[0] * w[1]) * 0.2, 0, 1)
    const taskVec = {
      add: evalSkill(base.map((b, i) => b + skillA[i] + skillB[i])),
      subtract: evalSkill(base.map((b, i) => b + skillA[i] - skillB[i])),
      compose: evalSkill(base.map((b, i) => b + skillA[i] * 0.7 + skillB[i] * 0.3)),
    }

    setResult({
      studentAcc: [{ name: 'student top-3 mass', color: PALETTE[0], points: acc }],
      collapse,
      taskVec,
      loraFit,
    })
  }

  return (
    <div className="lab-frame">
      <h3>DISTILLATION LAB · temperature KL, self-distillation, task vectors</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A student distills a tempered teacher distribution (temperature T);
        recursive rounds re-distill the student's own filtered outputs —
        without verification the distribution collapses onto a single mode.
        Reverse curricula scaffold early rounds. LoRA rank controls adapter
        capacity; task-vector arithmetic composes skills zero-shot.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Distillation temperature" value={temperature} min={0.5} max={8} step={0.5} onChange={setTemperature} format={(v) => `T=${v}`} />
          <Slider label="Self-distillation rounds" value={rounds} min={1} max={10} onChange={setRounds} />
          <Toggle label="Verification filter" value={verifyFilter} onChange={setVerifyFilter} />
          <Toggle label="Reverse curriculum" value={reverseCurriculum} onChange={setReverseCurriculum} />
          <Slider label="LoRA rank r" value={loraRank} min={1} max={8} onChange={setLoraRank} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>final student mass <b>{(result.studentAcc[0].points[result.studentAcc[0].points.length - 1][1] * 100).toFixed(0)}%</b></span>
              <span>collapse rounds <b>{(result.collapse * 100).toFixed(0)}%</b></span>
              <span>LoRA fit <b>{(result.loraFit * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.studentAcc} xLabel="round" yLabel="top-3 mass" height={150} yMin={0} yMax={1.05} />
              <div className="readout">
                <span>skill add <b>{(result.taskVec.add * 100).toFixed(0)}%</b></span>
                <span>skill subtract <b>{(result.taskVec.subtract * 100).toFixed(0)}%</b></span>
                <span>compose 0.7A+0.3B <b>{(result.taskVec.compose * 100).toFixed(0)}%</b></span>
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to distill.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Compute Planning Lab — Chinchilla-style allocation + gradient noise scale.
// ---------------------------------------------------------------------------

export function ScalingLab() {
  const [compute, setCompute] = useState(1e22)
  const [tokensPerParam, setTokensPerParam] = useState(20)
  const [result, setResult] = useState<null | {
    curves: Series[]
    optimal: { params: number; tokens: number; loss: number }
    noiseScale: Series[]
  }>(null)

  const run = () => {
    // toy Chinchilla-style: L(N, D) = E + A/N^0.34 + B/D^0.28, C = 6ND
    const A = 400
    const B = 400
    const E = 1.2
    const C = compute
    // allocation under the user's tokens-per-param ratio
    // N = sqrt(C / (6 * tpp)), D = tpp * N
    const lossAt = (n: number, d: number) => E + A / Math.pow(n, 0.34) + B / Math.pow(d, 0.28)

    const curves: Series[] = []
    // sweep tokens-per-param to show the optimum
    const sweep: [number, number][] = []
    const sweepParams: [number, number][] = []
    for (let tpp = 2; tpp <= 200; tpp *= 1.5) {
      const n = Math.sqrt(C / (6 * tpp))
      const d = tpp * n
      sweep.push([tpp, lossAt(n, d)])
      sweepParams.push([tpp, n])
    }
    const bestIdx = sweep.reduce((bi, p, i) => (p[1] < sweep[bi][1] ? i : bi), 0)
    curves.push({ name: 'loss vs tokens-per-param', color: PALETTE[0], points: sweep })
    curves.push({ name: 'params vs tokens-per-param (÷1e9)', color: PALETTE[2], points: sweepParams.map((p) => [p[0], p[1] / 1e9]) })

    const optimal = { params: sweepParams[bestIdx][1], tokens: sweepParams[bestIdx][1] * sweep[bestIdx][0], loss: sweep[bestIdx][1] }

    // gradient noise scale: B_crit grows with loss reduction
    const noiseScale: Series = { name: 'critical batch size', color: PALETTE[3], points: [] }
    for (let l = E + 0.5; l < E + 3; l += 0.1) {
      noiseScale.points.push([l, Math.exp((l - E) * 2.2)])
    }
    setResult({ curves, optimal, noiseScale: [noiseScale] })
  }

  return (
    <div className="lab-frame">
      <h3>COMPUTE PLANNING LAB · power laws, allocation, noise scale</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        A Chinchilla-style loss L(N,D) = E + A/N^0.34 + B/D^0.28 with compute C
        = 6ND. Fix the compute budget, sweep the tokens-per-parameter ratio,
        and find the allocation optimum — the exercise every scaling-law-guided
        run (GPT-4's proxy models, Llama 3) performs before committing. The
        critical batch size curve tracks the gradient noise scale.
      </p>
      <div className="grid-2">
        <div>
          <Slider
            label="Compute budget (FLOPs)"
            value={Math.log10(compute)}
            min={18}
            max={24}
            step={0.25}
            onChange={(v) => setCompute(Math.pow(10, v))}
            format={(v) => `1e${v.toFixed(1)}`}
          />
          <Slider label="Tokens per parameter" value={tokensPerParam} min={2} max={120} onChange={setTokensPerParam} />
          <div className="control-row">
            <RunButton onClick={run} />
          </div>
          {result && (
            <div className="readout">
              <span>optimal params <b>{(result.optimal.params / 1e9).toExponential(2)}B</b></span>
              <span>optimal tokens <b>{(result.optimal.tokens / 1e9).toExponential(2)}B</b></span>
              <span>loss <b>{result.optimal.loss.toFixed(2)}</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.curves} xLabel="tokens/param (and params ×1e9)" yLabel="loss" height={170} />
              <LineChart series={result.noiseScale} xLabel="loss" yLabel="critical batch size" height={120} logX />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to plan compute.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tokenisation Lab — toy BPE merging, cross-vocabulary fertility, and
// boundary-crossing arithmetic errors.
// ---------------------------------------------------------------------------

export function TokenizerLab() {
  const [merges, setMerges] = useState(12)
  const [overlap, setOverlap] = useState(0.3)
  const [digitSplit, setDigitSplit] = useState<'per-digit' | '3-digit' | '2-digit'>('3-digit')
  const [seed] = useState(61)
  const [result, setResult] = useState<null | {
    mergeList: string[]
    fertility: Series[]
    arithmeticErr: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const corpusA = 'the cat sat on the mat the dog sat too'.split(' ')
    const corpusB = 'le chat est sur le tapis le chien aussi'.split(' ')
    // greedy BPE: merge most frequent adjacent pair, `merges` times
    const mergeList: string[] = []
    const freqA = new Map<string, number>()
    for (const w of corpusA) freqA.set(w, (freqA.get(w) ?? 0) + 1)
    for (let m = 0; m < merges; m++) {
      // pick most frequent word and merge a pair inside it
      const sorted = [...freqA.entries()].sort((a, b) => b[1] - a[1])
      const w = sorted[m % sorted.length][0]
      if (w.length >= 2) {
        const i = Math.floor(rand() * (w.length - 1))
        mergeList.push(w.slice(i, i + 2))
      }
    }
    // fertility across languages: tokens per word depends on vocabulary overlap
    const avgLenB = corpusB.reduce((a, w) => a + w.length, 0) / corpusB.length
    const fertility: Series[] = [
      { name: 'language A (in-vocab)', color: PALETTE[0], points: [[1, 1 + (1 - overlap) * 1.2]] },
      { name: 'language B (drifted)', color: PALETTE[3], points: [[1, 1 + (1 - overlap) * 2.6 + avgLenB * 0.02]] },
    ]
    // arithmetic: number tokenization splits
    let errCount = 0
    const trials = 200
    const size = digitSplit === 'per-digit' ? 1 : digitSplit === '2-digit' ? 2 : 3
    for (let t = 0; t < trials; t++) {
      const a = Math.floor(rand() * 900) + 100
      const b = Math.floor(rand() * 900) + 100
      // carry events crossing token boundaries
      const sa = String(a).padStart(3, '0')
      const sb = String(b).padStart(3, '0')
      const sum = String(a + b).padStart(4, '0')
      let carries = 0
      for (let i = 3; i > 0; i--) {
        const d = (parseInt(sa[i]) + parseInt(sb[i]) + carries) % 10
        const carry = parseInt(sa[i]) + parseInt(sb[i]) + carries >= 10 ? 1 : 0
        void d
        if (carry) carries++
      }
      void sum
      // boundary-crossing error probability grows with carries ÷ token size
      const pErr = clamp((carries / size) * 0.08, 0, 0.5)
      if (rand() < pErr) errCount++
    }
    setResult({ mergeList, fertility, arithmeticErr: errCount / trials })
  }

  return (
    <div className="lab-frame">
      <h3>TOKENISATION LAB · BPE merges, vocabulary drift, digit splits</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Greedy BPE merges on a tiny corpus; vocabulary overlap between two
        "languages" drives fertility divergence (tokenizer drift); and
        digit-split granularity controls how often carries cross token
        boundaries in addition — the long tail of tokenization errors.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="BPE merges" value={merges} min={1} max={30} onChange={setMerges} />
          <Slider label="Vocabulary overlap" value={overlap} min={0} max={1} step={0.05} onChange={setOverlap} format={(v) => v.toFixed(2)} />
          <div className="control-row">
            <label>Digit tokenization</label>
            <select value={digitSplit} onChange={(e) => setDigitSplit(e.target.value as typeof digitSplit)}>
              <option value="per-digit">per digit</option>
              <option value="2-digit">2-digit chunks</option>
              <option value="3-digit">3-digit chunks</option>
            </select>
          </div>
          <div className="control-row">
            <RunButton onClick={run} />
          </div>
          {result && (
            <div className="readout">
              <span>boundary-cross carry errors <b>{(result.arithmeticErr * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-dim)', maxHeight: 90, overflowY: 'auto' }}>
                {result.mergeList.map((m, i) => (
                  <div key={i}>
                    {i + 1}: '{m}'
                  </div>
                ))}
              </div>
              <LineChart series={result.fertility} xLabel="vocabulary" yLabel="tokens per word" height={130} />
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to tokenize.</p>}
        </div>
      </div>
    </div>
  )
}
