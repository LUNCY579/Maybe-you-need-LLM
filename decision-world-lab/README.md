# Decision & World-Model Paper Atlas

An interactive reading lab over the **100-paper iceberg** in
`decision_world_model_paper_rankings.xlsx`, plus the 12 **Critical Missing**
papers the evaluation identifies as essential.

Every paper gets:

- a **detailed written explanation** — what the paper does, its key mechanism,
  and why it matters for compact non-generative decision modules,
  action-conditioned world models, and their joint planning loop;
- an **interactive, seeded, in-browser simulation** for the papers whose
  mechanism can be demonstrated (21 distinct labs, from policy-gradient
  training to latent world-model planning to sparse-autoencoder recovery);
- an **honest evidence label** — papers the sheet could not confirm in
  targeted searches are marked ⚠ and their explanations are framed as the
  contribution the sheet attributes to the title, never as reviewed summaries.

## Pages

| Route | Content |
| --- | --- |
| `/` | Iceberg view (7 bands), Decision×World score map, category overview, program diagram |
| `/papers` | Full 100-paper table with search, band/category filters, sorting, evidence filters |
| `/papers/:slug` | Full research note: TL;DR sidebar, context, mechanism, original concept diagram, claims, limitations, program fit, interactive lab, read-first/read-next links |
| `/categories` | Research note index: 12 categories, each sorted by combined relevance (D+W /20) |
| `/missing` | The 12 Critical Missing papers (MuZero, DreamerV3, TD-MPC2, …) |
| `/roadmap` | The evaluation sheet's 7-phase research roadmap with linked papers |
| `/method` | What the scores mean, evidence caution, lab inventory |

## Research notes

Every one of the 112 papers carries a complete research note written for this
atlas: an executive TL;DR, historical context, a multi-paragraph mechanism
walk-through, what the paper demonstrates, explicit limitations and open
questions, and its role in the compact decision-module / world-model program.
Each note is cross-linked (prerequisites, follow-ups) and assigned to one of
twelve categories. Original SVG concept diagrams — 44 hand-authored schematic
figures, from PPO's clipped surrogate to MuZero's search-in-imagination —
illustrate the mechanisms. No diagram reproduces any paper's figures; all are
original schematic art drawn for this atlas.

## Labs (all deterministic, seeded, zero network)

Policy Optimisation · Preference & Reward · Value & Uncertainty · World Model
Planning · Verifier · Attention & Memory · Sequence Memory · Associative Memory
· Expert Routing · Optimisation · Grokking · Feature Superposition · Residual
Stream · Denoising Dynamics · Energy Scoring · Tokenisation · Distillation ·
Compute Planning · Position & Recall · Adaptive Compute · Representation
Alignment.

The labs are teaching instruments: toy-scale instantiations of each paper's
mechanism (5×5 gridworld, 6×6 maze, few-hundred-parameter networks), not
replications, and they make no quantitative claims about published results.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + static bundle in dist/
npm test           # vitest: 21 lab smoke tests + page tests
```

No backend, no API key, no runtime network call. `dist/` is a static bundle.

## Data provenance

All scores, bands and evidence statuses are transcribed from the evaluation
workbook (`Image Catalog`, `Decision Ranking`, `World Ranking`,
`Critical Missing`, `Read Me`, `Research Roadmap` sheets). Scores are expert
judgments of research relevance — not measured effectiveness, impact or
citations. See the in-app *Method & Evidence* page.
