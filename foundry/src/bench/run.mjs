#!/usr/bin/env node
/**
 * Run the suite and write the record.
 *
 * A run produces three things, all of them dated: a JSON file with every
 * number, a Markdown file a person can read, and one appended line in
 * `results/ledger.md`. The ledger is append-only on purpose — it is the
 * date-to-date history of what this foundry has measured, and a run that is
 * later contradicted should be visible rather than overwritten.
 */

import { mkdir, readdir, writeFile, appendFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { assertCpuOnly } from '../guard.mjs'
import { inductionStudy, retrievalStudy, depthStudy, moeStudy, sizeStudy, systemStudy, sweepStudy, runAll } from './suite.mjs'
import { renderSurgery, renderSizeClass, renderLanes, renderSchedule } from './render.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const resultsDir = path.resolve(here, '../../results')

const pct = (x) => `${(x * 100).toFixed(1)}%`
const num = (x) => x.toLocaleString('en-US')
const sci = (x) => x.toExponential(2)
const bytes = (x) => (x < 1048576 ? `${Math.round(x / 1024)} KB` : `${(x / 1048576).toFixed(2)} MiB`)

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

function renderMarkdown(report, runId) {
  const parts = []
  parts.push(`# MOSAIC run ${runId}`)
  parts.push(`Preset **${report.preset}** · generated ${report.generatedAt} · GPU seconds used: **0** · FLOPs accounted: ${sci(report.budget.flops)} of the ${sci(report.budget.budget.maxFlopsPerRun)} per-run ceiling (${((report.budget.flops / report.budget.budget.maxFlopsPerRun) * 100).toFixed(0)}% used, ${report.budget.refusals.length} refusals)`)
  if (report.grid) {
    parts.push(`Measure grid: **${report.grid.reduced ? `reduced for ${report.preset}` : 'default'}** — ${report.grid.note}`)
    if (report.grid.reduced) parts.push(`\n\`\`\`json\n${JSON.stringify(report.grid.declared, null, 2)}\n\`\`\``)
  }
  parts.push('')
  parts.push('## Induction, by organ')
  parts.push(
    table(
      ['Variant', 'Params (held / non-zero)', 'Accuracy', 'Rule oracle', 'Chance'],
      report.induction.rows.map((r) => [r.label, `${num(r.params)} / ${num(r.activeParams)}`, pct(r.accuracy), pct(r.ruleOracle), pct(r.chance)]),
    ),
  )
  parts.push('')
  parts.push('### The pair, arbitrated, by distance to the previous occurrence')
  const hybrid = report.induction.rows.find((r) => r.label.startsWith('MOSAIC pair, fused and arbitrated'))
  if (hybrid) {
    parts.push(table(['Distance', 'n', 'Model', 'Rule', 'Fidelity'], hybrid.buckets.map((b) => [b.bucket, num(b.n), pct(b.model), pct(b.rule), pct(b.fidelity)])))
  }
  parts.push('')
  parts.push('### The frequency trap (a bigram seen k times, then seen once more)')
  if (report.induction.traps) {
    parts.push(
      table(
        ['Times the old bigram was seen', 'Additive memory', 'Delta-rule memory'],
        report.induction.traps.map((r) => [r.repeats, pct(r.additive), pct(r.delta)]),
      ),
    )
  }
  parts.push('')
  parts.push('## Arbitration between the window and the linear organ')
  if (report.arbitration) {
    parts.push(
      table(
        ['Layout', 'Combination', 'Accuracy', 'Window alone', 'Linear alone', 'Disagreement', 'Window right (disagreed)', 'Linear right (disagreed)', 'Purity (disagreed)', 'Window weight'],
        report.arbitration.rows.map((r) => [
          r.layout,
          r.mode,
          pct(r.accuracy),
          pct(r.windowAccuracy),
          pct(r.linearAccuracy),
          pct(r.disagreement),
          pct(r.windowRightWhenDisagreed),
          pct(r.linearRightWhenDisagreed),
          pct(r.purityWhenDisagreed),
          r.meanWindowWeight === null ? '—' : r.meanWindowWeight.toFixed(3),
        ]),
      ),
    )
    parts.push('')
    parts.push("The sum's answer is whatever the ratio of the two gains says; the policy's is the more decisive vote, normalised, so it does not care.")
    parts.push(table(['Window gain', 'Sum', 'Policy'], report.arbitration.sweep.map((r) => [r.windowGain.toFixed(2), pct(r.sum), pct(r.policy)])))
  }
  parts.push('')
  parts.push('## Retrieval, by number of pairs')
  parts.push(
    table(
      ['Variant', ...report.retrieval.rows[0].byPairs.map((p) => `${p.pairs} pairs`)],
      report.retrieval.rows.map((r) => [r.label, ...r.byPairs.map((p) => pct(p.accuracy))]),
    ),
  )
  parts.push('')
  parts.push('## Depth tracking')
  parts.push(
    table(
      ['Variant', 'Exact', 'Max error', '≤ 8', '9–24', '25+', 'Window bound (analytic)'],
      report.depth.rows.map((r) => [
        r.label,
        pct(r.exactRate),
        r.maxError.toFixed(3),
        ...['1–8', '9–24', '25+'].map((b) => {
          const row = r.byDepth.find((x) => x.bucket === b)
          return row ? pct(row.exact) : '—'
        }),
        pct(r.analyticWindowAccuracy),
      ]),
    ),
  )
  parts.push('')
  parts.push('## Sparse dispatch')
  const m = report.moe
  parts.push(
    table(
      ['Measure', 'Value'],
      [
        ['Routing purity against the planted class rule', pct(m.purity)],
        ['Load imbalance (max / min)', Number.isFinite(m.imbalance) ? m.imbalance.toFixed(2) : '∞'],
        ['Load per expert', m.load.map((x) => x.toFixed(3)).join(' · ')],
        ['Experts · top-k', `${m.experts} · ${m.topK}`],
        ['Gate mass error (should be 0)', m.gateSumError.toExponential(2)],
        ['Active FLOPs / dense FLOPs', pct(m.activeFlopsFraction)],
        ['Smallest capacity factor that drops nothing', m.dispatch.losslessFactor.toFixed(2)],
      ],
    ),
  )
  parts.push('')
  parts.push('### Capacity: what a bucket that size would drop')
  parts.push('')
  const cap = m.dispatch
  parts.push(
    table(
      ['Factor', 'Bucket', 'Tokens dropped', 'Served FLOPs / dense', 'Drop by class'],
      cap.rows.map((r) => [
        r.factor.toFixed(2),
        String(r.bucket),
        pct(r.tokenDropRate),
        pct(r.denseFlopsFraction),
        r.byClass.map((c) => pct(c.dropped)).join(' · '),
      ]),
    ),
  )
  const atOne = cap.rows.find((r) => r.factor === 1)
  parts.push('')
  parts.push(`Classes, in order: ${cap.rows[0].byClass.map((c) => c.members).join(' · ')}.`)
  parts.push('')
  parts.push(
    `At the usual factor of 1.00 the buckets drop ${atOne.tokensDropped} of ${m.routedTokens} tokens ` +
      `(${pct(atOne.tokenDropRate)}), and the smallest factor that drops none is ${cap.losslessFactor.toFixed(2)}. ` +
      `The drop is not noise: the per-class column shows which classes pay. No factor above ${cap.losslessFactor.toFixed(2)} ` +
      `is tabulated: a wider bucket cannot drop anything the lossless row has not already shown. There is no gate-mass ` +
      `column here, because at top-${m.topK} every gate normalises to 1 and the column would repeat the token column; ` +
      `the top-2 table below has one, on a plant that gives each token two experts of its own.`,
  )
  if (report.moeTop2) {
    const m2 = report.moeTop2
    const cap2 = m2.dispatch
    parts.push('')
    parts.push(`## Sparse dispatch at top-2 (${m2.preset}, ${m2.experts} experts, ${m2.topK} per token)`)
    parts.push('')
    parts.push(
      table(
        ['Measure', 'Value'],
        [
          ['Assignment pair as planted', pct(m2.pairRate)],
          ['Primary expert as planted', pct(m2.purity)],
          ['Load imbalance (max / min)', m2.imbalance.toFixed(2)],
          ['Load per expert', m2.load.map((x) => x.toFixed(3)).join(' · ')],
          ['Gate mass error (should be 0)', m2.gateSumError.toExponential(2)],
          ['Primary gate share, min / max', `${pct(m2.primaryGateShare.min)} / ${pct(m2.primaryGateShare.max)}`],
          ['Active FLOPs / dense FLOPs', pct(m2.activeFlopsFraction)],
          ['Smallest capacity factor that drops nothing', cap2.losslessFactor.toFixed(2)],
          ['Answer per expert', m2.answers.join(' · ')],
          ['Intact answer accuracy', `${pct(m2.answerReadout.accuracy)} of ${num(m2.answerReadout.n)} positions (chance ${pct(m2.answerReadout.chance)})`],
        ],
      ),
    )
    parts.push('')
    parts.push('### Capacity at top-2: the same bucket, filled four ways')
    parts.push('')
    const ruleRows = []
    const byRule = [['arrival order', cap2.rows]]
    for (const [label, set] of [['heaviest first', cap2.heaviest], ['token heavy first', cap2.token], ['global budget', cap2.global]]) {
      if (set) byRule.push([label, set.rows])
    }
        // One factor's rows, with a factor at which every rule renders the same
    // numbers collapsed to a single row: the label was the only difference, and
    // three copies of one row is the repetition this table was cut for.
    const ruleCells = (r) => [
      String(r.bucket),
      `${num(r.assignmentsDropped)} of ${num(m2.routedTokens * m2.topK)} (${pct(r.assignmentDropRate)})`,
      num(r.heavyDropped),
      pct(r.massDropRate),
      `${num(r.tokensDropped)} whole · ${num(r.tokensPartial)} partial`,
      r.byClass.map((c) => pct(c.dropped)).join(' · '),
    ]
    const answerCells = (r) => [
      pct(1 - r.answerLossRate),
      `${num(r.positionsLostPrimary)} (${pct(r.answerLossRate)})`,
      pct(r.denseFlopsFraction),
      `${num(r.peakBucket)} (cap ${num(r.bucket)})`,
    ]
    const rowsAt = (factor, cells) => {
      const pairs = []
      for (const [label, rows] of byRule) {
        const r = rows.find((x) => x.factor === factor)
        // A rule is tabulated only up to its own lossless factor. The global
        // budget stops at 1.00 here; above that every factor drops nothing it
        // has not already shown, so those rows would repeat each other.
        if (r) pairs.push([label, r])
      }
      const same = pairs.length > 1 && pairs.every(([, r]) => cells(r).join('|') === cells(pairs[0][1]).join('|'))
      return same ? [['every per-expert rule', pairs[0][1]]] : pairs
    }
    for (const factor of cap2.factors) {
      for (const [label, r] of rowsAt(factor, ruleCells)) ruleRows.push([factor.toFixed(2), label, ...ruleCells(r)])
    }
    parts.push(
      table(
        ['Factor', 'Rule', 'Bucket', 'Assignments dropped', 'Heavy assignments dropped', 'Gate mass dropped', 'Tokens with no expert', 'Drop by class'],
        ruleRows,
      ),
    )
    parts.push('')
    parts.push(`Classes, in order: ${cap2.rows[0].byClass.map((c) => c.members).join(' · ')}.`)
    parts.push('')
    // What each rule costs in the currency the answer is scored in: heavy
    // assignments dropped, against the floor every per-expert order must shed.
    const tightest = cap2.factors[0]
    const tightFifo = cap2.rows[0]
    const tightHeavy = cap2.heaviest?.rows[0]
    const tightToken = cap2.token?.rows[0]
    if (tightHeavy) {
      parts.push(
        `At ${tightest.toFixed(2)} every per-expert rule sheds the same ${num(tightFifo.assignmentsDropped)} of ` +
          `${num(m2.routedTokens * m2.topK)} assignments — each expert has the same load and the same number of slots, so the ` +
          `count is the dispatch's, not the rule's — and the heavy column is where they part. Each expert must shed ` +
          `${num(tightHeavy.heavyDropFloor)} heavy assignments at that bucket size, whatever the order; heaviest-first sheds ` +
          `exactly that many, and arrival order sheds ${num(tightFifo.heavyDropped)} ` +
          `(${num(tightFifo.heavyDropped - tightHeavy.heavyDropFloor)} above the floor). The floor is a sentence and not ` +
          `a column, because the three rules that reach it print their heavy count on it: a column would restate the ` +
          `number beside it in every row but arrival order's. The gate mass follows the same way: ` +
          `${pct(tightFifo.massDropRate)} against ${pct(tightHeavy.massDropRate)}.`,
      )
    }
    if (tightToken) {
      const same = cap2.token.rows.every((r, i) => {
        const h = cap2.heaviest.rows[i]
        return r.factor === h.factor && r.heavyDropped === h.heavyDropped && r.positionsLostPrimary === h.positionsLostPrimary
      })
      parts.push('')
      parts.push(
        `The token rule — keep each token's heavier assignment, shed the light one — ${same ? 'is the same rule on this ' : 'differs on this '}` +
          `dispatch: at ${tightest.toFixed(2)} it drops ${num(tightToken.heavyDropped)} heavy assignments and costs ` +
          `${num(tightToken.positionsLostPrimary)} answers, against heaviest-first's ${num(tightHeavy.heavyDropped)} and ` +
          `${num(tightHeavy.positionsLostPrimary)}${same ? ', and the same holds at every factor in the table' : ''}. That is arithmetic ` +
          `rather than a tuning result: a token's two gates sum to 1, so its heavy assignment carries at least half of its ` +
          `routed weight and its light one at most half, and no bucket can prefer one token's light assignment to another ` +
          `token's heavy one. A gate-ordered bucket therefore already is the token rule, and what is left is not a rule's ` +
          `choice but the bucket's size — the floor.`,
      )
    }
    const globalRows = cap2.global?.rows ?? []
    const globalTight = globalRows.find((r) => r.factor === tightest)
    if (globalTight) {
      parts.push('')
      parts.push(
        `Only a different *constraint* beats that. The global budget keeps the same factor's worth of assignments without a ` +
          `per-expert bucket and spends them on heavy assignments first: at ${tightest.toFixed(2)} it sheds ` +
          `${pct(globalTight.assignmentDropRate)} of the assignments (${num(globalTight.assignmentsDropped)}) and ` +
          `${num(globalTight.heavyDropped)} heavy ones, and its peak bucket is ${num(globalTight.peakBucket)} against the ` +
          `${num(tightFifo.bucket)} that factor reserves for every expert. So the price of keeping every answer is a payload ` +
          `${(globalTight.peakBucket / tightFifo.bucket).toFixed(1)}× the bucket — not a better ordering. Its rows stop at ` +
          `${cap2.global.losslessFactor.toFixed(2)}, where it drops nothing: the factors above that one repeated that row ` +
          `and are not tabulated.`,
      )
    }

    // The bucket's cost in answers and in FLOPs. The readout establishes which
    // assignment the answer needs; the columns are the count of tokens whose
    // heavier assignment the bucket took, and what the rule actually served.
    parts.push('')
    parts.push('### What the bucket costs the answer, and what it serves')
    parts.push('')
    parts.push(
      `The experts are given something to say — expert “e” writes its signature token (${m2.answers.join(' · ')}) into the ` +
        `answer register and a readout copies it into the token block — so the model answers a next-token rule, and intact it ` +
        `answers ${pct(m2.answerReadout.accuracy)} of ${num(m2.answerReadout.n)} positions at ${pct(m2.answerReadout.chance)} chance. ` +
        `On this plant a bucket's cost in answers is one number, and it is the number the mask already holds: a token is cost ` +
        `an answer when its heavier assignment went. The readout is what establishes that, and the replay that checks it is a ` +
        `floor rather than a table.`,
    )
    parts.push('')
    parts.push(
      table(
        ['Factor', 'Rule', 'Answers still right', 'Answers lost', 'Served FLOPs / dense', 'Peak per-expert bucket'],
        cap2.factors.flatMap((factor) =>
          rowsAt(factor, answerCells).map(([label, r]) => [factor.toFixed(2), label, ...answerCells(r)]),
        ),
      ),
    )
    const keepsEveryAnswer = (rows) => rows.find((r) => r.positionsLostPrimary === 0) ?? null
    const ladder = []
    for (const [label, rows] of byRule) {
      const r = keepsEveryAnswer(rows)
      if (r) ladder.push(`${label} at ${r.factor.toFixed(2)} on ${pct(r.denseFlopsFraction)} of dense FLOPs`)
    }
    parts.push('')
    parts.push(
      `The smallest factor in the table that keeps every answer, and what it serves: ${ladder.join(' · ')}. The served-FLOPs ` +
        `column is set by the factor and is identical under every per-expert rule — the bucket sheds the same count however ` +
        `it is filled — so a rule buys answers, not FLOPs. Only the global budget moves the FLOPs, because it does not leave ` +
        `an underfull expert's slots unused, and it pays for that in the peak column.`,
    )
  }
  parts.push('')
  parts.push('## Systems')
  const s = report.systems
  parts.push(
    table(
      ['Measure', 'Value'],
      [
        ['Cached decode vs full prefill, max logit difference', s.decodeEquivalence.maxLogitDiff.toExponential(2)],
        ['Cache at 8k tokens', `${(s.cache.at8k.bytes / 1048576).toFixed(2)} MiB`],
        ['Cache at 32k tokens', `${(s.cache.at32k.bytes / 1048576).toFixed(2)} MiB`],
        ['Decode intensity at 8k (FLOP/byte)', s.cache.at8k.intensity.toFixed(1)],
        ['Balance point, laptop CPU', s.cache.balance['laptop cpu, 8 cores, fp32']?.toFixed(1) ?? '—'],
        ['Residual RMS, embedding → final block', s.signal.map((p) => p.rms.toFixed(2)).join(' → ')],
      ],
    ),
  )
  parts.push('')
  parts.push('## The same circuit at three widths (measured)')
  if (report.sweep) {
    parts.push(
      table(
        ['Preset', 'dModel', 'Params (held / non-zero)', 'Accuracy', 'Seconds', 'Tokens / second'],
        report.sweep.rows.map((r) => [r.preset, r.dModel, `${num(r.params)} / ${num(r.activeParams)}`, pct(r.accuracy), r.seconds.toFixed(2), Math.round(r.tokensPerSecond).toLocaleString('en-US')]),
      ),
    )
  }
  parts.push('')
  parts.push('## The same motif, stacked (measured)')
  if (report.motifs) {
    parts.push(
      table(
        ['Motifs', 'Blocks', 'Params (held / non-zero)', 'Accuracy', 'Rule oracle', 'Cache @ 512 tokens'],
        report.motifs.rows.map((r) => [
          String(r.motifs),
          String(r.blocks),
          `${num(r.params)} / ${num(r.activeParams)}`,
          pct(r.accuracy),
          pct(r.ruleOracle),
          bytes(r.cacheAt512),
        ]),
      ),
    )
  }
  parts.push('')
  parts.push(...renderSurgery(report))
  parts.push(...renderSizeClass(report))
  parts.push(...renderLanes(report))
  parts.push(...renderSchedule(report))
  parts.push('## The measured presets (accounted, not run)')
  if (report.sizes.presets) {
    parts.push(
      table(
        ['Preset', 'd', 'blocks', 'params (held / non-zero)', 'cache at 8k', 'cache at 32k'],
        report.sizes.presets.map((r) => [
          r.preset,
          r.dModel,
          r.blocks,
          `${num(r.params)} / ${num(r.active)}`,
          bytes(r.cacheAt8k),
          bytes(r.cacheAt32k),
        ]),
      ),
    )
    parts.push('')
  }
  parts.push('## Size ladder (accounted, not run)')
  parts.push(
    table(
      ['Model', 'Params', 'Active / token', 'FLOPs / token', 'Cache at context', 'Intensity'],
      report.sizes.rows.map((r) => [r.name, num(Math.round(r.params)), num(Math.round(r.activeParamsPerToken)), sci(r.flopsPerToken), `${(r.cacheAtContext / 1048576).toFixed(1)} MiB`, r.intensity.toFixed(1)]),
    ),
  )
  parts.push('')
  parts.push('---')
  parts.push('Every figure above is arithmetic over a real forward pass, or accounting over a shape. No GPU work, no gradients, no training.')
  return parts.join('\n')
}

async function nextRunId(date) {
  if (!existsSync(resultsDir)) return { id: `${date}-run01`, n: 1 }
  const files = await readdir(resultsDir)
  const prefix = `${date}-run`
  // The id comes from the highest id already on disk, not from the file count:
  // each run writes two files (JSON and Markdown), so counting files stepped the
  // number by two and left every id after run24 even.
  const ids = files
    .filter((f) => f.startsWith(prefix))
    .map((f) => Number.parseInt(f.slice(prefix.length, prefix.length + 2), 10))
    .filter((n) => Number.isFinite(n))
  const n = ids.length > 0 ? Math.max(...ids) + 1 : 1
  return { id: `${date}-${`run${String(n).padStart(2, '0')}`}`, n }
}

async function main() {
  assertCpuOnly()
  const argv = process.argv.slice(2)
  const args = new Set(argv)
  const presetArg = argv.find((a) => a.startsWith('--preset='))?.split('=')[1]
  await mkdir(resultsDir, { recursive: true })
  const date = new Date().toISOString().slice(0, 10)
  const { id: runId } = await nextRunId(date)

  let report
  if (args.has('--sizes')) {
    report = { preset: 'accounting', generatedAt: new Date().toISOString(), sizes: sizeStudy(), budget: { flops: 0 } }
  } else if (args.has('--ablations')) {
    report = { preset: 'nano', generatedAt: new Date().toISOString(), induction: inductionStudy('nano'), budget: { flops: 0 } }
  } else {
    report = runAll(presetArg ?? 'nano')
  }

  // The Markdown renderer is the *full* report; a partial study (--sizes,
  // --ablations) has no sections for it to render, so it prints its own table
  // rather than tripping over the ones it does not have.
  const fullReport = Boolean(report.induction && report.retrieval && report.depth)

  // A partial study writes nothing unless asked. It used to write a JSON with no
  // ledger row, which is exactly how `results/run09.json` became an orphan: a
  // file that looks like a run, is not in the ledger, and cannot be quoted. The
  // repo's rule is one artifact per ledger row, so `--write` is the only way to
  // keep a partial one, and it says so.
  let jsonPath = null
  if (fullReport || args.has('--write')) {
    jsonPath = path.join(resultsDir, `${runId}.json`)
    await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`)
  }

  let markdownPath = null
  if (fullReport) {
    markdownPath = path.join(resultsDir, `${runId}.md`)
    await writeFile(markdownPath, `${renderMarkdown(report, runId)}\n`)
  }

  const ledgerPath = path.join(resultsDir, 'ledger.md')
  if (!existsSync(ledgerPath)) {
    await writeFile(ledgerPath, '# The ledger\n\nOne line per run, appended and never edited. Every number in a line is the number the JSON of that run holds.\n\nThe arbitration column exists from v0.2; rows written before it repeat the\ninduction figure there, because that run measured no arbitration.\n\n| Run | Preset | Induction (hybrid) | Arbitration (policy) | Depth exact | Cache @ 8k |\n| --- | --- | --- | --- | --- | --- |\n')
  }
  // Only a complete run goes in the ledger: a row with four em-dashes is not a
  // measurement, and a ledger of rows that are not comparable is not a ledger.
  const hybridRow = fullReport ? report.induction.rows.find((r) => r.label.startsWith('MOSAIC pair, fused and arbitrated')) : null
  const depthRow = fullReport ? report.depth.rows[0] : null
  const arbitrationRow = fullReport && report.arbitration ? report.arbitration.rows.find((r) => r.mode === 'policy' && r.layout.startsWith('copies inside')) : null
  if (fullReport) await appendFile(
    ledgerPath,
    `| ${runId} | ${report.preset} | ${hybridRow ? pct(hybridRow.accuracy) : '—'} | ${arbitrationRow ? pct(arbitrationRow.accuracy) : '—'} | ${depthRow ? pct(depthRow.exactRate) : '—'} | ${report.systems ? `${(report.systems.cache.at8k.bytes / 1048576).toFixed(2)} MiB` : '—'} |\n`,
  )

  // Print the human-readable form too, so a terminal run is enough.
  if (fullReport) console.log(renderMarkdown(report, runId))
  else if (report.induction) {
    console.log(
      table(
        ['Variant', 'Params (held / non-zero)', 'Accuracy', 'Rule oracle', 'Chance'],
        report.induction.rows.map((r) => [r.label, `${num(r.params)} / ${num(r.activeParams)}`, pct(r.accuracy), pct(r.ruleOracle), pct(r.chance)]),
      ),
    )
  } else console.log(`wrote ${jsonPath}`)
  console.log(`\nwrote ${jsonPath}${markdownPath ? `\nwrote ${markdownPath}` : ''}\nwrote ${ledgerPath}`)
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error)
  process.exit(1)
})
