import { Link } from 'react-router-dom'

interface Phase {
  phase: string
  test: string
  variation: string
  outcome: string
  failure: string
}

// Transcribed from the 'Research Roadmap' sheet of the evaluation workbook.
const phases: Phase[] = [
  {
    phase: 'Phase 1',
    test: 'Verified-option scorer',
    variation: 'Frozen encoder + candidate option scoring',
    outcome: 'top-1 success / ECE / Brier / milliseconds',
    failure: 'LM probabilities might not reflect downstream utility',
  },
  {
    phase: 'Phase 2',
    test: 'Goal-conditioned value head',
    variation: 'Shared critic over encoder states, contrastive value pretraining',
    outcome: 'regret vs oracle / sample efficiency',
    failure: 'value generalisation might not transfer across goals',
  },
  {
    phase: 'Phase 3',
    test: 'Transition world model',
    variation: 'Small action-conditioned latent dynamics head',
    outcome: '1-step and 5-step transition error',
    failure: 'latent rollouts might drift from true dynamics',
  },
  {
    phase: 'Phase 4',
    test: 'Counterfactual ranking',
    variation: 'Model-based counterfactual action comparison',
    outcome: 'counterfactual ranking accuracy',
    failure: 'ranked actions might not match realised success',
  },
  {
    phase: 'Phase 5',
    test: 'Joint planning loop',
    variation: 'Scorer + world model in an MPC-style loop',
    outcome: 'realised success rate / runtime',
    failure: 'compounding model error might dominate planning gains',
  },
  {
    phase: 'Phase 6',
    test: 'Uncertainty & verification',
    variation: 'Distributional value heads + step verifiers',
    outcome: 'Brier / ECE under distribution shift',
    failure: 'uncertainty might be miscalibrated off-distribution',
  },
  {
    phase: 'Phase 7',
    test: 'Preference & distillation',
    variation: 'DPO-style action ranking + recursive self-distillation',
    outcome: 'distilled-policy regret / diversity retention',
    failure: 'recursive training might collapse reward diversity',
  },
]

export default function RoadmapPage() {
  return (
    <main className="page">
      <h1>Research roadmap</h1>
      <p className="lede">
        The evaluation workbook closes with a test plan: seven phases that build
        the hardware-minded prototype (frozen compact encoder/LM + state/action
        embeddings + small world-model transition head + shared goal-conditioned
        critic) and name the failure each phase is designed to expose. Each
        phase links to the papers that supply its mechanism.
      </p>
      <div className="panel">
        <table className="paper-table">
          <thead>
            <tr>
              <th>Phase</th>
              <th>Test</th>
              <th>Model variation</th>
              <th>Outcome measure</th>
              <th>Failure being tested</th>
              <th>Papers to read</th>
            </tr>
          </thead>
          <tbody>
            {phases.map((ph, i) => (
              <tr key={i}>
                <td className="mono" style={{ color: 'var(--accent)' }}>{ph.phase}</td>
                <td><strong>{ph.test}</strong></td>
                <td style={{ color: 'var(--text-dim)', fontSize: 13 }}>{ph.variation}</td>
                <td className="mono" style={{ fontSize: 12 }}>{ph.outcome}</td>
                <td style={{ color: 'var(--accent-warm)', fontSize: 13 }}>{ph.failure}</td>
                <td style={{ fontSize: 12 }}>
                  {phasePapers[i].map((slug, j) => (
                    <span key={slug}>
                      {j > 0 && ', '}
                      <Link to={`/papers/${slug}`}>{slugToShort(slug)}</Link>
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="callout blue">
        The evaluation sheet's metrics line — <span className="mono">action accuracy, regret,
        Brier/ECE, 1-step and 5-step transition error, counterfactual ranking,
        realized success, runtime</span> — is exactly the readout set the
        interactive labs on this site report. Every paper page's lab is a
        miniature of one phase's measurement.
      </div>
    </main>
  )
}

function slugToShort(slug: string): string {
  const map: Record<string, string> = {
    'contrastive-value-pretraining-for-sample-efficient-reinforcement-learning': 'Contrastive Value Pretraining',
    'distributional-value-heads-for-language-model-critics': 'Distributional Value Heads',
    'hierarchical-credit-assignment-for-multi-turn-agentic-reinforcement-learning': 'Hierarchical Credit',
    'direct-preference-optimization-your-language-model-is-secretly-a-reward-model': 'DPO',
    'process-supervision-at-scale-training-verifiers-without-human-labels': 'Process Supervision',
    muzero: 'MuZero',
    dreamerv3: 'DreamerV3',
    'td-mpc2': 'TD-MPC2',
    'deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning': 'DeepSeek-R1',
    'mamba-linear-time-sequence-modeling-with-selective-state-spaces': 'Mamba',
    'reward-hacking-scales-predictably-with-policy-size': 'Reward Hacking',
    'synthetic-preference-data-collapses-reward-model-diversity': 'Pref. Collapse',
    'recursive-self-distillation-improves-reasoning-in-large-language-models': 'Self-Distillation',
    'on-the-identifiability-of-sparse-autoencoder-features': 'SAE Identifiability',
  }
  return map[slug] ?? slug.slice(0, 24)
}

const phasePapers: string[][] = [
  ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning', 'lets-verify-step-by-step', 'process-supervision-at-scale-training-verifiers-without-human-labels'],
  ['contrastive-value-pretraining-for-sample-efficient-reinforcement-learning', 'distributional-value-heads-for-language-model-critics', 'contrastive-value-learning-mazoure'],
  ['mamba-linear-time-sequence-modeling-with-selective-state-spaces', 'muzero', 'td-mpc2', 'planet'],
  ['muzero', 'td-mpc2', 'implicit-tree-search-in-autoregressive-decoding'],
  ['dreamerv3', 'muzero', 'world-models-ha-schmidhuber'],
  ['distributional-value-heads-for-language-model-critics', 'lets-verify-step-by-step', 'on-the-limits-of-intrinsic-self-correction-in-reasoning-language-models'],
  ['direct-preference-optimization-your-language-model-is-secretly-a-reward-model', 'recursive-self-distillation-improves-reasoning-in-large-language-models', 'synthetic-preference-data-collapses-reward-model-diversity'],
]
