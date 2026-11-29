import papersJson from './papers.json'
import missingJson from './missing.json'

/** A paper from the 100-paper iceberg catalog, joined across the three ranking sheets. */
export interface Paper {
  slug: string
  title: string
  /** Iceberg band 1 (top / beginner) … 7 (bottom / advanced). Difficulty, not quality. */
  band: number
  /** Decision score /10: calibrated action/option scoring, value, uncertainty, preferences, verification. */
  decision: number
  /** World score /10: predictive dynamics, latent state, memory, uncertainty, counterfactuals, planning. */
  world: number
  /** Short contribution label from the evaluation sheet. */
  contribution: string
  /** Evidence status from the sheet: 'reviewed' means the primary source was reviewed. */
  evidence: string
  /** True when the sheet could not confirm this exact title in targeted searches. */
  unverified: boolean
  url: string | null
}

export interface MissingPaper {
  slug: string
  title: string
  decision: number
  world: number
  why: string
  url: string
  evidence: string
}

export const papers: Paper[] = papersJson as Paper[]

const missingSlugs: Record<string, string> = {
  'MuZero: Mastering Atari, Go, Chess and Shogi by Planning with a Learned Model': 'muzero',
  'Mastering Diverse Control Tasks through World Models (DreamerV3)': 'dreamerv3',
  'Contrastive Value Learning: Implicit Models for Simple Offline RL': 'contrastive-value-learning-mazoure',
  'TD-MPC2: Scalable, Robust World Models for Continuous Control': 'td-mpc2',
  'World Models (Ha and Schmidhuber)': 'world-models-ha-schmidhuber',
  'Learning Latent Dynamics for Planning from Pixels (PlaNet)': 'planet',
  'Decision Transformer: Reinforcement Learning via Sequence Modeling': 'decision-transformer',
  'Pretrain Value, Not Reward: Decoupled Value Policy Optimization': 'pretrain-value-not-reward',
  'V-JEPA 2: Self-Supervised Video Models Enable Understanding, Prediction and Planning': 'v-jepa-2',
  'Genie 2: A Large-Scale Foundation World Model': 'genie-2',
  'La-JEPA: Compact Robot Policies with Latent World Modeling': 'la-jepa',
  "Let's Verify Step by Step": 'lets-verify-step-by-step',
}

export const missingPapers: MissingPaper[] = (
  missingJson as Omit<MissingPaper, 'slug'>[]
).map((p) => ({
  ...p,
  slug: missingSlugs[p.title] ?? 'unknown-missing-paper',
}))


export const paperBySlug = new Map(papers.map((p) => [p.slug, p]))
export const missingBySlug = new Map(missingPapers.map((p) => [p.slug, p]))

export const bandLabels: Record<number, string> = {
  1: 'Band 1 · Surface',
  2: 'Band 2 · Shallows',
  3: 'Band 3 · Midwater',
  4: 'Band 4 · Deep shelf',
  5: 'Band 5 · Twilight zone',
  6: 'Band 6 · Abyss',
  7: 'Band 7 · Trench',
}

export const bandShortLabels: Record<number, string> = {
  1: 'Surface',
  2: 'Shallows',
  3: 'Midwater',
  4: 'Deep shelf',
  5: 'Twilight',
  6: 'Abyss',
  7: 'Trench',
}

/** Combined 0–20 score used by the evaluation sheets. */
export function combined(p: Paper): number {
  return p.decision + p.world
}

export function papersByBand(band: number): Paper[] {
  return papers
    .filter((p) => p.band === band)
    .sort((a, b) => combined(b) - combined(a))
}

/** Any paper-like entry (iceberg paper or critical-missing paper). */
export type AnyPaper = Paper | MissingPaper

export function anyPaperBySlug(slug: string): AnyPaper | undefined {
  return paperBySlug.get(slug) ?? missingBySlug.get(slug)
}

export function anyDecision(p: AnyPaper): number {
  return p.decision
}
export function anyWorld(p: AnyPaper): number {
  return p.world
}
export function anyTitle(p: AnyPaper): string {
  return p.title
}
export function anyUrl(p: AnyPaper): string | null {
  return 'url' in p ? p.url : (p as MissingPaper).url
}
export function isMissing(p: AnyPaper): boolean {
  return missingBySlug.has(p.slug)
}

// ---------------------------------------------------------------------------
// Research notes
// ---------------------------------------------------------------------------

export type LabId =
  | 'policy-gradient'
  | 'preference'
  | 'value-distribution'
  | 'world-model'
  | 'verifier'
  | 'attention'
  | 'ssm-memory'
  | 'hopfield'
  | 'moe-routing'
  | 'optimizer'
  | 'grokking'
  | 'sae'
  | 'residual-stream'
  | 'diffusion'
  | 'energy-scoring'
  | 'tokenizer'
  | 'distillation'
  | 'scaling'
  | 'position-bias'
  | 'adaptive-compute'
  | 'contrastive-alignment'
  | 'none'

export const labTitles: Record<LabId, string> = {
  'policy-gradient': 'Policy Optimisation Lab',
  preference: 'Preference & Reward Lab',
  'value-distribution': 'Value & Uncertainty Lab',
  'world-model': 'World Model Planning Lab',
  verifier: 'Verifier Lab',
  attention: 'Attention & Memory Lab',
  'ssm-memory': 'Sequence Memory Lab',
  hopfield: 'Associative Memory Lab',
  'moe-routing': 'Expert Routing Lab',
  optimizer: 'Optimisation Lab',
  grokking: 'Grokking Lab',
  sae: 'Feature Superposition Lab',
  'residual-stream': 'Residual Stream Lab',
  diffusion: 'Denoising Dynamics Lab',
  'energy-scoring': 'Energy Scoring Lab',
  tokenizer: 'Tokenisation Lab',
  distillation: 'Distillation Lab',
  scaling: 'Compute Planning Lab',
  'position-bias': 'Position & Recall Lab',
  'adaptive-compute': 'Adaptive Compute Lab',
  'contrastive-alignment': 'Representation Alignment Lab',
  none: 'No lab',
}

export type CategoryId =
  | 'rlvr'
  | 'preference-alignment'
  | 'value-credit'
  | 'world-models'
  | 'sequence-memory'
  | 'sparse-compute'
  | 'optimisation'
  | 'interpretability'
  | 'data-tokenisation'
  | 'evaluation'
  | 'foundations'
  | 'multimodal'

export const categoryMeta: Record<CategoryId, { name: string; blurb: string }> = {
  rlvr: {
    name: 'Policy Optimisation & RLVR',
    blurb:
      'Turning outcome-verified rewards into policy updates: PPO, group-relative baselines, credit assignment over tokens, and the stability tricks that decide whether RLVR trains at all.',
  },
  'preference-alignment': {
    name: 'Preference Learning & Alignment',
    blurb:
      'From human comparisons to reward models to DPO\'s implicit reward — and the failure modes (hacking, collapse, shallow alignment) that bound the whole pipeline.',
  },
  'value-credit': {
    name: 'Value, Uncertainty & Credit Assignment',
    blurb:
      'Goal-conditioned value, distributional critics, verification, and the counterfactual attribution that decides which token caused the outcome.',
  },
  'world-models': {
    name: 'World Models & Planning',
    blurb:
      'Action-conditioned latent dynamics, search in imagination, and the compactness thesis: learn only what the decision loop needs.',
  },
  'sequence-memory': {
    name: 'Sequence Memory & Attention',
    blurb:
      'How state is carried: attention and its costs, selective state-space models, associative retrieval, KV-cache policy, and long-context extension.',
  },
  'sparse-compute': {
    name: 'Sparse & Conditional Computation',
    blurb:
      'Mixture-of-experts, mixture-of-depths, early exit, activation sparsity — spending compute only where it changes the answer.',
  },
  optimisation: {
    name: 'Optimisation & Training Dynamics',
    blurb:
      'Optimisers, schedules, loss spikes, sharpness, grokking and generalisation phase transitions — the mechanics that decide whether a planned run survives.',
  },
  interpretability: {
    name: 'Interpretability & Latent Structure',
    blurb:
      'Sparse autoencoders, superposition, steering vectors, residual-stream geometry — auditing the latent state a decision module depends on.',
  },
  'data-tokenisation': {
    name: 'Data, Tokenisation & Schedules',
    blurb:
      'What the encoder never chose: vocabulary allocation, digit splits, data ordering and the annealing window.',
  },
  evaluation: {
    name: 'Evaluation & Benchmarks',
    blurb:
      'Contamination, narrow probes, and the metric plan (regret, calibration, transition error) that keeps the program honest.',
  },
  foundations: {
    name: 'Foundation Models & Reports',
    blurb:
      'The reports that define the reference points: GPT-3/4, Llama 3, Qwen3, DeepSeek-V2/V3 — capability baselines and engineering recipes.',
  },
  multimodal: {
    name: 'Visual & Multimodal Representations',
    blurb:
      'Observation encoders: ImageNet to ViT to CLIP-style language supervision, and optical compression as a memory medium.',
  },
}

/**
 * A complete research note for a paper, written for this atlas.
 * Sections are rendered on the paper page in order.
 */
export interface PaperNote {
  /** One-paragraph executive summary. */
  tldr: string
  /** Historical placement: what came before, what it answered. */
  context: string
  /** The mechanism, in detail — several paragraphs allowed. */
  mechanism: string[]
  /** What the paper demonstrates / claims, with the sheet's evidence framing. */
  claims: string
  /** Limitations, open questions, and known failure modes. */
  limitations: string[]
  /** Role in the compact decision-module / world-model program. */
  program: string
  /** The one mechanism to internalise. */
  keyIdea: string
  lab: LabId
  labFraming?: string
  /** Which concept diagram illustrates the mechanism. */
  diagram: string
  category: CategoryId
  /** Slugs to read first. */
  prereqs?: string[]
  /** Slugs to read next. */
  followUps?: string[]
  /** Honesty note for unconfirmed titles or unreplicated claims. */
  caveat?: string
}

const noteBySlug = new Map<string, PaperNote>()
export function registerNote(slug: string, note: PaperNote) {
  noteBySlug.set(slug, note)
}

export function noteFor(slug: string): PaperNote | undefined {
  return noteBySlug.get(slug)
}

/** All notes grouped by category, each category sorted by combined score (desc). */
export function notesByCategory(): { id: CategoryId; papers: { slug: string; note: PaperNote; decision: number; world: number }[] }[] {
  const out: { id: CategoryId; papers: { slug: string; note: PaperNote; decision: number; world: number }[] }[] = []
  for (const id of Object.keys(categoryMeta) as CategoryId[]) {
    const entries: { slug: string; note: PaperNote; decision: number; world: number }[] = []
    for (const [slug, note] of noteBySlug) {
      if (note.category !== id) continue
      const p = anyPaperBySlug(slug)
      if (p) entries.push({ slug, note, decision: p.decision, world: p.world })
    }
    entries.sort((a, b) => b.decision + b.world - (a.decision + a.world))
    out.push({ id, papers: entries })
  }
  return out
}
