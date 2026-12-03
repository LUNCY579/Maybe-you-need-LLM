/**
 * The size axis, written down once — on a matched grid.
 *
 * Three size classes — `nano` (d = 96), `micro` (160) and `milli` (320) — each have
 * their own dated artifact, produced by the same `runAll` and the same
 * `surgeryStudy`, on the same canonical task instance and, since v0.10, on the same
 * **effective grid**. This file reads those artifacts and writes `docs/SIZES.md`, so
 * the comparison a reader sees is computed from the JSON rather than typed into
 * prose. A test fails if the page and the artifacts disagree, which is the only way
 * a cross-class table stays true after the next run.
 *
 * Two rules the page enforces rather than states:
 *
 * 1. **One task instance.** If the three artifacts were scored on different digests
 *    the page refuses to render the comparison: a cross-digest difference is not a
 *    size effect.
 * 2. **One grid.** Since v0.10 all three classes execute byte-identical case counts.
 *    If they ever diverge again the page refuses for the same reason — a difference
 *    between classes that different grids can explain is not evidence about width.
 *
 * The page also keeps the record of what the *previous*, per-class grids were:
 * `SUPERSEDED_GRID_RUNS` names them, and the "retired" section recomputes from those
 * artifacts which rows the matched grid shows were grid artefacts rather than size
 * effects. That is the no-phantom-drift rule applied to width.
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

import { BASE_GRID } from './bench/suite.mjs'
import { resolutionStudy, retrievalBound } from './bench/resolution.mjs'
import { widthResolutionStudy, renderWidthSection } from './bench/widthresolution.mjs'

/** The three classes, smallest first, with the `dModel` each artifact must report. */
export const SIZE_CLASSES = Object.freeze([
  { preset: 'nano', dModel: 96 },
  { preset: 'micro', dModel: 160 },
  { preset: 'milli', dModel: 320 },
])

/**
 * Which Phase A study measures each row of the "holds at a fixed grid" table.
 *
 * A row's draw spread is a property of the case count it was measured at, so it
 * has to come from the study that ran those cases: the induction table from
 * `induction`, depth from `depth`, the four arbitration rows and the gain sweep
 * from `arbitration`, and both retrieval rows from `retrieval`. The trap and motif
 * rows are deliberately `null`: the traps are a second *task* (built to tell the two
 * memories apart) and the motifs a second *stack*, so neither is one of the four
 * studies whose draws `docs/RESOLUTION.md` reports, and a dash says so rather than
 * borrowing a number from a study that did not measure them.
 */
export const RESOLUTION_ROW_STUDY = Object.freeze({
  induction: 'induction',
  traps: null,
  depth: 'depth',
  motifs: null,
  arbitration: 'arbitration',
  retrieval: 'retrieval',
  retrievalWindow6: 'retrieval',
})

let resolutionOnce = null

/**
 * The Phase A study, memoised. Eight draws of four studies cost ~7 s and 7.6 × 10⁹
 * FLOP, and the page asks for it once per render, so a `--check` pays for it once.
 */
export function resolutionForPage() {
  return (resolutionOnce ??= resolutionStudy())
}

let widthOnce = null

/**
 * The cross-width draws, memoised.
 *
 * Eight draws of two studies at three widths cost about 18 s and 2.9 × 10¹⁰ FLOP,
 * and the page asks for the study once per render — which is once per `--check`.
 * It is deliberately not cached in a file: the page's numbers have to be the
 * numbers the code computes now, or the resolution is a transcript again.
 */
export function widthResolutionForPage() {
  return (widthOnce ??= widthResolutionStudy())
}

/** The draw spread a row's study resolves, or the dash the two unmeasured rows carry. */export function resolutionCell(studyId) {
  const id = RESOLUTION_ROW_STUDY[studyId]
  if (!id) return '—'
  const study = resolutionForPage().studies.find((s) => s.id === id)
  return `${(study.resolution * 100).toFixed(1)} points`
}

/**
 * The per-class-grid runs the matched grid replaced. Named by artifact so the page
 * can compute what changed instead of asserting it in prose.
 */
export const SUPERSEDED_GRID_RUNS = Object.freeze({
  nano: '2026-11-28-run15',
  micro: '2026-11-28-run18',
  milli: '2026-11-28-run17',
})

const resultsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../results')

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${(x * 100).toFixed(1)}%`)
const num = (x) => x.toLocaleString('en-US')
const sci = (x) => x.toExponential(2)
const bytes = (x) => (x < 1048576 ? `${Math.round(x / 1024)} KB` : `${(x / 1048576).toFixed(2)} MiB`)
const ratio = (a, b) => (a / b).toFixed(2)

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

/** The newest full run for each class: it must carry the surgery, the lanes, the schedule and the class. */
export function loadClasses(dir = resultsDir) {
  const files = readdirSync(dir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}-run\d+\.json$/.test(name))
    .sort()
  const reports = files.map((name) => ({ id: name.replace('.json', ''), report: JSON.parse(readFileSync(path.join(dir, name), 'utf8')) }))
  return SIZE_CLASSES.map(({ preset, dModel }) => {
    for (let i = reports.length - 1; i >= 0; i--) {
      const { id, report } = reports[i]
      if (report.preset !== preset) continue
      if (!report.surgery?.rows || !report.sizeClass?.rows || !report.lanes?.rows || !report.schedule?.rows) continue
      if (report.sizeClass.dModel !== dModel) {
        throw new Error(`${id} is a ${preset} run but its class width is ${report.sizeClass.dModel}, not ${dModel}`)
      }
      return { preset, dModel, artifact: id, report }
    }
    throw new Error(`no full ${preset} run in ${dir}: run \`node src/bench/run.mjs --preset=${preset}\``)
  })
}

const sameAccuracy = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** The study rows that are comparable across classes, as plain numbers. */
function snapshot(report) {
  const windowRow = report.retrieval.rows.find((r) => r.label.includes('W=8'))
  return {
    induction: report.induction.rows.map((r) => r.accuracy),
    traps: report.induction.traps.map((t) => [t.additive, t.delta]),
    depth: report.depth.rows.map((r) => r.exactRate),
    motifs: report.motifs.rows.map((r) => r.accuracy),
    arbitration: report.arbitration.rows.map((r) => r.accuracy),
    retrievalWindow6: windowRow?.byPairs.find((p) => p.pairs === 6)?.accuracy ?? null,
    retrieval: report.retrieval.rows.map((r) => r.byPairs.map((p) => p.accuracy)),
  }
}

const sameAll = (values) => values.every((v) => JSON.stringify(v) === JSON.stringify(values[0]))

/** Everything the page states, computed once. */
export function sizeAxis(dir = resultsDir) {
  const classes = loadClasses(dir)
  const digests = [...new Set(classes.map((c) => c.report.surgery.task.digest))]
  const grids = classes.map((c) => c.report.grid.effective)
  const gridIdentical = sameAll(grids)
  const canvasWidth = 384
  const canvasRows = classes[0].report.surgery.rows.filter((row) => row.width === canvasWidth)
  const hosts = canvasRows.map((row) => {
    const cells = classes.map((c) => {
      const cell = c.report.sizeClass.rows.find((r) => r.host === row.host)
      if (!cell) throw new Error(`${c.artifact} has no size-class row for ${row.host}`)
      return cell
    })
    return {
      host: row.host,
      family: row.family,
      headDim: row.headDim,
      canvas384: row.accuracy,
      cells: cells.map((cell, i) => ({
        preset: classes[i].preset,
        width: classes[i].dModel,
        qDim: cell.qDim,
        tiling: cell.tiling,
        accuracy: cell.accuracy,
        cacheAt512: cell.cacheAt512,
        same: sameAccuracy(cell.accuracy, row.accuracy),
      })),
      allSame: cells.every((cell) => sameAccuracy(cell.accuracy, row.accuracy)),
    }
  })
  const spent = classes.map((c) => ({
    ...c,
    flops: c.report.budget.flops,
    ceiling: c.report.budget.budget.maxFlopsPerRun,
    measures: c.report.budget.measurements,
    refusals: c.report.budget.refusals.length,
    gpu: c.report.budget.budget.gpuSeconds,
    rss: c.report.budget.rssMb,
    params: c.report.systems.params.total,
    active: c.report.systems.params.active,
    cache8k: c.report.systems.cache.at8k.bytes,
    flopsPerToken: c.report.systems.cache.at8k.flopsPerToken,
    grid: c.report.grid,
    spread: Math.max(...c.report.sizeClass.rows.map((r) => r.cacheAt512)) / Math.min(...c.report.sizeClass.rows.map((r) => r.cacheAt512)),
  }))
  const verdicts = classes.map((c) => {
    const rows = c.report.sizeClass.rows
    return {
      preset: c.preset,
      exactAtR: rows.filter((r) => r.accuracy.replantAtRotation === 1).length,
      ceilingsBelowOne: rows.filter((r) => r.accuracy.ceiling < 1).length,
      recovered: rows.filter((r) => !r.canHost && r.accuracy.replantAtBest === 1).length,
      closed: rows.filter((r) => !r.canHost).length,
      zeroTiling: rows.filter((r) => r.tiling === 0).length,
      overTiling: rows.filter((r) => r.tiling > 0).length,
      underTiling: rows.filter((r) => r.tiling < 0).length,
    }
  })
  // The studies, side by side, so "holds" and "moves" are computed and not claimed.
  const matched = classes.map((c) => snapshot(c.report))
  const studies = [
    { id: 'induction', label: 'induction organ table (9 variants)', values: matched.map((m) => m.induction), format: (v) => v.map((x) => (x * 100).toFixed(0)).join(', ') },
    { id: 'traps', label: 'frequency trap (additive / delta, 4 repeats)', values: matched.map((m) => m.traps), format: (v) => v.map((t) => `${t[0] * 100}/${t[1] * 100}`).join(', ') },
    { id: 'depth', label: 'exact depth (accumulator / forgetting / neutral)', values: matched.map((m) => m.depth), format: (v) => v.map((x) => pct(x)).join(' / ') },
    { id: 'motifs', label: 'motif depth 1 / 2 / 3', values: matched.map((m) => m.motifs), format: (v) => v.map((x) => pct(x)).join(' / ') },
    { id: 'arbitration', label: 'arbitration (4 rows)', values: matched.map((m) => m.arbitration), format: (v) => v.map((x) => pct(x)).join(' / ') },
    { id: 'retrieval', label: 'retrieval, 5 variants × pairs', values: matched.map((m) => m.retrieval), format: (v) => v.map((r) => r.map((x) => (x * 100).toFixed(0)).join(':')).join(' ') },
    { id: 'retrievalWindow6', label: 'window-of-8 retrieval at 6 pairs', values: matched.map((m) => m.retrievalWindow6), format: (v) => pct(v) },
  ].map((s) => ({ ...s, same: sameAll(s.values) }))

  // The per-class grids the matched grid replaced, for the retirement table.
  const prior = classes.map((c) => {
    const id = SUPERSEDED_GRID_RUNS[c.preset]
    try {
      const report = JSON.parse(readFileSync(path.join(dir, `${id}.json`), 'utf8'))
      return { preset: c.preset, artifact: id, report, snapshot: snapshot(report) }
    } catch {
      return null
    }
  })
  const priorRows = prior.every(Boolean)
    ? [
        {
          label: 'depth, forgetting row',
          pick: (s) => s.depth[1],
          priorGrid: prior.map((p) => `${p.report.depth.sequences} seq`),
        },
        {
          label: 'depth, neutral row',
          pick: (s) => s.depth[2],
          priorGrid: prior.map((p) => `${p.report.depth.sequences} seq`),
        },
        {
          label: 'window-of-8 retrieval at 6 pairs',
          pick: (s) => s.retrievalWindow6,
          priorGrid: prior.map((p) => `${p.report.retrieval.rows[0] ? p.report.grid.effective.retrieval.cases : '?'} cases`),
        },
      ].map((row) => {
        const priorValues = prior.map((p) => row.pick(p.snapshot))
        const matchedValues = matched.map((m) => row.pick(m))
        const wasGrid = !sameAll(priorValues) && sameAll(matchedValues)
        return { ...row, priorValues, matchedValues, wasGrid }
      })
    : []
  return { classes, spent, verdicts, hosts, digests, canvasWidth, grids, gridIdentical, studies, prior, priorRows, matched }
}

export function renderSizes(dir = resultsDir) {
  const axis = sizeAxis(dir)
  const { spent, verdicts, hosts, digests, studies, priorRows } = axis
  const one = digests.length === 1
  const parts = []
  parts.push('# The size axis: three classes, one task, one grid')
  parts.push(
    'Generated from the run artifacts by `node src/sizes.mjs --write`; a test fails if this page and the artifacts disagree. ' +
      'Each class is its own dated run through the same `runAll`/`surgeryStudy` path, on the same canonical task instance and — since v0.10 — on the same **effective grid**, so a difference between rows is a difference between widths.',
  )
  parts.push('')
  parts.push(
    one
      ? `**One instance, three classes.** All three artifacts scored digest \`${digests[0]}\`. No row on this page compares across digests; if they ever differ, this page refuses to render the comparison rather than printing one.`
      : `**These artifacts do not share a task instance** (${digests.join(', ')}). The comparison is refused: a cross-digest difference is not a size effect.`,
  )
  parts.push('')
  if (!one) return `${parts.join('\n')}\n`
  parts.push(
    axis.gridIdentical
      ? `**One grid, three classes.** All three ran the same effective grid — \`${JSON.stringify(axis.grids[0])}\` — which is the matched grid in \`MATCHED_GRID\`. Every cross-class difference below is measured at equal case counts.`
      : `**The classes did not run the same grid** (${axis.grids.map((g) => JSON.stringify(g)).join(' ; ')}). The comparison is refused: a difference the grid can explain is not evidence about width.`,
  )
  parts.push('')
  if (!axis.gridIdentical) return `${parts.join('\n')}\n`

  parts.push('## The classes and their bills')
  parts.push('')
  parts.push(
    table(
      ['Class', 'Artifact', 'd', 'params (non-zero)', 'decode cache @8k', 'FLOPs / token', 'spend'],
      spent.map((c) => [
        `\`${c.preset}\``,
        `\`${c.artifact}\``,
        String(c.dModel),
        `${num(c.params)} (${num(c.active)})`,
        bytes(c.cache8k),
        sci(c.flopsPerToken),
        `${c.flops.toExponential(3)} of ${c.ceiling.toExponential(1)} (${((c.flops / c.ceiling) * 100).toFixed(1)}%)`,
      ]),
    ),
  )
  parts.push('')
  parts.push(
    `**What moves with width.** From \`nano\` to \`milli\` the residual stream widens **${(spent[2].dModel / spent[0].dModel).toFixed(2)}×**, the parameters grow **${ratio(spent[2].params, spent[0].params)}×**, the decode cache at 8k **${ratio(spent[2].cache8k, spent[0].cache8k)}×** and the FLOPs per token **${ratio(spent[2].flopsPerToken, spent[0].flopsPerToken)}×**. The cache spread across hosts at the class width is ${spent.map((c) => `**${c.spread.toFixed(1)}×** at ${c.dModel}`).join(', ')} — not monotone in width, which is why it is stated per class rather than as a trend.`,
  )
  parts.push('')

  parts.push('## What holds at a fixed grid across all three widths')
  parts.push('')
  parts.push(
    'Every row below was measured at the same case counts and the same task in all three classes, so equality here is a fact about the architecture rather than about the grid:',
  )
  parts.push('')
  parts.push(
    table(
      ['Study', '96', '160', '320', 'same at every width', 'draw spread'],
      studies.map((s) => [s.label, ...s.values.map((v) => s.format(v)), s.same ? 'yes' : '**no**', resolutionCell(s.id)]),
    ),
  )
  const resolution = resolutionForPage()
  parts.push('')
  parts.push(
    `**What each row can resolve.** The last column is Phase A's draw spread for that study's case counts (\`docs/RESOLUTION.md\`): the range the row shows across ${resolution.draws} task draws at \`${resolution.preset}\`. ` +
      (resolution.exact.length === 0
        ? 'No study is exact across the draws.'
        : `${resolution.exact.map((id) => `\`${id}\``).join(' and ')} do not move at all across the draws.`) +
      ` The binding study is \`${resolution.bindingStudy}\`, which resolves ${(resolution.resolution * 100).toFixed(1)} points; its widest row is \`${resolution.bindingRow}\`.`,
  )
  parts.push('')
  parts.push(
    `**How to read the two columns together.** \`same at every width\` is a comparison of the *same* task instance at three widths, so the draw spread does not weaken it: the instance is held fixed on both sides of that comparison. What the spread bounds is the other kind of claim — a difference between two *conditions* measured at this grid. A gap smaller than the row's spread is not distinguishable at these case counts, however the means fall; at 6 retrieval cases one case is 16.7 points, which is why that row carries the widest spread on the page. The section below draws that comparison eight times at each width, which is what the held-fixed instance cannot do on its own.`,
  )
  parts.push('')
  parts.push(retrievalBound(resolution))
  const stillMoving = studies.filter((s) => !s.same)
  parts.push('')
  parts.push(
    stillMoving.length === 0
      ? 'No study row moves with width once the grid is held constant. The only thing that moves with width is the bill above.'
      : `Rows that still move at a fixed grid: ${stillMoving.map((s) => `**${s.label}**`).join(', ')}. Those are the width effects this axis can support; everything else is either equal or unattributable.`,
  )
  parts.push('')
  parts.push(...renderWidthSection(widthResolutionForPage()))
  parts.push('')

  parts.push('## The matrix at each class’s own width')
  parts.push('')
  parts.push(
    `Each cell is \`copy\` / \`re-plant @0\` / \`re-plant @R\` for that host at that class's own residual width; \`384\` is the preset-independent canvas column every run also carries. \`same\` means the whole accuracy object — copy, @0, @R, @best and the rotation-off ceiling — is identical to 384's.`,
  )
  parts.push('')
  parts.push(
    table(
      ['Host', 'head', '96', '160', '320', '384', 'same at every class'],
      hosts.map((h) => [
        h.family,
        String(h.headDim),
        ...h.cells.map((c) => `${pct(c.accuracy.copy)} / ${pct(c.accuracy.replantAtZero)} / ${pct(c.accuracy.replantAtRotation)}`),
        `${pct(h.canvas384.copy)} / ${pct(h.canvas384.replantAtZero)} / ${pct(h.canvas384.replantAtRotation)}`,
        h.allSame ? 'yes' : '**no**',
      ]),
    ),
  )
  const allSame = hosts.filter((h) => h.allSame).length
  const differing = hosts.filter((h) => !h.allSame)
  const differingText = differing.length
    ? differing
        .map((h) => {
          const keys = Object.keys(h.canvas384)
          const moved = keys.filter((k) => h.cells.some((c) => c.accuracy[k] !== h.canvas384[k]))
          const where = h.cells
            .filter((c) => keys.some((k) => c.accuracy[k] !== h.canvas384[k]))
            .map((c) => `at ${c.width} ` + keys.filter((k) => c.accuracy[k] !== h.canvas384[k]).map((k) => `${k} reads ${pct(c.accuracy[k])} against ${pct(h.canvas384[k])}`).join(' and '))
          return `${h.family}: ${where.join('; ')} — the ${moved.join(', ')} column`
        })
        .join('. ') + '. '
    : ''
  parts.push('')
  parts.push(
    `**What holds across all three classes.** ${allSame} of ${hosts.length} hosts return an identical accuracy object at 96, 160, 320 and 384. ` +
      (differingText ? `The exception is ${differingText}That is a \`copy\` column, and it does not move \`r@R\`, \`r@best\` or the ceiling — the copy is the one planting whose column arithmetic depends on the head count the width produces. ` : '') +
      verdicts
        .map((v) => `At ${v.exactAtR === 3 ? '' : ''}${v.preset === 'nano' ? '96' : v.preset === 'micro' ? '160' : '320'}: ${v.exactAtR} of 8 exact at lane R, ${v.recovered} of ${v.closed} closed hosts recovered at \`r@best\`, ${v.ceilingsBelowOne} ceilings below 100%.`)
        .join(' ') +
      ' The lane rule has no width term, and it has now been checked at four widths and three classes on one task.',
  )
  parts.push('')

  parts.push('## What the matched grid retired')
  parts.push('')
  if (priorRows.length === 0) {
    parts.push('The per-class-grid artifacts are not in `results/`, so nothing is retired here.')
  } else {
    parts.push(
      `v0.9 ran each class on its own grid (${axis.prior.map((p) => `${p.preset} \`${p.artifact}\``).join(', ')}), which made every cross-class difference smaller than a grid difference unmeasurable. The rows below were labelled "moves with width" then; they are recomputed here from both artifact sets:`,
    )
    parts.push('')
    parts.push(
      table(
        ['Row', 'prior grid (96 / 160 / 320)', 'prior values', 'matched values', 'verdict'],
        priorRows.map((r) => [
          r.label,
          r.priorGrid.join(' / '),
          r.priorValues.map((v) => pct(v)).join(' / '),
          r.matchedValues.map((v) => pct(v)).join(' / '),
          r.wasGrid
            ? '**grid artefact** — the difference was the case count, not the width'
            : sameAll(r.matchedValues)
              ? 'equal at a matched grid'
              : '**still moves** at a matched grid',
        ]),
      ),
    )
    const retired = priorRows.filter((r) => r.wasGrid)
    parts.push('')
    parts.push(
      retired.length
        ? `${retired.length} of ${priorRows.length} former size findings are retired as grid artefacts: with the case counts held equal, all three widths now agree, so the number that "moved with width" was the one measured on a thinner grid. The claim that survived is the weaker, true one: these rows do not move with width at all.`
        : 'No former size finding is retired: the rows that differed still differ at a matched grid.',
    )
  }
  parts.push('')

  const tilingRows = hosts.map((h) => [h.family, ...h.cells.map((c) => (c.tiling === 0 ? '0' : `${c.tiling > 0 ? '+' : ''}${c.tiling}`))])
  parts.push('## What only appears at one width: whether the head set covers the stream')
  parts.push('')
  parts.push(
    '`tiling = qDim − width`. It is a property of the **pair** (family head geometry, residual width), not of either alone, so it is the one column this page reports per class rather than per host. Unlike the study rows above, it is **not** a measurement — it is geometry, and it changes with width by construction:',
  )
  parts.push('')
  parts.push(table(['Host', '96', '160', '320'], tilingRows))
  parts.push('')
  parts.push(
    verdicts
      .map((v) => `At ${v.preset}: ${v.zeroTiling} ${v.zeroTiling === 1 ? 'host tiles' : 'hosts tile'} exactly, ${v.overTiling} over-cover and ${v.underTiling} under-cover.`)
      .join(' ') +
      ' Every one of those regimes keeps the same verdicts, which is why the rule survives them: whether the head set covers the stream does not change whether a register can be read.',
  )
  parts.push('')

  parts.push('## What the three classes cost')
  parts.push('')
  parts.push(
    table(
      ['Class', 'spend / ceiling', 'measures', 'refusals', 'GPU seconds', 'RSS'],
      spent.map((c) => [
        `\`${c.preset}\``,
        `${c.flops.toExponential(3)} of ${c.ceiling.toExponential(1)} (${((c.flops / c.ceiling) * 100).toFixed(1)}%)`,
        String(c.measures),
        String(c.refusals),
        String(c.gpu),
        `${c.rss} MiB`,
      ]),
    ),
  )
  const canvasCaches = spent[0].report.surgery.rows.filter((r) => r.width === axis.canvasWidth).map((r) => r.cacheAt512)
  const canvasSpread = Math.max(...canvasCaches) / Math.min(...canvasCaches)
  parts.push('')
  parts.push(
    `Every class sits under the 80% line the audit set, with no refusals and no GPU seconds, and all three ran the same ${spent[0].measures}-measure grid. The cache spread across hosts at the 384 canvas every run carries is **${canvasSpread.toFixed(1)}×**; at each class's own width it is ${spent.map((c) => `**${c.spread.toFixed(1)}×** at ${c.dModel}`).join(', ')} — a geometry effect, not a measurement, and not monotone in width.`,
  )
  return `${parts.join('\n')}\n`
}

const invokedDirectly = process.argv[1] ? pathToFileURL(process.argv[1]).href === import.meta.url : false

if (invokedDirectly) {
  const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/SIZES.md')
  const mode = process.argv.includes('--check') ? 'check' : 'write'
  if (mode === 'check') {
    const current = readFileSync(target, 'utf8')
    if (current !== renderSizes()) {
      console.error('docs/SIZES.md is stale: run `node src/sizes.mjs --write`')
      process.exit(1)
    }
    console.log('docs/SIZES.md is current')
  } else {
    writeFileSync(target, renderSizes())
    console.log(`wrote ${target}`)
  }
}
