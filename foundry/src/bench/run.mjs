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
  parts.push(`Preset **${report.preset}** · generated ${report.generatedAt} · GPU seconds used: **0** · FLOPs accounted: ${sci(report.budget.flops)}`)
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
    parts.push('### Capacity at top-2: the same bucket, filled two ways')
    parts.push('')
    const ruleRows = []
    const byRule = cap2.heaviest ? [['fifo', cap2.rows], ['heaviest first', cap2.heaviest.rows]] : [['fifo', cap2.rows]]
    for (const factor of cap2.factors) {
      for (const [label, rows] of byRule) {
        const r = rows.find((x) => x.factor === factor)
        ruleRows.push([
          factor.toFixed(2),
          label,
          String(r.bucket),
          `${num(r.assignmentsDropped)} of ${num(m2.routedTokens * m2.topK)} (${pct(r.assignmentDropRate)})`,
          pct(r.massDropRate),
          `${num(r.tokensDropped)} whole · ${num(r.tokensPartial)} partial`,
          r.byClass.map((c) => pct(c.dropped)).join(' · '),
        ])
      }
    }
    parts.push(
      table(
        ['Factor', 'Rule', 'Bucket', 'Assignments dropped', 'Gate mass dropped', 'Tokens with no expert', 'Drop by class'],
        ruleRows,
      ),
    )
    const atOne2 = cap2.rows.find((r) => r.factor === 1) ?? cap2.rows[0]
    const heavy2 = cap2.heaviest?.rows.find((r) => r.factor === atOne2.factor)
    parts.push('')
    parts.push(`Classes, in order: ${cap2.rows[0].byClass.map((c) => c.members).join(' · ')}.`)
    parts.push('')
    if (heavy2) {
      parts.push(
        `At the usual factor of ${atOne2.factor.toFixed(2)} both rules shed the same ${num(atOne2.assignmentsDropped)} of ` +
          `${num(m2.routedTokens * m2.topK)} assignments (${pct(atOne2.assignmentDropRate)}): each expert has the same load and ` +
          `the same number of slots, so the count is a property of the dispatch, not of the rule. What the rule decides is ` +
          `which assignments go. First-come-first-served loses ${pct(atOne2.massDropRate)} of the routed gate mass and leaves ` +
          `${num(atOne2.tokensDropped)} tokens with no expert at all; keeping the heavier assignment first loses ` +
          `${pct(heavy2.massDropRate)} of the mass and leaves ${num(heavy2.tokensDropped)} tokens with none. The gate mass is ` +
          `the column that separates them — with a plant whose primary carries ${pct(m2.primaryGateShare.min)} to ` +
          `${pct(m2.primaryGateShare.max)} of a token's routed weight, a rule that can see the gate keeps more of it — and ` +
          `at top-1 the two rules cannot differ, because every gate is 1.`,
      )
    } else {
      parts.push(
        `At the usual factor of ${atOne2.factor.toFixed(2)} the buckets drop ${num(atOne2.assignmentsDropped)} of ` +
          `${num(m2.routedTokens * m2.topK)} assignments (${pct(atOne2.assignmentDropRate)}) carrying ` +
          `${pct(atOne2.massDropRate)} of the routed gate mass; ${num(atOne2.tokensDropped)} tokens lose both experts and ` +
          `${num(atOne2.tokensPartial)} lose one of two.`,
      )
    }

    // The bucket's cost in answers. The readout establishes which assignment the
    // answer needs; this column is the count of tokens whose heavier assignment
    // the bucket took, and the floors replay the bucket to check that identity.
    const oneFifo = cap2.rows.find((r) => r.factor === 1)
    const oneHeavy = cap2.heaviest?.rows.find((r) => r.factor === 1)
    const tight = cap2.rows[0]
    const tightHeavy = cap2.heaviest?.rows[0]
    parts.push('')
    parts.push('### What the bucket costs the answer')
    parts.push('')
    parts.push(
      `The experts are given something to say — expert “e” writes its signature token (${m2.answers.join(' · ')}) into the ` +
        `answer register and a readout copies it into the token block — so the model answers a next-token rule, and intact it ` +
        `answers ${pct(m2.answerReadout.accuracy)} of ${num(m2.answerReadout.n)} positions at ${pct(m2.answerReadout.chance)} chance. ` +
        `On this plant a bucket's cost in answers is one number, and it is the same number the mask already holds: a token is cost ` +
        `an answer when its heavier assignment went. The column is here because the readout is what establishes that, and the ` +
        `replay that checks it is a floor rather than a table — on the same plant, accuracy equals one minus this rate at every ` +
        `factor and rule, with every token that keeps its heavier assignment right and every token that loses it wrong.`,
    )
    parts.push('')
    parts.push(
      table(
        ['Factor', 'Rule', 'Answers still right', 'Tokens whose heavy assignment went', 'Assignments dropped', 'Gate mass dropped'],
        cap2.factors.flatMap((factor) =>
          byRule.map(([label, rows]) => {
            const r = rows.find((x) => x.factor === factor)
            return [
              factor.toFixed(2),
              label,
              pct(1 - r.answerLossRate),
              `${num(r.positionsLostPrimary)} of ${num(m2.routedTokens)} (${pct(r.answerLossRate)})`,
              `${num(r.assignmentsDropped)} (${pct(r.assignmentDropRate)})`,
              pct(r.massDropRate),
            ]
          }),
        ),
      ),
    )
    if (oneHeavy) {
      parts.push('')
      parts.push(
        `At factor 1.00 arrival order costs ${num(oneFifo.positionsLostPrimary)} of ${num(m2.routedTokens)} answers ` +
          `(${pct(oneFifo.answerLossRate)}) and keeping the heavier assignment first costs ` +
          `${num(oneHeavy.positionsLostPrimary)} (${pct(oneHeavy.answerLossRate)}), although it still sheds ` +
          `${pct(oneHeavy.massDropRate)} of the routed gate mass: every assignment it sheds is the partner's, and the answer is ` +
          `the heavier expert's. At ${tight.factor.toFixed(2)} the same two rules cost ${num(tight.positionsLostPrimary)} ` +
          `(${pct(tight.answerLossRate)}) against ${num(tightHeavy.positionsLostPrimary)} (${pct(tightHeavy.answerLossRate)}) on ` +
          `the same ${num(tight.assignmentsDropped)} dropped assignments. The gate mass was therefore a proxy for the count of ` +
          `*heavy* assignments and not for the cost; this column is the cost.`,
      )
    }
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

  const jsonPath = path.join(resultsDir, `${runId}.json`)
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`)

  // The Markdown renderer is the *full* report; a partial study (--sizes,
  // --ablations) has no sections for it to render, so it prints its own table
  // rather than tripping over the ones it does not have.
  const fullReport = Boolean(report.induction && report.retrieval && report.depth)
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
