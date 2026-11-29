import { useEffect, useState } from 'react'
import {
  LineChart,
  RunButton,
  Slider,
  PALETTE,
  mulberry32,
  gaussian,
  softmax,
  type Series,
} from '../components/chart'

// ---------------------------------------------------------------------------
// Denoising Dynamics Lab — exact score-based reverse diffusion on a 2D
// Gaussian mixture; value-estimate denoising (latent reward diffusion view).
// ---------------------------------------------------------------------------

export function DiffusionLab() {
  const [nSteps, setNSteps] = useState(30)
  const [nSamples, setNSamples] = useState(300)
  const [mode, setMode] = useState<'data' | 'value'>('data')
  const [seed, setSeed] = useState(67)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    snapshots: { t: number; xs: number[]; ys: number[] }[]
    final: { xs: number[]; ys: number[] }
    denoiseCurve: Series[]
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // mixture of 3 Gaussians ("data manifold" / "clean value distribution")
    const means = [
      [-1.5, -0.8],
      [1.6, 0.9],
      [0.1, 1.6],
    ]
    const sds = [0.35, 0.45, 0.3]
    const weights = [0.4, 0.35, 0.25]

    // score of the mixture at (x,y,sigma): -∂/∂x log p = Σ w_i N(x|m_i, s²+σ²) * (m_i - x)/(s²+σ²) / Σ w_i N(...)
    function score(x: number, y: number, sigma2: number): [number, number] {
      let sx = 0
      let sy = 0
      let denom = 0
      for (let k = 0; k < means.length; k++) {
        const v = sds[k] ** 2 + sigma2
        const ex = Math.exp(-((x - means[k][0]) ** 2 + (y - means[k][1]) ** 2) / (2 * v))
        const w = weights[k] * ex / v
        sx += w * (means[k][0] - x)
        sy += w * (means[k][1] - y)
        denom += w
      }
      if (denom < 1e-12) return [0, 0]
      return [sx / denom, sy / denom]
    }

    // annealed Langevin / DDPM-style reverse from sigma_max to sigma_min
    const sigmaMax = 3
    const sigmaMin = 0.01
    const snapshots: { t: number; xs: number[]; ys: number[] }[] = []
    let xs: number[] = []
    let ys: number[] = []
    const denoiseCurve: Series = { name: 'value-estimate denoising error', color: PALETTE[0], points: [] }

    for (let i = 0; i < nSamples; i++) {
      xs.push(gaussian(rand) * sigmaMax)
      ys.push(gaussian(rand) * sigmaMax)
    }

    for (let t = 0; t < nSteps; t++) {
      const sigma2 = (sigmaMax * Math.pow(sigmaMin / sigmaMax, t / (nSteps - 1))) ** 2
      const eta = 5 * Math.sqrt(sigma2) * 0.1 + 0.01
      for (let i = 0; i < nSamples; i++) {
        const [sx, sy] = score(xs[i], ys[i], sigma2)
        xs[i] += eta * sx + Math.sqrt(eta) * gaussian(rand) * 0.3
        ys[i] += eta * sy + Math.sqrt(eta) * gaussian(rand) * 0.3
      }
      if (t % Math.max(1, Math.floor(nSteps / 5)) === 0 || t === nSteps - 1) {
        snapshots.push({ t, xs: [...xs], ys: [...ys] })
      }
      // value-denoising view: error between denoised estimate and clean mean
      const err = xs.reduce((a, x, i) => a + (x - means[0][0]) ** 2 + (ys[i] - means[0][1]) ** 2, 0) / nSamples
      denoiseCurve.points.push([t, Math.log10(err + 1e-6)])
    }

    setResult({ snapshots, final: { xs, ys }, denoiseCurve: mode === 'value' ? [denoiseCurve] : [] })
  }

  return (
    <div className="lab-frame">
      <h3>DENOISING DYNAMICS LAB · reverse diffusion on a 2D mixture</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Samples start as pure Gaussian noise and are progressively denoised by
        following the exact score of a 3-component Gaussian mixture — the DDPM
        reverse process with the network replaced by analytic ground truth.
        Switch to the value view to see the same machinery denoising a noisy
        value-estimate distribution (latent reward diffusion).
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Reverse steps" value={nSteps} min={5} max={80} onChange={setNSteps} />
          <Slider label="Samples" value={nSamples} min={50} max={800} step={50} onChange={setNSamples} />
          <div className="control-row">
            <label>What is denoised</label>
            <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="data">data distribution</option>
              <option value="value">value-estimate distribution</option>
            </select>
          </div>
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
        </div>
        <div>
          {result && (
            <>
              <svg width="100%" viewBox="-4 -4 8 8" style={{ maxWidth: 300, background: 'var(--bg)', borderRadius: 8 }}>
                {result.snapshots.map((s, si) =>
                  s.xs.map((x, i) => (
                    <circle
                      key={`${si}-${i}`}
                      cx={x}
                      cy={-s.ys[i]}
                      r={0.035}
                      fill={PALETTE[si % PALETTE.length]}
                      opacity={si === result.snapshots.length - 1 ? 0.85 : 0.25}
                    />
                  )),
                )}
              </svg>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>
                snapshots at increasing t (faded → final in colour)
              </div>
              {result.denoiseCurve.length > 0 && (
                <LineChart series={result.denoiseCurve} xLabel="denoising step" yLabel="log10 error" height={110} />
              )}
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to denoise.</p>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Energy Scoring Lab — energy-based OOD scoring, logit-subtraction decoding,
// and perplexity-asymmetry contamination detection.
// ---------------------------------------------------------------------------

export function EnergyScoringLab() {
  const [temperature, setTemperature] = useState(1)
  const [subtractWeight, setSubtractWeight] = useState(0.5)
  const [contamination, setContamination] = useState(0.4)
  const [seed, setSeed] = useState(71)
  // auto-run on mount and whenever the seed changes
  useEffect(() => { run() }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState<null | {
    energyRoc: Series[]
    confRoc: Series[]
    decoding: { clean: number[]; contrasted: number[] }
    contaminationAuc: number
  }>(null)

  const run = () => {
    const rand = mulberry32(seed)
    // 3 in-distribution classes as 2D Gaussians; OOD = far points
    const means = [[1, 0], [-1, 0.8], [0, -1.2]]
    // fake "logits" = class log-densities
    const logsumexp = (v: number[]) => {
      const m = Math.max(...v)
      return m + Math.log(v.reduce((a, x) => a + Math.exp(x - m), 0))
    }
    const energyScores: { e: number; ood: boolean }[] = []
    const confScores: { c: number; ood: boolean }[] = []
    for (let i = 0; i < 400; i++) {
      const ood = rand() < 0.35
      const k = Math.floor(rand() * 3)
      const x = means[k][0] + gaussian(rand) * (ood ? 2.5 : 0.5) + (ood ? (rand() - 0.5) * 8 : 0)
      const y = means[k][1] + gaussian(rand) * (ood ? 2.5 : 0.5) + (ood ? (rand() - 0.5) * 8 : 0)
      const logits = means.map((m) => -((x - m[0]) ** 2 + (y - m[1]) ** 2) / 2)
      const energy = -logsumexp(logits) // lower (more negative) = more in-distribution
      const probs = logits.map((l) => Math.exp(l / temperature))
      const psum = probs.reduce((a, b) => a + b, 0)
      const conf = Math.max(...probs) / psum
      energyScores.push({ e: -energy, ood }) // negate: higher = more OOD
      confScores.push({ c: 1 - conf, ood })
    }
    // rank-based AUC
    const auc = (vals: { v: number; ood: boolean }[]) => {
      const sorted = [...vals].sort((a, b) => a.v - b.v)
      let concordant = 0
      let total = 0
      for (const a of sorted)
        for (const b of sorted) {
          if (a.ood && !b.ood) {
            total++
            if (a.v > b.v) concordant++
          }
        }
      return total ? concordant / total : 0.5
    }
    const energyRoc: Series = {
      name: 'energy score AUC',
      color: PALETTE[0],
      points: [[temperature, auc(energyScores.map((s) => ({ v: s.e, ood: s.ood })))]],
    }
    const confRoc: Series = {
      name: 'softmax confidence AUC',
      color: PALETTE[4],
      points: [[temperature, auc(confScores.map((s) => ({ v: s.c, ood: s.ood })))]],
    }

    // decoding: early-layer vs final-layer logits on a toy vocab
    const vocab = ['the', 'a', 'cat', 'said', 'fact', 'maybe', 'I', 'think']
    const finalLogits = vocab.map(() => gaussian(rand))
    const earlyLogits = vocab.map((_, i) => finalLogits[i] * 0.6 + gaussian(rand) * 0.8)
    const contrasted = finalLogits.map((f, i) => f - subtractWeight * earlyLogits[i])
    const clean = softmax(finalLogits, 1)
    const contrastedP = softmax(contrasted, 1)

    // perplexity asymmetry: memorised items lose accuracy under perturbation
    let tp = 0
    let fp = 0
    let tn = 0
    let fn = 0
    for (let i = 0; i < 300; i++) {
      const contaminated = rand() < contamination
      const exact = contaminated ? rand() < 0.9 : rand() < 0.3
      const perturbed = contaminated ? rand() < 0.9 : rand() < 0.28 // competence generalises
      const flag = exact && !perturbed // asymmetry signal
      if (contaminated && flag) tp++
      else if (!contaminated && flag) fp++
      else if (contaminated && !flag) fn++
      else tn++
    }
    const contaminationAuc = tp + fn > 0 ? tp / (tp + fn) : 0.5
    void fp
    void tn

    setResult({ energyRoc: [energyRoc], confRoc: [confRoc], decoding: { clean, contrasted: contrastedP }, contaminationAuc })
  }

  return (
    <div className="lab-frame">
      <h3>ENERGY SCORING LAB · energy OOD, logit subtraction, contamination</h3>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 0 }}>
        Three panels of one idea — the logit vector is a signal to be read, not
        just argmax'ed. (1) The free energy −logΣexp(logit) scores
        out-of-distribution inputs better than softmax confidence. (2)
        Subtracting early-layer logits from final logits reshapes the decoding
        distribution at zero training cost. (3) The exact-vs-perturbed
        perplexity asymmetry flags memorised (contaminated) benchmark items.
      </p>
      <div className="grid-2">
        <div>
          <Slider label="Softmax temperature" value={temperature} min={0.3} max={5} step={0.1} onChange={setTemperature} format={(v) => `T=${v.toFixed(1)}`} />
          <Slider label="Logit-subtraction weight" value={subtractWeight} min={0} max={2} step={0.1} onChange={setSubtractWeight} format={(v) => v.toFixed(1)} />
          <Slider label="Contamination rate" value={contamination} min={0} max={0.8} step={0.05} onChange={setContamination} format={(v) => v.toFixed(2)} />
          <div className="control-row">
            <RunButton onClick={run} />
            <button onClick={() => setSeed(seed + 1)}>next seed</button>
          </div>
          {result && (
            <div className="readout">
              <span>energy OOD AUC <b>{result.energyRoc[0].points[0][1].toFixed(2)}</b></span>
              <span>confidence AUC <b>{result.confRoc[0].points[0][1].toFixed(2)}</b></span>
              <span>contamination recall <b>{(result.contaminationAuc * 100).toFixed(0)}%</b></span>
            </div>
          )}
        </div>
        <div>
          {result && (
            <>
              <LineChart series={[...result.energyRoc, ...result.confRoc]} xLabel="temperature" yLabel="OOD detection AUC" height={130} yMin={0} yMax={1} />
              <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                {result.decoding.clean.map((p, i) => (
                  <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 9 }}>
                    <div style={{ height: p * 60, background: 'var(--border)', borderRadius: 2, marginBottom: 2 }} />
                    <div style={{ height: result.decoding.contrasted[i] * 60, background: PALETTE[0], borderRadius: 2 }} />
                    <div className="mono" style={{ color: 'var(--text-faint)' }}>{'\u00A0'}</div>
                  </div>
                ))}
              </div>
              <div className="legend">
                <span><span className="sw" style={{ background: 'var(--border)' }} />final-layer logits</span>
                <span><span className="sw" style={{ background: PALETTE[0] }} />after early-layer subtraction</span>
              </div>
            </>
          )}
          {!result && <p style={{ color: 'var(--text-faint)', fontSize: 13 }}>Run to score.</p>}
        </div>
      </div>
    </div>
  )
}
