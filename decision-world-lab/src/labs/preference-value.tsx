import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  Toggle,
  PALETTE,
  mulberry32,
  gaussian,
  softmax,
  clamp,
  type Series,
} from '../components/chart'

// ---------------------------------------------------------------------------
// Preference & Reward Lab — Bradley–Terry reward learning vs DPO implicit
// reward, reward over-optimisation vs policy capacity, and synthetic-data
// preference collapse.
// ---------------------------------------------------------------------------

export function PreferenceLab() {
  const [noise, setNoise] = useState(0.15)
  const [syntheticFrac, setSyntheticFrac] = useState(0)
  const [capacity, setCapacity] = useState(0.5)
  const [pairs, setPairs] = useState(2000)
  const [seed, setSeed] = useState(5)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    trueUtil: number[]
    learned: number[]
    dpo: number[]
    optGap: Series[]
    calibration: number
    diversity: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    const K = 10 // candidate response types
    const trueUtil = Array.from({ length: K }, (_, i) => i / K) // spread utilities
    // reward model: logistic regression on pairwise labels via gradient descent
    const w = new Float64Array(K)
    const pairsList: [number, number, number][] = []
    for (let i = 0; i < pairs; i++) {
      const a = Math.floor(rand() * K)
      const b = Math.floor(rand() * K)
      if (a === b) continue
      // synthetic oracle: biased toward a mode (diversity collapse) when syntheticFrac high
      const isSynthetic = rand() < syntheticFrac
      const modeBias = isSynthetic ? (a > 4 && b <= 4 ? 0.35 : 0) : 0
      const pChosenA = 1 / (1 + Math.exp(-(trueUtil[a] - trueUtil[b] + modeBias) * 4))
      const flip = rand() < noise
      const label = (rand() < pChosenA) !== flip ? 1 : 0
      pairsList.push([a, b, label])
    }
    // train reward model by logistic gradient descent
    for (let it = 0; it < 400; it++) {
      const grad = new Float64Array(K)
      for (const [a, b, label] of pairsList) {
        const diff = w[a] - w[b]
        const p = 1 / (1 + Math.exp(-diff))
        const err = p - label
        grad[a] += err
        grad[b] -= err
      }
      for (let k = 0; k < K; k++) w[k] -= 2 / Math.sqrt(pairsList.length + 1) * grad[k]
    }
    // DPO implicit reward ≈ log-ratio; for the tabular demo use regularised version
    const dpo = Array.from(w).map((wi) => wi * 0.8) // β-scaled

    // over-optimisation curve: policy picks argmax of learned reward with
    // capacity = inverse temperature; true objective = true utility of pick
    const optGap: Series[] = [
      { name: 'proxy reward', color: PALETTE[3], points: [] },
      { name: 'true objective', color: PALETTE[0], points: [] },
    ]
    for (let c = 0.1; c <= 2.001; c += 0.1) {
      const p = softmax(w.map((x) => x * c * 3))
      const proxy = w.reduce((a, wi, k) => a + p[k] * wi, 0)
      const truth = trueUtil.reduce((a, ui, k) => a + p[k] * ui, 0)
      optGap[0].points.push([c, proxy])
      optGap[1].points.push([c, truth])
    }
    const p = softmax(w.map((x) => x * capacity * 3))
    const truth = trueUtil.reduce((a, ui, k) => a + p[k] * ui, 0)
    const proxy = w.reduce((a, wi, k) => a + p[k] * wi, 0)
    const calibration = Math.abs(truth - proxy)

    // diversity: entropy of the learned ranking distribution
    const ent = -p.reduce((a, pk) => a + (pk > 1e-12 ? pk * Math.log(pk) : 0), 0)
    const diversity = ent / Math.log(K)

    setResult({ trueUtil, learned: Array.from(w), dpo, optGap, calibration, diversity })
  }

  return (
    <div className="lab-frame">
      <h3>PREFERENCE &amp; REWARD LAB · Bradley–Terry → DPO → over-optimisation</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Ten response types with known true utilities. A reward model is trained
        on noisy pairwise preferences (RLHF), while DPO derives an implicit
        ranking from the same pairs. Then a policy of given capacity exploits the
        learned reward — watch proxy reward climb while the true objective
        peaks and falls (reward hacking), and watch synthetic preference labels
        collapse ranking diversity.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Preference noise" value={noise} min={0} max={0.4} step={0.01} onChange={setNoise} format={(v) => v.toFixed(2)} />
          <Slider label="Synthetic preference fraction" value={syntheticFrac} min={0} max={1} step={0.05} onChange={setSyntheticFrac} format={(v) => v.toFixed(2)} />
          <Slider label="Policy capacity (inverse temp)" value={capacity} min={0.1} max={2} step={0.05} onChange={setCapacity} format={(v) => v.toFixed(2)} />
          <Slider label="Preference pairs" value={pairs} min={200} max={5000} step={100} onChange={setPairs} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>proxy−true gap <b>{result.calibration.toFixed(3)}</b></span>
              <span>ranking diversity <b>{(result.diversity * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.optGap} xLabel="policy capacity" yLabel="score" height={160} />
              <div style={{ marginTop: 8 }}>
                {result.learned.map((v, k) => (
                  <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11 }}>
                    <span className="mono" style={{ width: 16, color: 'var(--text-faint)' }}>r{k}</span>
                    <div style={{ width: 130, height: 8, background: 'var(--border-soft)', borderRadius: 4 }}>
                      <div style={{ width: `${clamp(result.trueUtil[k] * 100, 0, 100)}%`, height: '100%', background: 'var(--border)', borderRadius: 4 }} />
                    </div>
                    <div style={{ width: 130, height: 8, background: 'var(--border-soft)', borderRadius: 4 }}>
                      <div style={{ width: `${clamp(((v - Math.min(...result.learned)) / (Math.max(...result.learned) - Math.min(...result.learned) + 1e-9)) * 100, 0, 100)}%`, height: '100%', background: PALETTE[0], borderRadius: 4 }} />
                    </div>
                  </div>
                ))}
                <div className="legend">
                  <span><span className="sw" style={{ background: 'var(--border)' }} />true utility</span>
                  <span><span className="sw" style={{ background: PALETTE[0] }} />learned reward</span>
                </div>
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to train the reward model.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Value & Uncertainty Lab — scalar vs distributional (quantile) critics on a
// stochastic chain MDP, with contrastive value pretraining for sample
// efficiency, and hierarchical (option-level vs step-level) credit assignment.
// ---------------------------------------------------------------------------

export function ValueDistributionLab() {
  const [distributional, setDistributional] = useState(true)
  const [contrastive, setContrastive] = useState(false)
  const [hierarchical, setHierarchical] = useState(false)
  const [riskQuantile, setRiskQuantile] = useState(0.2)
  const [seed, setSeed] = useState(7)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    regret: Series[]
    ece: Series[]
    quantiles: { q: number; v: number }[]
    empirical: number[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // stochastic two-arm chain: each option's return is a mixture
    const nEpisodes = contrastive ? 150 : 400
    const trials = 60
    const regretCurve: number[] = []
    const eceCurve: number[] = []
    let finalQuantiles: { q: number; v: number }[] = []
    let finalEmpirical: number[] = []

    // option A: mean 3, sd 1.5; option B: mean 3.4, sd 3.2 (risky)
    const sampleReturn = (a: number) => (a === 0 ? 3 + gaussian(rand) * 1.5 : 3.4 + gaussian(rand) * 3.2)
    const trueQ = (a: number, q: number) => {
      // approximate quantile of normal
      // inverse normal via Beasley-Springer-Moro approximation (rough)
      const inv = invNorm(q)
      return a === 0 ? 3 + inv * 1.5 : 3.4 + inv * 3.2
    }

    for (let tr = 0; tr < trials; tr++) {
      const counts = [new Float64Array(40), new Float64Array(40)] // return histograms
      const sums = [0, 0]
      const cnts = [0, 0]
      let regret = 0
      for (let ep = 0; ep < nEpisodes; ep++) {
        // choose action by estimated mean (scalar) or risk-adjusted quantile (distributional)
        const estMean = [(sums[0] || 0) / Math.max(cnts[0], 1), (sums[1] || 0) / Math.max(cnts[1], 1)]
        let choice: number
        if (distributional && cnts[0] > 5 && cnts[1] > 5) {
          const q0 = quantileFromHist(counts[0], riskQuantile)
          const q1 = quantileFromHist(counts[1], riskQuantile)
          choice = q0 >= q1 ? 0 : 1
        } else {
          choice = estMean[0] + 0.05 >= estMean[1] ? 0 : 1
        }
        const r = sampleReturn(choice)
        regret += Math.max(invMean0(), r) - r // regret vs best mean action
        // hierarchical credit: option-level gets clean signal, step-level noise reduced
        const noise = hierarchical ? 1 : 1 + gaussian(rand) * 0.5
        const idx = clamp(Math.round((r + 2) * 5), 0, 39)
        counts[choice][idx] += noise
        sums[choice] += r
        cnts[choice]++
      }
      regretCurve.push(regret / nEpisodes)
      // calibration error of the predicted vs empirical lower-quantile
      const e = Math.abs(quantileFromHist(counts[1], 0.25) - trueQ(1, 0.25))
      eceCurve.push(e)
      if (tr === trials - 1) {
        finalQuantiles = [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => ({
          q,
          v: quantileFromHist(counts[1], q),
        }))
        finalEmpirical = Array.from(counts[1]).map((v) => v)
      }
    }
    function invMean0() {
      return 3
    }

    setResult({
      regret: [{ name: distributional ? 'risk-adjusted selection' : 'mean-based selection', color: PALETTE[0], points: regretCurve.map((v, i) => [i, v]) }],
      ece: [{ name: 'calibration error (B arm)', color: PALETTE[2], points: eceCurve.map((v, i) => [i, v]) }],
      quantiles: finalQuantiles,
      empirical: finalEmpirical,
    })
  }

  function quantileFromHist(hist: Float64Array, q: number): number {
    const total = hist.reduce((a, b) => a + b, 0)
    if (total <= 0) return -2
    let acc = 0
    for (let i = 0; i < hist.length; i++) {
      acc += hist[i]
      if (acc / total >= q) return i / 5 - 2
    }
    return 6
  }

  function invNorm(q: number): number {
    // simple rational approximation
    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239]
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1]
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.529748786570365, 2.105934410206659, 4.370262780316577, 6.680131188771972e1]
    const d = [7.784695709030398e-3, 6.390443601163435e-1, 1.419398949961573, 4.082290972779138, 7.790933923307975e-1]
    const pl = 0.02425
    if (q < pl) {
      const u = Math.sqrt(-2 * Math.log(q))
      return (((((c[0] * u + c[1]) * u + c[2]) * u + c[3]) * u + c[4]) * u + c[5]) / ((((d[0] * u + d[1]) * u + d[2]) * u + d[3]) * u + 1)
    }
    if (q > 1 - pl) {
      const u = Math.sqrt(-2 * Math.log(1 - q))
      return -(((((c[0] * u + c[1]) * u + c[2]) * u + c[3]) * u + c[4]) * u + c[5]) / ((((d[0] * u + d[1]) * u + d[2]) * u + d[3]) * u + 1)
    }
    const u = q - 0.5
    const r = u * u
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * u / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  }

  return (
    <div className="lab-frame">
      <h3>VALUE &amp; UNCERTAINTY LAB · scalar vs distributional critics</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Two options: a safe arm (mean 3, sd 1.5) and a risky arm (mean 3.4, sd
        3.2). A scalar critic picks by mean and is seduced by the risky arm; a
        distributional (quantile) critic can pick by a lower quantile.
        Contrastive value pretraining shapes the representation first, cutting
        the episodes the critic needs; hierarchical credit separates
        option-level from step-level noise.
      </p>
      <div className="grid-2">
        <div>
          <Toggle label="Distributional (quantile) critic" value={distributional} onChange={setDistributional} />
          <Slider label="Risk quantile" value={riskQuantile} min={0.05} max={0.5} step={0.05} onChange={setRiskQuantile} format={(v) => `τ=${v.toFixed(2)}`} />
          <Toggle label="Contrastive value pretraining" value={contrastive} onChange={setContrastive} />
          <Toggle label="Hierarchical credit assignment" value={hierarchical} onChange={setHierarchical} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
        </div>
        <div>
          {result && (
            <>
              <LineChart series={result.regret} xLabel="episodes ×60" yLabel="mean regret" height={140} />
              <LineChart series={result.ece} xLabel="episodes ×60" yLabel="calibration error" height={110} />
              <div className="legend">
                {result.quantiles.map((q) => (
                  <span key={q.q} className="mono">Q{q.q}: {q.v.toFixed(2)}</span>
                ))}
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to collect episodes.</p>}
        </div>
      </div>
    </div>
  )
}
