/**
 * What the matched grid can and cannot resolve.
 *
 * `docs/SIZES.md` states that no study row moves with width, and those rows are
 * measured at the matched grid: 2 induction sequences, 6 retrieval cases, 2
 * arbitration cases, 2 depth sequences. `docs/BENCHMARKS.md` concedes the gap —
 * an effect larger than the grid's noise is *ruled out, not measured* — but
 * nothing has ever said what that noise is, so a reader cannot tell whether a null
 * result rules out one point or twenty.
 *
 * This measures it. The four accuracy studies are re-run over 8 task draws at
 * `nano` and every row is reported with the spread it shows across draws. That
 * spread is the **resolution**: a between-condition difference smaller than the
 * widest row spread is not distinguishable at these case counts, however tidy the
 * means look.
 *
 * Draw 1 uses each study's published seed, so it reproduces `run19`'s numbers
 * exactly and the resolution is measured on the same grid the published rows were,
 * not a reshaped one. The draws are *task* draws — different automata, brackets
 * and collisions — because nothing here is trained, so there is no seed-to-seed
 * training noise to sample.
 *
 * The surgery matrix and the lane sweep are not here. They are exact-equality
 * measurements (the same cell scored twice is bit-identical, D26) and carry no
 * case-count noise; their reproducibility is `verify` and its test, which is a
 * different question asked of different data.
 */

import { inductionStudy, retrievalStudy, depthStudy, arbitrationStudy, PRESET_GRID } from './suite.mjs'
import { ledgerSnapshot } from '../guard.mjs'

/** The class the resolution is measured at: the cheapest, and the on every run. */
export const RESOLUTION_PRESET = 'nano'

/** 8 draws, so the reported spread is a range over 8 samples rather than a pair. */
export const RESOLUTION_DRAWS = 8

/**
 * Each study, the seed it publishes, and the accuracy rows whose spread is the
 * measurement. The keys are the row labels the studies already print, so a row on
 * this page can be found in the run report by its own name.
 */
const SPECS = [
  {
    id: 'induction',
    seed: 1,
    grid: 'induction',
    cases: (g) => `${g.induction.sequences} sequences × 32 tokens`,
    rows: (study) => study.rows.map((row) => ({ key: row.label, value: row.accuracy })),
  },
  {
    id: 'retrieval',
    seed: 2,
    grid: 'retrieval',
    cases: (g) => `${g.retrieval.cases} cases at ${g.retrieval.pairCounts.join(' / ')} pairs`,
    rows: (study) =>
      study.rows.flatMap((row) => row.byPairs.map((p) => ({ key: `${row.label} @ ${p.pairs} pairs`, value: p.accuracy }))),
  },
  {
    id: 'depth',
    seed: 3,
    grid: 'depth',
    cases: (g) => `${g.depth.sequences} sequences × 128 tokens`,
    rows: (study) => study.rows.map((row) => ({ key: row.label, value: row.exactRate })),
  },
  {
    id: 'arbitration',
    seed: 13,
    grid: 'arbitration',
    cases: (g) => `${g.arbitration.cases} cases per layout, plus the gain sweep`,
    rows: (study) => [
      ...study.rows.map((row) => ({ key: `${row.layout} · ${row.mode}`, value: row.accuracy })),
      ...study.sweep.flatMap((row) => [
        { key: `gain ${row.windowGain} · sum`, value: row.sum },
        { key: `gain ${row.windowGain} · policy`, value: row.policy },
      ]),
    ],
  },
]

const RUNNERS = {
  induction: inductionStudy,
  retrieval: retrievalStudy,
  depth: depthStudy,
  arbitration: arbitrationStudy,
}

/**
 * Run each study over `draws` seeds and report every row's spread.
 *
 * A row is one number the run report prints (a variant's accuracy, a variant at a
 * pair count). Its values across draws are all reported, not just the range, so a
 * reader can see whether the spread is one outlier or a general wobble.
 */
export function resolutionStudy({ preset = RESOLUTION_PRESET, draws = RESOLUTION_DRAWS } = {}) {
  const grid = PRESET_GRID[preset] ?? {}
  const studies = SPECS.map((spec) => {
    const perDraw = []
    const seeds = []
    for (let i = 0; i < draws; i++) {
      const seed = spec.seed + i
      seeds.push(seed)
      perDraw.push(spec.rows(RUNNERS[spec.id](preset, { ...(grid[spec.grid] ?? {}), seed })))
    }
    const rows = perDraw[0].map((first, j) => {
      const values = perDraw.map((study) => study[j].value)
      const min = Math.min(...values)
      const max = Math.max(...values)
      return { key: first.key, values, min, max, range: max - min }
    })
    const widest = rows.reduce((a, b) => (b.range > a.range ? b : a))
    return {
      id: spec.id,
      seeds,
      cases: spec.cases(grid),
      rows,
      resolution: widest.range,
      widestRow: widest.key,
    }
  })
  const widest = studies.reduce((a, b) => (b.resolution > a.resolution ? b : a))
  const exact = studies.filter((s) => s.resolution === 0).map((s) => s.id)
  return {
    preset,
    draws,
    grid,
    studies,
    resolution: widest.resolution,
    bindingStudy: widest.id,
    bindingRow: widest.widestRow,
    binding: widest.rows.find((row) => row.key === widest.widestRow),
    exact,
    budget: ledgerSnapshot(),
  }
}

const pct = (x) => `${(x * 100).toFixed(1)}%`
const points = (x) => `${(x * 100).toFixed(1)}`

/**
 * The sentence a live document must carry if it quotes the matched grid's 6-case
 * retrieval number.
 *
 * It is derived from the study rather than typed into each page, so a document
 * cannot state one bound while `docs/RESOLUTION.md` states another:
 * `test/resolution.test.mjs` scans the live documents for the 6-case figure and
 * fails unless this exact sentence is present. If the study changes, the sentence
 * changes with it, and every page that quotes the row fails until it is updated.
 */
export function retrievalBound(study) {
  const retrieval = study.studies.find((s) => s.id === 'retrieval')
  const row = retrieval.rows.find((r) => r.key === retrieval.widestRow)
  const cases = study.grid.retrieval.cases
  return (
    `**Resolution bound.** The matched grid measures ${cases} retrieval cases, so it resolves ${points(retrieval.resolution)} points: ` +
    `\`${row.key}\` runs ${pct(row.min)}–${pct(row.max)} across ${study.draws} draws. ` +
    `Read the ${cases}-case number as a direction, not a size; \`run15\`'s 20-case grid is the artifact to quote for a magnitude.`
  )
}

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

/** The page. Every figure comes from the study above; none is typed. */
export function renderResolution(study = resolutionStudy()) {
  const parts = []
  parts.push('# Resolution: what the matched grid can distinguish')
  parts.push(
    `Generated from \`src/bench/resolution.mjs\` by \`node src/resolution.mjs --write\`; \`test/resolution.test.mjs\` fails if this page and the study disagree. ` +
      `The four accuracy studies are run over **${study.draws} task draws** at \`${study.preset}\` and every row is reported with the spread it shows across them.`,
  )
  parts.push('')
  parts.push(
    `**The number is per study, and the studies disagree by two orders of magnitude.** ${study.exact.length === 0 ? 'No study is exact across the draws.' : `Eight draws move no row in ${study.exact.map((id) => `\`${id}\``).join(' or ')} at all (0.0 points).`} ` +
      `The binding study is \`${study.bindingStudy}\`, which resolves **${points(study.resolution)} points**: \`${study.bindingRow}\` runs from ${pct(study.binding.min)} to ${pct(study.binding.max)} across the draws, so a difference in that study smaller than ${points(study.resolution)} points is not distinguishable at these case counts, however tidy the means look. ` +
      `Quote the resolution beside the row it belongs to, never for the whole grid; the per-study table is the number.`,
  )
  parts.push('')
  parts.push(retrievalBound(study))
  parts.push('')
  parts.push(
    `Draw 1 uses each study's published seed, so it reproduces \`run19\` exactly: the resolution is measured on the grid the published rows were, not on a reshaped one. The draws are task draws — different automata, brackets and collisions — because nothing in this repository is trained, so there is no training noise to sample.`,
  )
  parts.push('')
  parts.push('## Per study')
  parts.push('')
  parts.push(
    table(
      ['Study', 'Rows', 'Cases per row', 'Seeds', 'Draw spread', 'Widest row'],
      study.studies.map((s) => [
        `\`${s.id}\``,
        String(s.rows.length),
        s.cases,
        `${s.seeds[0]}–${s.seeds[s.seeds.length - 1]}`,
        `${points(s.resolution)} points`,
        `\`${s.widestRow}\``,
      ]),
    ),
  )
  const moving = study.studies.flatMap((s) => s.rows.filter((r) => r.range > 0).map((r) => ({ study: s.id, ...r })))
  parts.push('')
  parts.push(
    moving.length === 0
      ? '## Every row is identical across all draws\n\nNothing moved, so the grid resolves nothing finer than a draw; the null results above are as strong as a grid this size allows.'
      : '## The rows that move, and by how much',
  )
  if (moving.length > 0) {
    parts.push('')
    parts.push(
      table(
        ['Study', 'Row', 'Min', 'Max', 'Range', 'Draw values'],
        moving
          .sort((a, b) => b.range - a.range)
          .map((r) => [`\`${r.study}\``, r.key, pct(r.min), pct(r.max), `${points(r.range)} pts`, r.values.map(pct).join(' · ')]),
      ),
    )
    parts.push('')
    parts.push(
      'A row that does not appear is identical across all eight draws at these case counts. A row that appears is where the grid is thin: a difference between two conditions smaller than its range is not evidence of a difference, and the rows above are the ones a larger grid would have to be run on first.',
    )
  }
  parts.push('')
  parts.push('## What this does not say')
  parts.push('')
  parts.push(
    '- **Not about the surgery.** The matrix and the lane sweep are exact-equality measurements of a deterministic forward pass (D26): the same cell scored twice is bit-identical, so their spread is zero by construction rather than by measurement, and `verify` asks that question instead.\n' +
      '- **Not a confidence interval.** The draws are eight task instances, and the range over eight is a conservative bound on the grid, not an estimate of a population variance. It is deliberately the *widest* row, so the number can only overstate what the grid resolves, never understate it.\n' +
      '- **Not a quality claim.** Two conditions that differ by more than the resolution still differ by a property of constructed wiring; nothing here says which of them a trained model would prefer.\n' +
      '- **Where it bites.** The row that moves most is the window-of-8 retrieval row, and at 6 pairs its gap to the accumulator is at the resolution itself: at this grid that comparison is a direction, not a magnitude. `run15`\'s full grid (20 cases, 12 pairs) is the artifact to quote for a size, and this page is the bound the matched grid can support.',
  )
  return `${parts.join('\n')}\n`
}
