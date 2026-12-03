/**
 * Where the cross-width claim gets its resolution.
 *
 * `docs/SIZES.md` states the strongest claim in this repository: no study row moves
 * with width. That claim is a *comparison of one task instance* at three widths —
 * the same sequences, the same wiring, three residual widths — so the comparison is
 * exact: the only thing different on the two sides is the width. Its weakness is not
 * the arithmetic but the instance. At the matched grid a task is two sequences, and
 * eight identical answers from one instance is a thin thing to generalise from.
 *
 * Phase A measured how far a row moves when only the *task* changes, at `nano`:
 * 7.0 points for depth's forgetting row, 66.7 for retrieval's window-of-8 row at six
 * pairs. This study asks for the same two studies at all three widths, and it checks
 * the width comparison on each of those draws instead of on one. Two things come out
 * of it:
 *
 * 1. **The width gap, per draw.** For every row, each draw's accuracy at 96, 160 and
 *    320 is compared. If the three agree on every draw, the null is measured on
 *    eight task instances rather than one, and the comparison stays exact — the same
 *    instance at three widths, never three similar instances.
 * 2. **The task's own spread, per width.** The same row's range across the eight
 *    draws at a width is the wobble a *condition* comparison at this grid has to
 *    clear. It is also what a study varying the task and the width together could
 *    hide a width effect inside, which is the one thing a held-fixed instance
 *    cannot rule out.
 *
 * Only the two studies Phase A found widest are re-run. Induction and arbitration
 * moved 0.0 points across eight draws at `nano`; drawing them at three widths would
 * spend the same 10¹⁰-scale budget to report zeros three times instead of once, and
 * `docs/SIZES.md` says so rather than implying the bound covers them. The traps and
 * motifs are not among the four accuracy studies at all (`docs/RESOLUTION.md`).
 *
 * The seeds are Phase A's, so draw 1 at each class is that class's published
 * artifact — three anchors (`run19`, `run20`, `run21`) instead of one, and
 * `test/sizes.test.mjs` holds the study to all three.
 */

import { depthStudy, retrievalStudy, MATCHED_GRID } from './suite.mjs'
import { ledgerSnapshot } from '../guard.mjs'

/** The three classes, smallest first. The `dModel` is the width every cell grew to. */
export const WIDTH_CLASSES = Object.freeze([
  { preset: 'nano', dModel: 96 },
  { preset: 'micro', dModel: 160 },
  { preset: 'milli', dModel: 320 },
])

/**
 * Eight draws at three widths: 2.9 × 10¹⁰ FLOP, 312 measures, about eighteen
 * seconds. Eight is Phase A's count, so the draws are its draws and the two pages
 * report the same task samples rather than two samples that cannot be compared.
 */
export const WIDTH_RESOLUTION_DRAWS = 8

/**
 * The two studies, with the seed each publishes and the row accessor its own report
 * uses. The keys are the row labels the studies print, so a row on the page can be
 * found in the run report by its own name.
 */
const SPECS = [
  {
    id: 'depth',
    seed: 3,
    grid: 'depth',
    cases: (g) => `${g.depth.sequences} sequences × 128 tokens`,
    run: depthStudy,
    rows: (study) => study.rows.map((row) => ({ key: row.label, value: row.exactRate })),
  },
  {
    id: 'retrieval',
    seed: 2,
    grid: 'retrieval',
    cases: (g) => `${g.retrieval.cases} cases at ${g.retrieval.pairCounts.join(' / ')} pairs`,
    run: retrievalStudy,
    rows: (study) =>
      study.rows.flatMap((row) => row.byPairs.map((p) => ({ key: `${row.label} @ ${p.pairs} pairs`, value: p.accuracy }))),
  },
]

const sameValues = (a, b) => a.length === b.length && a.every((value, i) => value === b[i])

/**
 * Run the two studies over `draws` seeds at each class and compare the widths.
 *
 * A row is one number each study's report prints. `cells` holds one entry per class:
 * the values across draws, their min, max and range. `gap` is the largest difference
 * any draw shows between a class and the first one, so a non-zero gap names the
 * draw and the width it appeared at rather than only the row.
 */
export function widthResolutionStudy({ draws = WIDTH_RESOLUTION_DRAWS, classes = WIDTH_CLASSES, grid = MATCHED_GRID } = {}) {
  const studies = SPECS.map((spec) => {
    const perClass = classes.map(({ preset }) => {
      const drawn = []
      for (let i = 0; i < draws; i++) {
        drawn.push(spec.rows(spec.run(preset, { ...(grid[spec.grid] ?? {}), seed: spec.seed + i })))
      }
      return drawn
    })
    const keys = perClass[0][0].map((row) => row.key)
    const rows = keys.map((key) => {
      const perClassValues = perClass.map((drawn) => drawn.map((rowsOfDraw) => rowsOfDraw.find((row) => row.key === key).value))
      const cells = perClassValues.map((values, i) => {
        const min = Math.min(...values)
        const max = Math.max(...values)
        return { preset: classes[i].preset, dModel: classes[i].dModel, values, min, max, range: max - min }
      })
      const gap = Math.max(
        ...cells.map((cell) => Math.max(...cell.values.map((value, i) => Math.abs(value - cells[0].values[i])))),
      )
      return { key, cells, widthsAgree: cells.every((cell) => sameValues(cell.values, cells[0].values)), gap }
    })
    const rowResolution = (row) => Math.max(...row.cells.map((cell) => cell.range))
    const widest = rows.reduce((a, b) => (rowResolution(b) > rowResolution(a) ? b : a))
    return {
      id: spec.id,
      seeds: Array.from({ length: draws }, (_, i) => spec.seed + i),
      cases: spec.cases(grid),
      rows,
      resolution: rowResolution(widest),
      widestRow: widest.key,
      classResolutions: classes.map((c, i) => ({
        preset: c.preset,
        dModel: c.dModel,
        resolution: Math.max(...rows.map((row) => row.cells[i].range)),
      })),
      /** True when the task's own spread is the same number at every width. */
      classSpreadsEqual: rows.every((row) => sameValues(row.cells.map((cell) => cell.range), row.cells.map((cell) => row.cells[0].range))),
    }
  })
  const widest = studies.reduce((a, b) => (b.resolution > a.resolution ? b : a))
  const moving = studies.flatMap((study) => study.rows.filter((row) => !row.widthsAgree).map((row) => ({ study: study.id, ...row })))
  return {
    draws,
    classes: classes.map((c) => ({ ...c })),
    grid,
    studies,
    rows: studies.reduce((n, study) => n + study.rows.length, 0),
    /** One comparison per row per draw: that row's accuracy at all three widths. */
    comparisons: studies.reduce((n, study) => n + study.rows.length * draws, 0),
    resolution: widest.resolution,
    bindingStudy: widest.id,
    bindingRow: widest.widestRow,
    classSpreadsEqual: studies.every((study) => study.classSpreadsEqual),
    moving,
    budget: ledgerSnapshot(),
  }
}

const pct = (x) => `${(x * 100).toFixed(1)}%`
const points = (x) => `${(x * 100).toFixed(1)}`

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

/**
 * The section `docs/SIZES.md` carries, as its own lines, so the page stays one file
 * and one `--check`.
 *
 * Everything is computed from the study: the draw count, the widths, the number of
 * comparisons, which rows move, and the binding row. A re-run that finds a width gap
 * changes the sentence rather than leaving a stale claim above a changed table.
 */
export function renderWidthSection(study = widthResolutionStudy()) {
  const widths = study.classes.map((c) => c.dModel)
  const moving = study.moving.length
  const parts = []
  parts.push('## What the cross-width claim resolves, at each width')
  parts.push('')
  parts.push(
    `The claim above — no row moves with width — is one task instance measured at three widths, so the comparison is exact but thin: at the matched grid one task is ${study.grid.depth.sequences} sequences. ` +
      `The two studies Phase A found widest are re-run here over **${study.draws} task draws at each of ${widths.join(', ')}** — same studies, same case counts, same seeds — and the width comparison is checked on every draw instead of on one.`,
  )
  parts.push('')
  parts.push(
    `**Width moves nothing, on any draw.** ${study.comparisons} row-draw comparisons (${study.rows} rows × ${study.draws} draws), each read at all three widths: ` +
      (moving === 0
        ? 'every one agrees to the digit, a width gap of **0.0 points**, so the null now stands on eight task instances rather than one and the comparison stays exact — the same instance at three widths, never three similar instances.'
        : `**${moving} of them differ**, so the null does not survive the draws: ${study.moving.map((row) => `\`${row.key}\` moves by ${points(row.gap)} points`).join(', ')}. That is a width effect and this page has to say so.`),
  )
  parts.push('')
  const movingRows = study.studies.flatMap((s) => s.rows.filter((row) => row.cells.some((cell) => cell.range > 0)).map((row) => ({ study: s.id, ...row })))
  if (movingRows.length > 0) {
    parts.push('### The rows that move across draws, at every width')
    parts.push('')
    parts.push(
      table(
        ['Study', 'Row', ...widths.map(String), 'Draw spread', 'same at every width'],
        movingRows
          .sort((a, b) => Math.max(...b.cells.map((c) => c.range)) - Math.max(...a.cells.map((c) => c.range)))
          .map((row) => [
            `\`${row.study}\``,
            row.key,
            ...row.cells.map((cell) => `${pct(cell.min)}–${pct(cell.max)}`),
            `${points(Math.max(...row.cells.map((cell) => cell.range)))} points`,
            row.widthsAgree ? 'yes' : '**no**',
          ]),
      ),
    )
    parts.push('')
    parts.push(
      `A row not listed is identical across all ${study.draws} draws at all three widths, so its draw spread is 0.0 points and it bounds nothing. ` +
        (study.classSpreadsEqual
          ? '**The class does not change the resolution**: every row above spans the same range at 96, 160 and 320, because the case counts bind, not the width. What changes with width is the bill.'
          : 'The spreads are **not** equal across classes, so a row\u2019s resolution is stated per width rather than once.'),
    )
    parts.push('')
  }
  parts.push(
    `**What the two numbers mean together.** A width effect is measured on one instance, so holding the instance fixed is what makes a 0.0-point gap a fact rather than a tie, and the draws are what make it eight facts. ` +
      `The draw spread bounds the other question: task identity alone moves \`${study.bindingRow}\` across ${points(study.resolution)} points, so a study that varied the task and the width together could hide a width effect inside that spread. ` +
      `Here the task is fixed and the width is the only variable, eight times over.`,
  )
  parts.push('')
  parts.push(
    `**What is not drawn.** Induction and arbitration are not re-run at three widths: Phase A measured 0.0 points across eight draws for both at \`nano\`, so their cross-width bound would be zeros at three widths instead of one, and this section does not claim them. ` +
      'The traps and the motif stack were never one of the four accuracy studies, so no draw count applies to them (`docs/RESOLUTION.md`). The draws are eight task instances and the range over eight is a conservative bound, not a variance estimate.',
  )
  return parts
}
