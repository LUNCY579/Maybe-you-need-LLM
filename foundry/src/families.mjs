/**
 * The family ledger.
 *
 * Twenty-six open-weight families were named as the surgery's donor pool. This
 * file is the catalogue of what each one actually offers an architecture
 * designer — a mechanism, stated as reads → writes → cost — and what this
 * foundry took from it, adapted, is watching, or refused.
 *
 * Two rules keep it honest.
 *
 * 1. **A mechanism is a claim about wiring, not a brand.** "Gemma's softcap" is
 *    not a mechanism; "a monotone squash of the score, one tanh per score, which
 *    bounds the logit range and therefore the vote margin" is. Every row below is
 *    written that way, which is why some famous families contribute nothing: a
 *    data recipe, a tokeniser or a training curriculum is not an organ.
 * 2. **No weight, config file or tokeniser is copied, and none is verified
 *    here.** The sizes are the developers' consumer-accessible sizes as given in
 *    the design brief; the mechanisms are at the level of published architecture
 *    descriptions. Where a number would need a checkpoint to state, it is not
 *    stated. `docs/REVIEW.md` §3 says the same thing about the whole foundry.
 *
 * `docs/FAMILIES.md` is generated from this file by
 * `node src/families.mjs --write`, and a test fails if the two drift — the same
 * discipline the collection's own index uses.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

import {
  SURGERY_HOSTS,
  PORTABILITY_HOSTS,
  PORTABILITY_MEASURED,
  PORTABILITY_PIN,
  registerLanes,
  canHostRegister,
  hostAt,
  PRIMARY_WIDTH,
  SURGERY_WIDTHS,
} from './surgery.mjs'
import { V } from './model.mjs'

/** The four grades, in the order the ledger reads them. */
export const VERDICTS = ['adopt', 'adapt', 'watch', 'reject']

export const FAMILIES = [
  {
    id: 'qwen',
    family: 'Qwen',
    developer: 'Alibaba',
    sizes: '0.5B, 0.6B, 0.8B, 1.7B, 2B, 4B, 8B, 9B, 14B, 27B, 32B',
    mechanisms: [
      {
        name: 'Grouped-query attention, six query heads per KV head at the small sizes',
        reads: 'the residual row',
        writes: 'one answer register per query head',
        cost: 'qDim = 6 × kvDim projections; the KV cache divides by the group',
      },
      {
        name: 'QK-norm (Qwen3): each query and key head L2-normalised before the dot product',
        reads: 'per-head q and k',
        writes: 'a cosine in [−1, 1]',
        cost: '2 · headDim per head per token, plus two gain vectors',
      },
    ],
    taken: 'the GQA ratio and QK-norm; Qwen3-Next\'s gated delta rule is the linear organ\'s family',
    refused: 'its 151k vocabulary and tied head — a tokeniser is not an organ',
    verdict: 'adopt',
    host: 'qwen',
  },
  {
    id: 'llama',
    family: 'Llama',
    developer: 'Meta',
    sizes: '1B, 3B, 7B, 8B, 13B, 70B',
    mechanisms: [
      {
        name: 'Pre-norm residual with RMSNorm',
        reads: 'the residual row',
        writes: 'the organ\'s input at unit RMS',
        cost: 'one pass over d per block',
      },
      {
        name: 'SwiGLU feed-forward',
        reads: 'two projections of the row',
        writes: 'their elementwise product, down-projected',
        cost: '3 · d · dFf',
      },
      {
        name: 'Full-head RoPE',
        reads: 'the position',
        writes: 'a rotation of every lane of q and k',
        cost: 'd/2 sin-cos pairs per token; and it leaves no unrotated lane for a content register',
      },
    ],
    taken: 'pre-norm, SwiGLU, and GQA at the small sizes',
    refused: 'full-head rotation on the content lanes — measured fatal to a constructed register',
    verdict: 'adopt',
    host: 'llama',
  },
  {
    id: 'gemma',
    family: 'Gemma',
    developer: 'Google DeepMind',
    sizes: '270M, 1B, 2B, 4B, 9B, 12B, 27B, 31B',
    mechanisms: [
      {
        name: 'Logit softcap: a tanh squash of the attention score (cap 50 in Gemma 2/3)',
        reads: 'the score',
        writes: 'a bounded score, so no single key can win by saturation',
        cost: 'one tanh per score',
      },
      {
        name: 'A sliding window with a local-to-global ratio, and 256-wide heads',
        reads: 'the last W keys',
        writes: 'a plurality vote over that span',
        cost: 'per-token cost flat in context; recall bounded at W',
      },
    ],
    taken: 'the softcap and the window; its 256-wide head is one of the six surgery hosts',
    refused: 'a full-head rotation at that width, which leaves no lane for a register (`docs/SURGERY.md` §2.6)',
    verdict: 'adapt',
    host: 'gemma',
  },
  {
    id: 'phi',
    family: 'Phi',
    developer: 'Microsoft',
    sizes: '1.3B, 2.7B, 3.8B, 14B',
    mechanisms: [
      {
        name: 'Partial rotary: half of each head is rotated, half is left as a position-free content channel',
        reads: 'the position',
        writes: 'a rotation of the first half of q and k only',
        cost: 'the same sin-cos pairs, over half the lanes',
      },
    ],
    taken: 'the content channel — the only published positional scheme in this list that can host the register',
    refused: 'its synthetic-data recipe, which is a corpus and not an organ',
    verdict: 'adopt',
    host: 'phi',
  },
  {
    id: 'mistral',
    family: 'Mistral',
    developer: 'Mistral AI',
    sizes: '7B, 12B, 24B',
    mechanisms: [
      {
        name: 'A stated sliding window with GQA',
        reads: 'the last W keys',
        writes: 'a vote over a span whose edge is a number, not a hope',
        cost: 'O(W · d) per token, and recall that stops at W',
      },
    ],
    taken: 'the window as a stated bound (the retrieval sweep measures the cliff at its edge)',
    refused: 'nothing — the family is this mechanism at three widths',
    verdict: 'adopt',
    host: 'llama',
  },
  {
    id: 'ministral',
    family: 'Ministral',
    developer: 'Mistral AI',
    sizes: '3B, 8B, 14B',
    mechanisms: [
      {
        name: 'The same window at the small sizes, where the cache budget is the binding constraint',
        reads: 'the last W keys',
        writes: 'a vote over that span',
        cost: 'as above, with W chosen against a 3B cache rather than a 24B one',
      },
    ],
    taken: 'nothing new: the window is already in from Mistral and Gemma',
    refused: 'nothing',
    verdict: 'watch',
  },
  {
    id: 'mixtral',
    family: 'Mixtral',
    developer: 'Mistral AI',
    sizes: '8×7B MoE',
    mechanisms: [
      {
        name: 'Top-2 sparse mixture over eight experts',
        reads: 'the token',
        writes: 'two weighted expert outputs',
        cost: '8 × the parameters, 2 × the FLOPs per token',
      },
    ],
    taken: 'top-2 dispatch, and the capacity accounting that says what a bucket drops',
    refused: 'its 8×7B shape — the ladder derives widths instead of copying them',
    verdict: 'adopt',
  },
  {
    id: 'deepseek',
    family: 'DeepSeek',
    developer: 'DeepSeek AI',
    sizes: '1.5B–32B distillations, 7B, 16B MoE',
    mechanisms: [
      {
        name: 'MLA: the cached key and value stored as a rank-r code, up-projected at read time',
        reads: 'a rank-r latent row',
        writes: 'the full head at read time',
        cost: 'cache ÷ (2 · headDim / r); r · headDim more FLOPs per key',
      },
      {
        name: 'Fine-grained experts with one shared expert always on',
        reads: 'the token',
        writes: 'capacity per FLOP, and no token unserved',
        cost: 'E · 3 · d · dFf stored, top-k active',
      },
      {
        name: 'A sigmoid router with a load-correcting bias',
        reads: 'the token',
        writes: 'per-expert probabilities',
        cost: 'E · d, and a bias that moves traffic without changing the gate',
      },
    ],
    taken: 'all three: the latent cache, the shared expert, the sigmoid router with a bias',
    refused: 'multi-token prediction — it is a training objective and this foundry may not train',
    verdict: 'adopt',
  },
  {
    id: 'gptoss',
    family: 'gpt-oss',
    developer: 'OpenAI',
    sizes: '20B',
    mechanisms: [
      {
        name: 'An attention sink: one extra logit in the denominator that contributes nothing to the numerator',
        reads: 'the head\'s own confidence',
        writes: 'a distribution that can be all zeros',
        cost: 'one scalar in the running maximum and the running sum',
      },
    ],
    taken: 'the sink, as a term in the softmax\'s denominator and in the tiled kernel\'s seed',
    refused: 'its MXFP4 quantisation — this foundry has no weights to quantise, though `cacheBytes` takes the precision as an argument',
    verdict: 'adapt',
    host: 'gptoss',
  },
  {
    id: 'granite',
    family: 'Granite',
    developer: 'IBM',
    sizes: '350M, 1B, 2B, 3B, 8B, 30B',
    mechanisms: [
      {
        name: 'A shared-expert mixture, and (4.x) a Mamba-2 hybrid stack',
        reads: 'the token',
        writes: 'a routed path plus a dense one',
        cost: 'the shared expert\'s FLOPs are always paid',
      },
    ],
    taken: 'the shared expert, which arrived with DeepSeek-MoE and is the same mechanism',
    refused: 'the Mamba-2 stack: the linear organ already supplies O(1) state, and a second recurrence would be two organs answering one question',
    verdict: 'watch',
  },
  {
    id: 'nemotron',
    family: 'Nemotron',
    developer: 'NVIDIA',
    sizes: '1B, 4B, 8B, 9B, 30B',
    mechanisms: [
      {
        name: 'Hybrid Mamba/Transformer blocks, plus pruning and distillation to reach a size',
        reads: 'the token',
        writes: 'a stack whose smallest sizes are produced by removing parts of a larger one',
        cost: 'the pruning and distillation are training runs',
      },
    ],
    taken: 'nothing',
    refused: 'pruning and distillation: both need a training run, which is the constraint this foundry is built around',
    verdict: 'reject',
  },
  {
    id: 'smollm',
    family: 'SmolLM',
    developer: 'Hugging Face',
    sizes: '135M, 360M, 1.7B, 3B',
    mechanisms: [
      {
        name: 'A dense three-stage-class stack at 135M, with a heavily curated corpus',
        reads: 'the token',
        writes: 'a small model that is still a language model',
        cost: 'the corpus is the substance; the architecture is conventional',
      },
    ],
    taken: 'the existence proof that a shift/pair/mixture stack is not too small to be a model at 135M',
    refused: 'its corpus: a dataset is not an organ, and no corpus is used here',
    verdict: 'watch',
  },
  {
    id: 'lfm',
    family: 'LFM',
    developer: 'Liquid AI',
    sizes: '350M, 700M, 1.2B, 1.7B, 2.6B, 8B, 24B',
    mechanisms: [
      {
        name: 'A double-gated short convolution before the attention blocks',
        reads: 'the last two tokens',
        writes: 'a local mix, and a one-step shift of the token identity',
        cost: '3 · d parameters, three taps of context',
      },
    ],
    taken: 'the conv organ, which is the shift the induction circuit needs',
    refused: 'nothing',
    verdict: 'adopt',
  },
  {
    id: 'minicpm',
    family: 'MiniCPM',
    developer: 'OpenBMB',
    sizes: '1B, 2B, 4B, 8B',
    mechanisms: [
      {
        name: 'Scale-then-stabilise: a small model given many more tokens per parameter than the usual budget',
        reads: 'the token',
        writes: 'a small model trained past the compute-optimal point',
        cost: 'a training run, and the arithmetic of tokens per parameter',
      },
    ],
    taken: 'the arithmetic: it is what prices the ladder\'s training row',
    refused: 'the run itself',
    verdict: 'watch',
  },
  {
    id: 'glm',
    family: 'GLM / ChatGLM',
    developer: 'Z.ai / Zhipu AI',
    sizes: '1.5B, 6B, 9B, 32B',
    mechanisms: [
      {
        name: 'A partial rotary scheme (and a two-dimensional variant) with MoE at the top size',
        reads: 'the position',
        writes: 'a rotation over part of the head',
        cost: 'as RoPE, over the rotated lanes only',
      },
    ],
    taken: 'nothing yet: Phi\'s half-head is the same mechanism with a published fraction, and one host is enough to measure it',
    refused: 'nothing',
    verdict: 'watch',
  },
  {
    id: 'olmo',
    family: 'OLMo',
    developer: 'Allen Institute for AI',
    sizes: '1B, 7B, 13B, 32B',
    mechanisms: [
      {
        name: 'Fully open: data, code, checkpoints and the intermediate ones, with a dense and a MoE line',
        reads: '—',
        writes: 'a result anyone can re-run',
        cost: 'the cost of publishing what you ran',
      },
    ],
    taken: 'the method, not an organ: the foundry publishes its seeds, its shapes and its refusals for the same reason',
    refused: 'nothing',
    verdict: 'adopt',
  },
  {
    id: 'falcon',
    family: 'Falcon',
    developer: 'TII',
    sizes: '1B, 3B, 7B, 10B, 11B, 40B',
    mechanisms: [
      {
        name: 'Multiquery attention, then GQA in the later releases',
        reads: 'the residual row',
        writes: 'an answer per query head sharing one KV head',
        cost: 'the cache divides by the number of query heads',
      },
    ],
    taken: 'nothing new: GQA arrived from Llama, Mistral and Qwen in the same form',
    refused: 'nothing',
    verdict: 'watch',
  },
  {
    id: 'yi',
    family: 'Yi',
    developer: '01.AI',
    sizes: '6B, 9B, 34B',
    mechanisms: [
      {
        name: 'Long-context continued pretraining after the base run',
        reads: 'the token',
        writes: 'a longer usable window',
        cost: 'a second training stage',
      },
    ],
    taken: 'nothing: the window in this design is a stated number, not a trained capacity',
    refused: 'the continued-pretraining stage',
    verdict: 'reject',
  },
  {
    id: 'internlm',
    family: 'InternLM',
    developer: 'Shanghai AI Lab',
    sizes: '1.8B, 7B, 8B, 20B',
    mechanisms: [
      {
        name: 'Partial rotary and a long-context stage',
        reads: 'the position',
        writes: 'a content channel and a trained window',
        cost: 'as RoPE on the rotated lanes, plus the stage',
      },
    ],
    taken: 'its partial-rotary scheme, as the other half of the bracket: one lane short of holding the register outside the rotation',
    refused: 'the long-context stage',
    verdict: 'watch',
    host: 'internlm',
  },
  {
    id: 'command',
    family: 'Command / Aya',
    developer: 'Cohere',
    sizes: '7B, 8B, 32B, 35B',
    mechanisms: [
      {
        name: 'Multilingual coverage as the headline property',
        reads: '—',
        writes: 'a model that speaks 23 languages',
        cost: 'a data mixture',
      },
    ],
    taken: 'nothing: a language list is a property of the corpus',
    refused: 'the corpus',
    verdict: 'reject',
  },
  {
    id: 'stablelm',
    family: 'StableLM',
    developer: 'Stability AI',
    sizes: '1.6B, 2B, 3B, 7B, 12B',
    mechanisms: [
      {
        name: 'GQA with partial rotary at the small sizes',
        reads: 'the residual row and the position',
        writes: 'an answer with a content channel',
        cost: 'as GQA plus half-head rotation',
      },
    ],
    taken: 'its partial-rotary scheme, as one half of the bracket pair the surgery uses to test the 31-lane threshold',
    refused: 'nothing',
    verdict: 'watch',
    host: 'stablelm',
  },
  {
    id: 'openelm',
    family: 'OpenELM',
    developer: 'Apple',
    sizes: '270M, 450M, 1.1B, 3B',
    mechanisms: [
      {
        name: 'Layer-wise width scaling: a different feed-forward width in every layer',
        reads: 'the token',
        writes: 'a depth-dependent capacity budget',
        cost: 'the parameter count stops being a product of depth and width',
      },
    ],
    taken: 'nothing yet — and this is the most interesting thing in the list that the foundry does not have. The motif uses one `dFf` for every mixture; a per-layer width schedule is an accounting change and a measured experiment, and it is queued rather than claimed',
    refused: 'nothing',
    verdict: 'watch',
  },
  {
    id: 'eurollm',
    family: 'EuroLLM',
    developer: 'European research consortium',
    sizes: '1.7B, 9B, 22B',
    mechanisms: [
      {
        name: 'Multilingual coverage with GQA',
        reads: 'the residual row',
        writes: 'an answer, in more languages',
        cost: 'a data mixture',
      },
    ],
    taken: 'nothing: as Command/Aya',
    refused: 'the corpus',
    verdict: 'reject',
  },
  {
    id: 'apertus',
    family: 'Apertus',
    developer: 'Swiss AI Initiative',
    sizes: '8B, 70B',
    mechanisms: [
      {
        name: 'A learnable activation in place of SwiGLU, with open weights and data',
        reads: 'the gate and up projections',
        writes: 'a different bilinear form',
        cost: 'the activation\'s own parameters, and a training run to fit them',
      },
    ],
    taken: 'nothing: the block implements SwiGLU, and a learnable activation needs the run this foundry may not have',
    refused: 'the activation, for the same reason as any trained parameter',
    verdict: 'watch',
  },
  {
    id: 'rnj',
    family: 'RNJ',
    developer: 'Essential AI',
    sizes: '8B',
    mechanisms: [
      {
        name: 'A data- and objective-centric 8B model with no novel organ',
        reads: '—',
        writes: 'a claim about training method, not about wiring',
        cost: 'a training run',
      },
    ],
    taken: 'nothing, and that is the ledger working: a family with no mechanism to state has nothing to transplant',
    refused: 'the run',
    verdict: 'reject',
  },
  {
    id: 'tinyllama',
    family: 'TinyLlama',
    developer: 'TinyLlama project',
    sizes: '1.1B',
    mechanisms: [
      {
        name: 'A 1.1B Llama-shaped model given roughly three trillion tokens',
        reads: '—',
        writes: 'a tokens-per-parameter budget three orders of magnitude past Chinchilla\'s 20',
        cost: 'a training run, priced by the arithmetic',
      },
    ],
    taken: 'the budget arithmetic: it is the number in the ladder\'s training row, and the reason the gap is stated as a factor rather than a hedge',
    refused: 'the run',
    verdict: 'adopt',
  },
]

export function verdictCounts() {
  const counts = Object.fromEntries(VERDICTS.map((v) => [v, 0]))
  for (const family of FAMILIES) counts[family.verdict]++
  return counts
}

/** The family a host came from, for the cross-check in the test file. */
export function hostsByFamily() {
  const out = new Map()
  for (const host of SURGERY_HOSTS) out.set(host.id, host)
  return out
}

const oneLine = (mechanism) =>
  `${mechanism.name} — reads ${mechanism.reads}; writes ${mechanism.writes}; costs ${mechanism.cost}.`

const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`)
const thousands = (n) => n.toLocaleString('en-US')
const millions = (n) => `${(n / 1e6).toFixed(2)} × 10⁶`

export function renderFamilies() {
  const counts = verdictCounts()
  const hosts = hostsByFamily()
  const parts = []
  parts.push('# The families')
  parts.push('')
  parts.push(
    `Twenty-six open-weight families, and what each one gives an architecture designer: a mechanism, stated as reads → writes → cost. ` +
      `${FAMILIES.length} families are graded: **${counts.adopt} adopt**, **${counts.adapt} adapt**, **${counts.watch} watch**, **${counts.reject} reject**. ` +
      'Nothing here is copied from a checkpoint, and no config file or tokeniser is used: the sizes are the developers\' consumer-accessible sizes as given in the design brief, ' +
      'and the mechanisms are at the level of published architecture descriptions. Where a claim would need a weight to state, it is not made.',
  )
  parts.push('')
  parts.push(
    `This page is generated from \`src/families.mjs\` by \`node src/families.mjs --write\`, and \`test/families.test.mjs\` fails if it drifts. ` +
      'The surgery those mechanisms were tested in is `docs/SURGERY.md`; the numbers are in `results/`.',
  )
  parts.push('')
  parts.push('## The ledger')
  parts.push('')
  parts.push('| Family | Developer | Consumer sizes | What it gives a designer | Verdict |')
  parts.push('| --- | --- | --- | --- | --- |')
  for (const family of FAMILIES) {
    parts.push(`| **${family.family}** | ${family.developer} | ${family.sizes} | ${family.taken} | ${family.verdict} |`)
  }
  parts.push('')
  parts.push('## The adopted mechanisms, priced')
  parts.push('')
  parts.push('A verdict of `adopt` or `adapt` is a claim that the mechanism is in the stack. Each one is stated in the form the surgery requires — what it reads, what it writes, what it costs — because an organ that cannot be stated that way cannot be transplanted or billed.')
  parts.push('')
  for (const family of FAMILIES.filter((f) => f.verdict === 'adopt' || f.verdict === 'adapt')) {
    parts.push(`**${family.family}** · ${family.developer} · *${family.verdict}*`)
    parts.push('')
    for (const mechanism of family.mechanisms) parts.push(`- ${oneLine(mechanism)}`)
    parts.push('')
  }
  parts.push('## The ten hosts the surgery tests, at four residual widths')
  parts.push('')
  parts.push(
    `Every host is built at ${SURGERY_WIDTHS.join(', ')} dimensions, because the residual width is the transplant's ABI: two models of different widths cannot share a register map at all. ` +
      `The head count is derived from the width (\`heads = round(width / headDim)\`), so the geometry below is quoted at ${PRIMARY_WIDTH}. ` +
      `The register is ${V} lanes, so a head can hold it outside a rotation of R lanes only when \`headDim − R ≥ ${V}\`; the sweep measures that at every width, and \`docs/DISCOVERIES.md\` D22 revises it to two branches.`,
  )
  parts.push('')
  parts.push(
    `The first ${SURGERY_HOSTS.length} are the **published matrix**: every figure in these docs, the three pinned class spends and every count quoted from them are stated on \`SURGERY_HOSTS\`. ` +
      `The last ${PORTABILITY_HOSTS.length - SURGERY_HOSTS.length} are Phase D's geometries, measured in a sweep of their own over the same machinery and the same canonical task, because folding them into the published matrix would move every one of those numbers.`,
  )
  parts.push('')
  parts.push('| Host | Set | Head width | q/kv heads at 384 | Rotation | Lanes outside the rotation | Can host the register |')
  parts.push('| --- | --- | --- | --- | --- | --- | --- |')
  for (const host of PORTABILITY_HOSTS) {
    const resolved = hostAt(host, PRIMARY_WIDTH)
    const lanes = registerLanes(host)
    const set = SURGERY_HOSTS.includes(host) ? 'published' : 'Phase D'
    parts.push(
      `| **${host.family}** | ${set} | ${host.headDim} | ${resolved.heads}/${resolved.kvHeads} | ${host.rotaryDim === 0 ? 'none' : `${host.rotaryDim} of ${host.headDim}`} | ${lanes} | ${canHostRegister(host) ? 'yes' : 'no'} |`,
    )
  }
  parts.push('')
  const measured = PORTABILITY_MEASURED
  const adaptation = measured.adaptation
  parts.push('### What Phase D measured in the two new geometries')
  parts.push('')
  parts.push(
    `The eight published hosts are a geometry sample, not a geometry space: every one caches a full-width key and value per KV head and attends over the whole canvas. ` +
      `MLA leaves ${registerLanes(PORTABILITY_HOSTS.find((host) => host.id === 'mla'))} of a 192-lane head unrotated and caches one shared latent KV head; ` +
      `Gemma 2's 4,096-token window is four times wider than this canvas. Neither is in the published matrix, so the sweep is its own pass: ` +
      `**${PORTABILITY_PIN.cells} cells, ${PORTABILITY_PIN.hosts} hosts × ${PORTABILITY_PIN.widths} widths, digest \`${PORTABILITY_PIN.digest}\`** on the canonical task \`${PORTABILITY_PIN.task}\`, ` +
      `pinned in code and recomputed by \`test/portability.test.mjs\` rather than read back from a file.`,
  )
  parts.push('')
  parts.push(`At ${measured.width}, the width every column above is quoted at:`)
  parts.push('')
  parts.push('| Host | copy | @0 | @R | @best | ceiling | params | FLOPs / token | cache @512 |')
  parts.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const host of PORTABILITY_HOSTS.slice(SURGERY_HOSTS.length)) {
    const cell = measured.cells[host.id]
    parts.push(
      `| **${host.family}** | ${pct(cell.accuracy.copy)} | ${pct(cell.accuracy.replantAtZero)} | ${pct(cell.accuracy.replantAtRotation)} | ${pct(cell.accuracy.replantAtBest)} | ${pct(cell.accuracy.ceiling)} | ${thousands(cell.params)} | ${millions(cell.flopsPerToken)} | ${thousands(cell.cacheAt512)} |`,
    )
  }
  parts.push('')
  parts.push(
    `- **Lane adaptation is a rate, not a footnote:** ${adaptation.exactAtRotation} of the ${adaptation.cells} host-width cells are exact at \`R\`, ` +
      `${adaptation.closed} are closed there and carry the circuit at the last legal lane, and **${adaptation.exactAtBest} of ${adaptation.cells}** are exact at some lane, with **${adaptation.ceilingsBelowOne}** ceilings below 100%.`,
  )
  parts.push(
    '- **MLA is the widest lane window here**, 128 lanes outside a 64-lane rotation — four times the register — and its KV count is one at every width, whatever the query count: a single shared latent head, not one per group. ' +
      `Lane 64 is ${pct(measured.cells.mla.accuracy.replantAtRotation)} at all four widths; its copy stays at ${pct(measured.cells.mla.accuracy.copy)}, because a copy keeps the donor's output column and the answer register is written *by* a column.`,
  )
  parts.push(
    `- **Gemma 2 is closed for the same reason Gemma 3 is, at a different lane.** A fully rotated 256-lane head has nothing left outside the rotation, so \`@R\` is \`n/a\` and the last legal window, lane ${measured.cells.gemma2.bestLaneOffset}, carries the circuit: ${pct(measured.cells.gemma2.accuracy.replantAtZero)} at lane 0 against ${pct(measured.cells.gemma2.accuracy.replantAtBest)} there. ` +
      `Its copy reads ${pct(measured.cells.gemma2.accuracy.copy)} at 384, 200 and 512 and ${pct(measured.cells.gemma2.accuracy.replantAtZero)} at 128, which is the copy's fault and nothing else's.`,
  )
  parts.push(
    `- **A window wider than the canvas is full attention, and it is billed as such.** The same head with Gemma 3's 128-token window answers every accuracy column identically — a 32-token task never reaches 4,096 — and the only column that moves is the cache: ${thousands(measured.cells.gemma2.cacheAt512)} B against 265,216 B for the whole model, an organ ratio of exactly 4 and a whole-model ratio of **3.9653×**, because the shift block's 3,072 B is in both. ` +
      `The cache span the published matrix quotes is untouched: the ten-host sweep is a different pass, not a new column of that table.`,
  )
  parts.push('')
  parts.push('## What no family supplies')
  parts.push('')
  parts.push('- **A weight.** Not one tensor is copied. The donor is a constructed circuit, and the hosts are ratios scaled to one width.')
  parts.push('- **A tokeniser.** The vocabulary here is 31 symbols, chosen so a one-hot identity fits in a head. A real model needs 32k–256k tokens, and the ladder accounts for the embedding rather than pretending it is free.')
  parts.push('- **A corpus.** Every task is generated from a rule the model never sees, so the accuracy is a property of the wiring and not of the data.')
  parts.push('- **Knowledge.** Nothing here has read anything. The gap between this and a language model is a training run, and `docs/DISCOVERIES.md` closes with its arithmetic.')
  parts.push('')
  parts.push('---')
  parts.push('')
  parts.push(
    `Counts on this page are computed from \`src/families.mjs\`: ${FAMILIES.length} families, ` +
      `${FAMILIES.reduce((n, f) => n + f.mechanisms.length, 0)} mechanisms, ${SURGERY_HOSTS.length} published hosts and ` +
      `${PORTABILITY_HOSTS.length - SURGERY_HOSTS.length} Phase D geometries.`,
  )
  return `${parts.join('\n')}\n`
}

const invokedDirectly = process.argv[1] ? pathToFileURL(process.argv[1]).href === import.meta.url : false

if (invokedDirectly) {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const target = path.resolve(here, '../docs/FAMILIES.md')
  const mode = process.argv.includes('--check') ? 'check' : 'write'
  if (mode === 'check') {
    const current = await readFile(target, 'utf8')
    if (current !== renderFamilies()) {
      console.error('docs/FAMILIES.md is stale: run `node src/families.mjs --write`')
      process.exit(1)
    }
    console.log('docs/FAMILIES.md is current')
  } else {
    await writeFile(target, renderFamilies())
    console.log(`wrote ${target}`)
  }
}
