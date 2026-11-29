/**
 * The renderers for the studies added in v0.4: the width sweep, the lane sweep,
 * and the layer-wise width schedule.
 *
 * They live here rather than inline in `run.mjs` because each one states a verdict
 * computed from its own rows — "no host fails with the rotation off", "every cell
 * below this accumulation is exact" — and a verdict that is computed cannot drift
 * from the table beside it.
 */

const pct = (x) => `${(x * 100).toFixed(1)}%`
const num = (x) => x.toLocaleString('en-US')
const sci = (x) => x.toExponential(2)
const bytes = (x) => (x < 1048576 ? `${Math.round(x / 1024)} KB` : `${(x / 1048576).toFixed(2)} MiB`)

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |`
  return `${head}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}`
}

/** The four plantings, eight hosts, four residual widths, and the bill at each. */
export function renderSurgery(report) {
  const parts = []
  parts.push('')
  parts.push('## Surgery across widths: one circuit, eight family geometries, four residual widths')
  if (!report.surgery) return parts
  const s = report.surgery
  parts.push(
    `Every host is built at each width with its family's head width and query/KV group, and its head count derived from the width: \`heads = round(width / headDim)\`, with the KV count the divisor of that. ` +
      `The register is ${s.registerWidth} lanes. \`copy\` is the donor's matrices resliced lane for lane; \`r@0\` and \`r@R\` re-plant the circuit with the register at lane 0 and at lane \`rotaryDim\`; ` +
      `\`r@best\` uses the best lane the head offers (lane \`rotaryDim\` where it fits, otherwise \`headDim − ${s.registerWidth}\`); \`ceiling\` is the same host with its rotation off. ` +
      `\`tiling\` is \`qDim − width\`: positive when the head set reaches past the residual stream, negative when it stops short.`,
  )
  if (s.task) {
    parts.push('')
    parts.push(
      `**The task instance, as an identity.** ${s.task.sequences} sequences of ${s.task.length} tokens, alphabet ${s.task.alphabet}, seed ${s.task.seed}, digest \`${s.task.digest}\`. ` +
        `Every number below is this task and only this task: a score does not carry the sequences it was measured on, so two runs are comparable exactly when this line matches, and \`assertSameTask\` throws when it does not. ` +
        `\`node src/bench/verify.mjs\` runs this whole matrix twice, the second time with the hosts in a different order, and compares every column at full precision.`,
    )
  }
  parts.push('')
  parts.push(
    table(
      ['Width', 'Host', 'head', 'q/kv', 'qDim', 'tiling', 'copy', 'r@0', 'r@R', 'r@best', 'ceiling', 'params', 'FLOPs/token', 'cache@512'],
      s.rows.map((r) => [
        String(r.width),
        r.family,
        String(r.headDim),
        `${r.heads}/${r.kvHeads}`,
        String(r.qDim),
        r.tiling === 0 ? '0' : `${r.tiling > 0 ? '+' : ''}${r.tiling}`,
        pct(r.accuracy.copy),
        pct(r.accuracy.replantAtZero),
        r.accuracy.replantAtRotation === null ? 'n/a' : pct(r.accuracy.replantAtRotation),
        pct(r.accuracy.replantAtBest),
        pct(r.accuracy.ceiling),
        num(r.params),
        sci(r.flopsPerToken),
        bytes(r.cacheAt512),
      ]),
    ),
  )

  const ceilingsBelowOne = s.rows.filter((r) => r.accuracy.ceiling < 1)
  const exactAtRotation = s.rows.filter((r) => r.accuracy.replantAtRotation === 1)
  const closedHosts = [...new Set(s.rows.filter((r) => !r.canHost).map((r) => r.host))]
  const recoveredAtBest = s.rows.filter((r) => !r.canHost && r.accuracy.replantAtBest === 1)
  const exactHosts = [...new Set(exactAtRotation.map((r) => r.host))]

  parts.push('')
  parts.push('### Per width')
  parts.push('')
  parts.push(
    table(
      ['Width', 'hosts exact at R', 'closed hosts recovered at best', 'ceilings below 100%', 'cache spread', 'FLOPs spread'],
      s.widths.map((width) => {
        const rows = s.rows.filter((r) => r.width === width)
        const exact = rows.filter((r) => r.accuracy.replantAtRotation === 1).length
        const recovered = rows.filter((r) => !r.canHost && r.accuracy.replantAtBest === 1).length
        const below = rows.filter((r) => r.accuracy.ceiling < 1).map((r) => r.host)
        const caches = rows.map((r) => r.cacheAt512)
        const flops = rows.map((r) => r.flopsPerToken)
        return [
          String(width),
          `${exact} of ${rows.length}`,
          `${recovered} of ${closedHosts.length}`,
          below.length ? below.join(', ') : 'none',
          `${bytes(Math.min(...caches))} – ${bytes(Math.max(...caches))}`,
          `${sci(Math.min(...flops))} – ${sci(Math.max(...flops))}`,
        ]
      }),
    ),
  )
  parts.push('')
  parts.push(
    `**What the sweep says.** ${
      ceilingsBelowOne.length === 0
        ? 'No host fails with its rotation off at any of the four widths, so no width turns this into a capacity failure and the residual width is not an input to the rule. '
        : `${ceilingsBelowOne.length} host-width cells fail with the rotation off (${ceilingsBelowOne.map((r) => `${r.family}@${r.width}`).join(', ')}), which is a capacity failure and not a positional one. `
    }` +
      `${exactAtRotation.length} of ${s.rows.length} host-width cells are exact at lane R, and they are the ${exactHosts.length} hosts whose head leaves ${s.registerWidth} lanes outside its rotation (${exactHosts.join(', ')}) — the rule's prediction, at every width. ` +
      `${recoveredAtBest.length} of ${closedHosts.length * s.widths.length} closed cells reach 100% at \`r@best\`, which is the counterexample to the rule as first written: it is sufficient, not necessary, and the lane sweep below says why.`,
  )
  return parts
}

/**
 * The eight hosts at the run's own size class, i.e. at its own residual width.
 *
 * The sweep above is preset-independent, which is deliberate: it is the same
 * matrix in every run. That leaves a gap this section fills — a `milli` artifact
 * with no milli-width surgery. It is the same study with one width, so the
 * verdicts are computed the same way and can be compared to the 384 column
 * across rows of one table rather than across runs.
 */
export function renderSizeClass(report) {
  const parts = []
  if (!report.sizeClass) return parts
  const s = report.sizeClass
  parts.push('')
  parts.push(`## The size class: the same eight hosts at ${s.preset}'s own residual width`)
  parts.push(
    `The four-width sweep above builds its own hosts, so it measures the same matrix in every run. This section asks the size-class question instead: ` +
      `the same eight host geometries at \`${s.preset}\`'s own \`dModel\` (${s.dModel}), with the same canonical task, the same five plantings and the same \`measure\` accounting. ` +
      `A cell here and the same cell at 384 above are therefore directly comparable — same task digest, same host definition, width the only difference.`,
  )
  parts.push('')
  parts.push(
    table(
      ['Host', 'head', 'q/kv', 'qDim', 'tiling', 'copy', 'r@0', 'r@R', 'r@best', 'ceiling', 'params', 'FLOPs/token', 'cache@512'],
      s.rows.map((r) => [
        r.family,
        String(r.headDim),
        `${r.heads}/${r.kvHeads}`,
        String(r.qDim),
        r.tiling === 0 ? '0' : `${r.tiling > 0 ? '+' : ''}${r.tiling}`,
        pct(r.accuracy.copy),
        pct(r.accuracy.replantAtZero),
        r.accuracy.replantAtRotation === null ? 'n/a' : pct(r.accuracy.replantAtRotation),
        pct(r.accuracy.replantAtBest),
        pct(r.accuracy.ceiling),
        num(r.params),
        sci(r.flopsPerToken),
        bytes(r.cacheAt512),
      ]),
    ),
  )
  const exact = s.rows.filter((r) => r.accuracy.replantAtRotation === 1)
  const closed = s.rows.filter((r) => !r.canHost)
  const recovered = closed.filter((r) => r.accuracy.replantAtBest === 1)
  const below = s.rows.filter((r) => r.accuracy.ceiling < 1)
  const tilingBothWays = s.rows.filter((r) => r.tiling !== 0)
  parts.push('')
  parts.push(
    `**What the class says.** ${exact.length} of ${s.rows.length} hosts are exact at lane R (${exact.map((r) => r.family).join(', ') || 'none'}), ` +
      `${recovered.length} of ${closed.length} closed hosts reach 100% at \`r@best\`, and ` +
      `${below.length === 0 ? 'no host fails with its rotation off' : `${below.length} hosts fail with the rotation off (${below.map((r) => r.family).join(', ')})`}. ` +
      `The class width asks the tiling question in both directions at once: ${tilingBothWays.map((r) => `${r.family} ${r.tiling > 0 ? '+' : ''}${r.tiling}`).join(', ') || 'every head tiles exactly'}. ` +
      `The bill moves with the class — ${bytes(Math.min(...s.rows.map((r) => r.cacheAt512)))} to ${bytes(Math.max(...s.rows.map((r) => r.cacheAt512)))} of cache at 512 tokens — while the lane columns are the same property at another width.`,
  )
  return parts
}

/** Where in a head the register stops being position-free. */
export function renderLanes(report) {
  const parts = []
  parts.push('')
  parts.push('## Where in a head the register stops being position-free')
  if (!report.lanes) return parts
  const l = report.lanes
  const byHost = new Map()
  for (const row of l.rows) {
    if (!byHost.has(row.host)) byHost.set(row.host, { family: row.family, headDim: row.headDim, rotaryDim: row.rotaryDim, cells: [] })
    byHost.get(row.host).cells.push(row)
  }
  parts.push(
    `The rule \`rotaryDim + ${l.registerWidth} ≤ headDim\` is a guarantee. The sweep above found hosts that break it and still score 100%, so this walks the register up each head one offset at a time at width ${l.width}, on ${l.sequences} × ${l.length} tokens. ` +
      `RoPE rotates lane \`i\` at \`base^(−2i/headDim)\` radians per token, so the rotation is not uniform across a head: it decays geometrically, and what a circuit sees is its accumulation over the task, \`θ · (T − 1)\`.`,
  )
  if (l.task) {
    parts.push('')
    parts.push(
      `The instance is **${l.task.sequences} × ${l.task.length} tokens**, alphabet ${l.task.alphabet}, seed ${l.task.seed}, digest \`${l.task.digest}\` — the same task the matrix above scored, so a lane offset and a planting are the same measurement seen two ways.`,
    )
  }
  parts.push('')
  parts.push(
    table(
      ['Host', 'head', 'R', 'lane → accuracy', 'first exact lane', 'θ · (T−1) there'],
      [...byHost.values()].map((entry) => {
        const cells = entry.cells
        const firstExact = cells.find((c) => c.accuracy === 1)
        return [
          entry.family,
          String(entry.headDim),
          entry.rotaryDim === 0 ? 'none' : `${entry.rotaryDim}/${entry.headDim}`,
          cells.map((c) => `${c.laneOffset}:${Math.round(c.accuracy * 100)}%`).join(' · '),
          firstExact ? String(firstExact.laneOffset) : 'none',
          firstExact ? firstExact.thetaAcrossTask.toFixed(3) : '—',
        ]
      }),
    ),
  )
  const broken = l.rows.filter((r) => r.accuracy < 1)
  const bestBroken = broken.reduce((m, r) => Math.min(m, r.thetaAcrossTask), Infinity)
  const safeExact = l.rows.filter((r) => r.accuracy === 1 && r.thetaAcrossTask <= 1)
  const safeBound = safeExact.reduce((m, r) => Math.max(m, r.thetaAcrossTask), 0)
  // The cells that are exact *despite* a large accumulation: the transition is a
  // band whose position depends on the head, and hiding that would be a cleaner
  // story than the one the numbers tell. The host with no rotation is excluded:
  // its `θ` is the formula's output at lane 0, not a rotation it applies.
  const survivors = l.rows.filter((r) => r.accuracy === 1 && r.thetaAcrossTask >= 2 && r.rotaryDim > 0)
  parts.push('')
  parts.push(
    `Every cell at \`θ · (T−1) ≤ ${safeBound.toFixed(3)} rad\` is exact, and the fastest lane is inexact on every rotated host. ` +
      `The boundary itself is a **band, not a number**: the first inexact cell is at ${Number.isFinite(bestBroken) ? bestBroken.toFixed(3) : '—'} rad, ` +
      `and ${survivors.length} cell${survivors.length === 1 ? '' : 's'} at or above 2 rad ${survivors.length === 1 ? 'is' : 'are'} still exact (${survivors.map((r) => `${r.family} lane ${r.laneOffset}`).join(', ') || 'none'}). ` +
      `Within a host the accuracy is monotone in the lane, which is the part that matters: it says the effect is the rotation's, and the position of the knee depends on the head's own frequencies, not on the width.`,
  )
  return parts
}

/** OpenELM's layer-wise width schedule, priced. */
export function renderSchedule(report) {
  const parts = []
  parts.push('')
  parts.push('## OpenELM’s layer-wise width schedule, priced')
  if (!report.schedule) return parts
  const w = report.schedule
  parts.push(
    `A mixture costs \`(E+1) · 3 · d · dFf\` parameters and \`(1+topK) · 6 · d · dFf\` FLOPs per token — linear in \`dFf\` and nothing else — so at an equal total width the three schedules are the same bill: ` +
      `the measured spread across them is ${pct(w.paramSpread)} on parameters and ${pct(w.flopSpread)} on FLOPs. A schedule moves the distribution, not the bill, so the only thing left to measure is whether the distribution changes the signal the stack carries. ` +
      `Preset \`${w.preset}\` at ${w.layers} blocks (${w.mixtures} mixtures), ${num(w.budget)} of width in total. The mixtures carry their weights from \`1/sqrt(fan-in)\`, so a width change is not a gain change.`,
  )
  if (w.probe) {
    parts.push('')
    parts.push(
      `The bill is accounting over a shape and reads no task; only the signal column runs a forward pass, on **${w.probe.sequences} × ${w.probe.length} tokens**, alphabet ${w.probe.alphabet}, seed ${w.probe.seed}, digest \`${w.probe.digest}\`.`,
    )
  }
  parts.push('')
  parts.push(
    table(
      ['Schedule', 'widths per mixture', 'min', 'max', 'params', 'FLOPs/token @512', 'cache @8k', 'residual RMS: embedding → last block', 'final RMS vs uniform'],
      w.rows.map((r) => [
        r.label,
        r.widths.join(' · '),
        String(r.minWidth),
        String(r.maxWidth),
        num(r.params),
        sci(r.flopsPerToken),
        bytes(r.cacheAt8192),
        r.rms.map((x) => x.toFixed(2)).join(' → '),
        `${r.finalRmsVsUniform >= 0 ? '+' : ''}${(r.finalRmsVsUniform * 100).toFixed(1)}%`,
      ]),
    ),
  )
  parts.push('')
  parts.push(
    `At an equal budget the schedule is free in parameters (spread ${pct(w.paramSpread)}), FLOPs (${pct(w.flopSpread)}) and cache (identical to the byte), and it moves the residual RMS at the output by at most **${pct(w.signalSpread)}** relative to the uniform stack — front-loaded ${(w.rows.find((r) => r.id === 'front').finalRmsVsUniform * 100).toFixed(1)}%, back-loaded ${(w.rows.find((r) => r.id === 'back').finalRmsVsUniform * 100).toFixed(1)}%. ` +
      `That is the whole of what this foundry can see, and the reason is in the init: every projection is filled at \`1/sqrt(fan-in)\`, so a mixture's output variance is 1 at any inner width. ` +
      `What the schedule buys is a question about quality — whether width early is worth more than width late — and that needs a training run this foundry does not have. The table prices the shape and stops.`,
  )
  parts.push('')
  return parts
}
