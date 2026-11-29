import { registerNote } from '../data/papers'

// Category: Sequence Memory & Attention — full research notes.

registerNote('mamba-linear-time-sequence-modeling-with-selective-state-spaces', {
  tldr:
    'Mamba is the strongest published challenger to the transformer as a sequence backbone: a structured state-space model whose transition matrices become *input-dependent* (selective), so a fixed-size hidden state decides per token what to keep, forget and transform. It gains transformer-quality language modelling while keeping the SSM family\'s signature properties — constant-memory inference, linear-time training via a hardware-aware parallel scan — and its hidden state is exactly the compressed, temporally persistent latent this program wants as a world-model state.',
  context:
    'S4/S3 (2021-22) showed structured SSMs could match transformers on long-range tasks with linear scaling, but their content-independent dynamics failed at selective tasks (copying relevant tokens, induction). Five approaches raced to fix this; Mamba (Gu & Dao, 2023) is the one that held up at billion-parameter language-model scale, followed by the Mamba-2 state-space duality work connecting SSMs to (linear) attention.',
  mechanism: [
    'Classical SSMs compute h(t) = Āh(t-1) + B̄x(t), y = Ch(t) with Ā, B̄, C fixed — a linear time-invariant system. The LTI property is what enables fast convolutional training but what prevents content-based selection: every token is treated identically. Mamba makes Δ (the discretisation step, i.e. how much the state updates), B and C functions of the input: Δ large → overwrite the state (forget the past); Δ small → preserve it. Selectivity is thus expressed through step-size control — the same dial as recurrence gates in LSTMs, but in a mathematically transparent linear system.',
    'The engineering is the other half: selective recurrence is inherently sequential, which would kill training throughput. Mamba uses a parallel scan (associative prefix computation of the recurrence) fused with kernel-level memory management, so training remains linear-time with high hardware utilisation, while inference runs with O(1) per-token state. No KV cache exists at all: the state *is* the memory.',
    'What is lost is exact recall: a fixed state cannot retain arbitrarily many past details verbatim — the memory papers in this atlas (KV eviction, echo attention) sit on the other end of that trade. Empirically, Mamba matched transformer-scale LM quality to ~3B parameters on Chinchilla-style comparisons with much better inference throughput, and hybrid Mamba-attention stacks (alternating blocks) subsequently became the strongest long-context architectures.',
  ],
  claims:
    'Mamba matches transformers of comparable size in pretraining perplexity and downstream zero-shot tasks while scaling to million-token sequences with linear throughput; selective (input-dependent) gating is shown via ablation to be the decisive ingredient over prior LTI SSMs. Reviewed source.',
  limitations: [
    'Fixed-state compression is lossy: exact copying and needle-retrieval tasks remain attention\'s home turf.',
    'In-context learning behaviour differs subtly from attention models; the induction-head machinery has SSM analogues but weaker.',
    'The parallel scan requires careful kernel engineering — the practical gap between the maths and the hardware is the real adoption barrier.',
  ],
  program:
    'The highest world-score sequence model in the sheet: its hidden state *is* a learned latent dynamics model — compressed, persistent, input-conditioned. For a compact world model that must carry state over long horizons without KV growth, Mamba is the natural backbone; the lab races its fixed state against attention\'s growing cache on recall.',
  keyIdea:
    'Make the state-space transition input-dependent so a fixed-size hidden state can actively choose what to remember — transformer-quality sequence modelling with O(1) memory and linear time.',
  lab: 'ssm-memory',
  labFraming: 'Race the selective SSM against softmax attention on a recall task; watch memory-per-token diverge as sequence length grows.',
  diagram: 'ssm-selective',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference', 'kv-cache-eviction-as-implicit-retrieval', 'hyperloop-transformers'],
})

registerNote('attention-is-all-you-need', {
  tldr:
    'The 2017 transformer: recurrence replaced by multi-head self-attention (every position attends to every other in one step), positional encodings supplying the order attention lacks, residual connections and layer norm making deep stacks trainable, and training that parallelises across the whole sequence. It became the substrate of nearly everything in this atlas — and its two structural prices (quadratic attention cost, no persistent cross-sequence state) define the research agenda of a dozen papers here.',
  context:
    'In 2017 sequence modelling was dominated by RNNs (sequential, slow, poor at long-range dependencies) and CNNs (parallel but limited receptive fields). The transformer made content-based global interaction the primitive, with parallelism as a side effect — the property that unlocked scaling as a research program rather than an engineering chore.',
  mechanism: [
    'Self-attention computes, for each position, a weighted average of value vectors, with weights from a softmax over scaled dot-products between that position\'s query and all keys: Attention(Q,K,V) = softmax(QKᵀ/√d)V. Multi-head structure runs h such maps in parallel subspaces so different heads can specialise (syntactic, positional, long-range roles — the mechanistic picture later confirmed). Because the operation is per-position and shared, the whole sequence processes in one matrix multiplication — training cost O(T²) but fully parallel, versus RNN\'s O(T) sequential.',
    'Positional encoding (sinusoidal in the original, learned or rotary later) injects order; the residual stream (x + sublayer(x)) gives gradient flow and the iterative-refinement structure that mechanistic interpretability later formalised; layer norm stabilises scale. The encoder-decoder original included cross-attention between the two; the decoder-only variant (GPT line) is what matters for this atlas.',
    'The honest cost accounting: attention is exact, content-addressable memory with O(T²) compute and O(T) memory per layer — superb at recall, expensive at length, amnesiac across sequences. Everything in the sequence-memory category is a negotiation with one of those three properties.',
  ],
  claims:
    'State-of-the-art BLEU on WMT 2014 EN-DE/EN-FR at a fraction of prior training cost; generalises to parsing and other sequence tasks. Reviewed-adjacent: the most-replicated architecture in the field.',
  limitations: [
    'Quadratic sequence cost — the explicit target of FlashAttention, sparse attention, and the SSM line.',
    'No persistent state between sequences or steps of an agent\'s life; context window is the only memory.',
    'Fixed compute per token regardless of difficulty — the target of the adaptive-compute line.',
  ],
  program:
    'The default encoder for observations (world pillar) and the default policy network (decision pillar). The lab\'s attention heatmap manipulation builds the intuition every other note here assumes; the BERT entry shows the bidirectional variant doing state-encoding duty.',
  keyIdea:
    'Content-based, fully-parallel token interaction with positional encoding — an architecture whose value is what it made possible (scaling) and whose costs define the memory/compute research agenda.',
  lab: 'attention',
  diagram: 'transformer-block',
  category: 'sequence-memory',
  prereqs: [],
  followUps: ['bert-pre-training-of-deep-bidirectional-transformers-for-language-understanding', 'flashattention-fast-and-memory-efficient-exact-attention-with-io-awareness', 'mamba-linear-time-sequence-modeling-with-selective-state-spaces'],
})

registerNote('bert-pre-training-of-deep-bidirectional-transformers-for-language-understanding', {
  tldr:
    'BERT established bidirectional pretraining: mask ~15% of tokens and reconstruct them from both directions (MLM), plus a sentence-pair auxiliary task. Every token\'s representation is conditioned on the full observed context — the right inductive structure for understanding tasks, and exactly the structure of a state/goal encoder that downstream decision heads score actions against.',
  context:
    'In 2018 the choice was autoregressive (GPT) vs autoencoding (BERT) pretraining. BERT\'s masked reconstruction won the understanding-benchmark era (GLUE), was swept by GPT-scale generation later, but its *architectural role* — bidirectional encoder as observation encoder — is the part this program inherits: the sheet\'s prototype begins with a frozen compact encoder that is BERT-shaped.',
  mechanism: [
    'Masked language modelling: replace 15% of tokens (80% mask, 10% random, 10% keep — the corruption schedule matters for train/test mismatch), predict them from bidirectional context. The bidirectionality is the point: representation of token i aggregates information from positions <i and >i, so the encoding of a *state* (a fully observed input) is not causal-restricted. Next-sentence prediction was later shown mostly unnecessary (RoBERTa); the MLM objective is the payload.',
    'The pretrain-finetune paradigm is BERT\'s other legacy: a large self-supervised substrate plus small task heads — the exact shape of "frozen encoder + decision head" in the sheet\'s prototype. Fine-tuning BERT on 1k examples beat training much larger models from scratch — the first mass demonstration of representation transfer economics, and the reason LoRA/adapters exist.',
    'The reversal-curse note in this atlas explains a deeper asymmetry: MLM training, seeing both directions, builds more symmetric relational structure than next-token-only training — which is why the bidirectional encoder is the right substrate for state knowledge.',
  ],
  claims:
    'New SOTA on 11 NLU benchmarks (GLUE, SQuAD etc.); BERT-base/large set the encoder template; pretrain-then-finetune became the default paradigm. Reviewed-adjacent classic.',
  limitations: [
    'MLM is not generative: no native autoregressive decoding, awkward for generation tasks.',
    'The mask corruption creates a pretrain/finetune mismatch (model sees [MASK] at pretraining, never at use).',
    'Fixed compute per position, quadratic attention — inherits all transformer costs.',
  ],
  program:
    'The compact encoder at the heart of the sheet\'s hardware-minded prototype is BERT-shaped: bidirectional, frozen, with decision heads attached. The lab\'s bidirectional mode demonstrates masked-state inference against causal-only attention.',
  keyIdea:
    'Pretrain bidirectionally by masked reconstruction so representations condition on the complete observed context — an encoder built for state understanding, not generation.',
  lab: 'attention',
  labFraming: 'Set attention to bidirectional (BERT) mode and observe masked-state inference improve over causal-only.',
  diagram: 'transformer-block',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['the-reversal-curse-llms-trained-on-a-is-b-fail-to-learn-b-is-a', 'lora-low-rank-adaptation-of-large-language-models'],
})

registerNote('hopfield-networks-is-all-you-need', {
  tldr:
    'The transformer\'s attention mechanism is an update rule of a modern Hopfield network with continuous states: softmax attention is one step of energy minimisation toward the nearest stored pattern. This identity gives attention exponentially large storage capacity, one-step convergence guarantees, and a new theoretical reading of transformer layers as associative-memory pattern completion.',
  context:
    'Classical Hopfield networks (1982) stored binary patterns and retrieved by iterative energy descent, with a hard capacity limit (~0.14N patterns for N units) and spurious minima. Modern Hopfield networks (Ramsauer et al. 2020, building on Krotov & Hopfield 2018) use continuous states and an exponential-capacity energy whose update rule is — exactly — transformer attention.',
  mechanism: [
    'The energy function E = −exp(β·Xᵀx) type construction over stored patterns X has stationary points at stored patterns (well-separated ones), and its partial minimisation from a query x is x_new = X·softmax(β·Xᵀx) — i.e., attention where queries are current states, keys are stored patterns, values are pattern contents. One update step retrieves the pattern most correlated with the query; multiple steps converge to a stationary point. Transformer layers with softmax attention therefore perform one-step pattern completion at every layer.',
    'The theoretical payoffs: (1) storage capacity grows exponentially in the pattern dimension (vs linear for classical networks), with spurious minima exponentially suppressed; (2) convergence in one step for well-separated patterns — the network does not need to iterate; (3) a principled role for β (inverse temperature): high β → nearest-neighbour retrieval (risk: chaotic jumps between basins), low β → averaged, metastable states (risk: blending incompatible patterns). Transformer temperature is this β.',
    'The interpretability payoff: attention heads can be read as associative memories storing specific patterns (induction heads store bigram continuations; copy heads store token identities). It also reconnects with biological memory models and mean-field Ising theory.',
  ],
  claims:
    'Attention = Hopfield update identity proven; exponential capacity shown; transformers reanalysed as Hopfield networks; a range of tasks (DQN-style retrieval, bit-pattern tasks) solved where LSTMs/CNNs failed. Reviewed source.',
  limitations: [
    'The identity is for softmax attention specifically — linear attention and SSM variants fall outside it.',
    'Exponential capacity assumes well-separated patterns; real embeddings are correlated, and interference reappears.',
    'As a *theory of transformers in practice* it explains one head type well, not the full circuit zoo.',
  ],
  program:
    'Associative retrieval is half of world-model memory: a state store mapping cues to latents. The lab lets you probe storage capacity and one-step convergence directly — the theory behind the memory hierarchy the KV-cache and SSM notes engineer.',
  keyIdea:
    'Softmax attention is one step of energy minimisation on a modern Hopfield network — an exponentially-large associative memory performing pattern completion at every layer.',
  lab: 'hopfield',
  diagram: 'hopfield-energy',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['kv-cache-eviction-as-implicit-retrieval', 'mamba-linear-time-sequence-modeling-with-selective-state-spaces'],
})

registerNote('kv-cache-eviction-as-implicit-retrieval', {
  tldr:
    'A reframing paper: KV-cache eviction during long-context inference is not lossy compression but an *implicit retrieval policy* — the entries attention continues to consult define what the context retrieves from memory, so eviction policies should be designed and evaluated as retrieval policies (can the model still answer questions about evicted content?), not as compression schemes. The exact title is unconfirmed.',
  context:
    'Long-context inference made the KV cache the dominant memory cost, spawning eviction methods (H2O-style attention-mass ranking, StreamingLLM windows+sinks, quantised caches). The framing in this slot changes the evaluation criterion, which changes which policies look good.',
  mechanism: [
    'Standard framing: keep the tokens whose keys/values the model will attend to; score by accumulated attention mass (H2O), recency (window), or position (sinks). The implicit-retrieval reframing asks: after eviction, *what queries remain answerable*? Attention-mass policies keep tokens that already received attention — good for continuation, potentially bad for future needles (a token that has not been attended to yet may be the one a later question needs). Recency windows guarantee recent detail and nothing else. Sink retention preserves global state but no content.',
    'The evaluation consequence: perplexity on the compressed prefix cannot distinguish policies that differ radically in retrieval ability; needle-in-a-haystack-style probes (ask about evicted content) can. The design consequence: eviction should keep a *portfolio* — sinks for global state, recency for local coherence, and an attention-forecast or semantic-salience budget for likely-to-be-queried content — i.e., eviction policy = retrieval-index policy.',
  ],
  claims:
    'The sheet attributes the implicit-retrieval reframing for temporal memory management. Unconfirmed title; the supporting literature includes H2O, StreamingLLM, and quantised/dynamic KV methods, with needle-task evaluations showing exactly the policy separation described.',
  limitations: [
    'Attention-mass is measured on past behaviour — a myopic forecast of future attention; better forecasts (learned importance) need training-time changes.',
    'Needle evaluations are synthetic; real workloads have different query distributions, and the optimal portfolio is workload-dependent.',
    'Eviction is irreversible; a wrong eviction cannot be repaired without recomputing from source.',
  ],
  program:
    'Bounded temporal memory is a core world-model constraint — what stays exact, what gets compressed, what is dropped. The lab\'s eviction-policy vs needle-recall panel is this note\'s demonstration.',
  keyIdea:
    'The retained KV cache is an implicit retrieval index; judge eviction policies by retrieval quality over future queries, not by prefix perplexity.',
  lab: 'attention',
  diagram: 'kv-cache',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['quantized-attention-sinks-encode-global-context', 'deepseek-v2-a-strong-economical-and-efficient-mixture-of-experts-language-model', 'echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference', {
  tldr:
    'A hybrid-memory design: attention keys are not recomputed per token but recycled through a recurrent "echo" — the model attends jointly over a precise recent window and a compressed recurrent summary of the distant past, buying sub-quadratic long-context cost with graceful recall degradation. The exact title is unconfirmed; the note treats it as the design slot between linear attention and full attention.',
  context:
    'The long-context design space has two pure endpoints — full attention (exact, quadratic) and linear/SSM attention (constant state, lossy) — and a productive middle: keep exactness where it matters (recent tokens) and amortise the distant past. This slot names that middle.',
  mechanism: [
    'The mechanism sketch: maintain a recurrent summary state S_t that aggregates key information from evicted tokens (e.g., linear-attention-style accumulated key-value products, or pooled key centroids). Attention at token t runs over (recent window K,V; S_t as an extra pseudo-key). Because S is fixed-size, cost is O(window + 1) per token — sub-quadratic. The design choices are the compression rule for S (what statistic of evicted keys to keep), the write policy (which tokens get folded into S), and the read policy (how much attention mass S may capture).',
    'The trade-off curve this sits on: more compression → cheaper but more conflated recall; larger windows → better exactness with growing cost. The theoretical link to linear attention: if S is the linear-attention accumulator, echo attention strictly generalises it (linear attention = echo with window size 0). The link to the world-model program: this is a two-tier memory hierarchy — exactly what an agent needs (exact recent episode + summarised older experience).',
  ],
  claims:
    'The sheet attributes sub-quadratic long-context inference via recurrent key reuse. Unconfirmed title; the design family is instantiated in published hybrid-attention and recurrent-memory methods (Infini-attention, Compressive Transformer, hybrid SSM stacks).',
  limitations: [
    'The compressed summary is a fixed-capacity bottleneck; adversarial or needle-heavy workloads degrade sharply.',
    'Training must match the inference memory structure (native trainable hybrids) or the train/inference mismatch reappears.',
    'Two-tier attention complicates kernel efficiency — the hardware story is harder than either pure endpoint.',
  ],
  program:
    'The memory-hierarchy question — exact vs summarised — is the same one a bounded world model faces over its own experience. The lab\'s window/summary sweep traces the cost/accuracy frontier.',
  keyIdea:
    'Split memory into a precise recent window plus a recurrent compressed summary of the past; attend over both for sub-quadratic cost with graceful degradation.',
  lab: 'ssm-memory',
  diagram: 'kv-cache',
  category: 'sequence-memory',
  prereqs: ['mamba-linear-time-sequence-modeling-with-selective-state-spaces', 'kv-cache-eviction-as-implicit-retrieval'],
  followUps: ['hyperloop-transformers', 'revisiting-positional-interpolation-for-context-extension-beyond-one-million-tokens'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('hyperloop-transformers', {
  tldr:
    'A recurrent-architecture concept slot: a transformer variant in which information circulates through recurrent loops across layers or time, so a persistent evolving latent coexists with addressed attention memory — a hybrid of compression and exact recall. The exact title is unconfirmed; the sheet values the concept position it occupies.',
  context:
    'The backbone-design conversation in 2024-25 is precisely about where a model\'s state lives: pure attention (addressed, growing), pure recurrence (compressed, fixed), or hybrids. This slot names the hybrid point from the recurrent side — loops inside the transformer rather than a separate SSM block.',
  mechanism: [
    'Two loop topologies are natural: *depth loops* (a latent carried across layers, updated by each block — an intra-sequence recurrent stream alongside the residual) and *time loops* (a latent carried across tokens like an SSM state, read/written by attention layers). Both make the architecture a hybrid dynamical system: part iterative refinement (residual), part filtering (recurrent). The design freedom is in the read/write interface: what the loop state may access (everything? local window?), whether updates are gated, and how the loop state enters attention (as extra keys? as a bias?).',
    'The connection to the atlas\'s residual-stream notes: depth loops are a generalisation of multi-stream residual architectures; the connection to Mamba hybrids: time loops with a selective update are an SSM with attention as its read head. The concept\'s value is as a design coordinate, not a published system — the sheet treats it accordingly (unconfirmed, concept slot).',
  ],
  claims:
    'Sheet contribution: recurrent-architecture concept. Unconfirmed title — treat as a design-space marker; neighbouring confirmed systems (hybrid SSM-attention models, recurrent memory transformers) occupy the same coordinates.',
  limitations: [
    'No reviewed system or results behind this exact title.',
    'Hybrid loops raise exactly the training/verification questions (state explosion, gradient path length) that made pure architectures attractive.',
    'Hardware efficiency of irregular loop structure is unresolved.',
  ],
  program:
    'Hybrid recurrent/addressed memory is the active design space for world-model backbones; this note marks the coordinate so the atlas\'s spectrum (pure attention ↔ pure SSM ↔ hybrids) has its middle filled.',
  keyIdea:
    'A persistent recurrent latent integrated into a transformer — loops give the model compression and exact recall simultaneously.',
  lab: 'ssm-memory',
  diagram: 'ssm-selective',
  category: 'sequence-memory',
  prereqs: ['mamba-linear-time-sequence-modeling-with-selective-state-spaces', 'hyper-connections'],
  followUps: ['echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('native-sparse-attention-hardware-aligned-and-natively-trainable-sparse-attention', {
  tldr:
    'NSA (DeepSeek, 2025) makes sparse attention natively trainable and hardware-aligned: each query attends through three branches — compressed coarse tokens, top-selected fine blocks, and an exact sliding window — with all operations shaped as dense, tensor-core-friendly kernels, so training with sparsity matches dense quality while inference gains the speed. The key result: sparsity learned *during* pretraining avoids the train/sparse-infer mismatch that plagues post-hoc sparsification.',
  context:
    'Sparse attention methods historically failed in one of two ways: inference-only sparsity degrades quality (the model was trained with full attention), or training-time sparsity was too slow to be worth it (poor kernel utilisation of scattered access). NSA\'s contribution is the system design that resolves both: trainable sparsity with dense-equivalent arithmetic intensity.',
  mechanism: [
    'Three branches per query: (1) *compressed attention* — blocks of keys are pooled (e.g. by a small MLP or mean) into coarse tokens, giving every query cheap access to a coarse map of the whole context; (2) *selected attention* — block-level importance scores (computed from the query\'s interaction with compressed tokens) pick the top-n blocks, and the query attends exactly within those — fine-grained access where it matters; (3) *sliding window* — exact local context, handling the recency-dominated part of attention. Outputs of the three branches are combined with learned gates.',
    'The hardware insight: all three branches operate on *blocks* of keys — compressed tokens, selected blocks, window blocks — so memory access is contiguous and GEMM-shaped, the pattern tensor cores want. Scattered sparse access (the reason naive sparsity is slow) never occurs. Gating is natively differentiable, so the model learns how much of each branch to use — attention sparsity becomes learned architecture rather than an approximation.',
  ],
  claims:
    'NSA matches or exceeds dense-attention baselines in pretraining and long-context evaluation (chain-of-thought reasoning, needle tasks) while delivering large speedups at 64k+ context; ablations show each branch is necessary and that post-hoc sparse approximations of the same budget underperform. Reviewed source.',
  limitations: [
    'Block granularity ties quality to block size — too large wastes compute, too small breaks the dense-kernel property.',
    'Selection is a hard top-k: gradient flows through the gate weights but not through which blocks were chosen (non-differentiable selection).',
    'Benefits concentrate at long context; at short context the three-branch overhead is pure cost.',
  ],
  program:
    'Scalable long-sequence memory is the practical backbone question for world models over long observation histories; NSA is the current reference answer — trained-with sparsity that is actually fast. The lab\'s compressed+selected attention panel mirrors the branch structure.',
  keyIdea:
    'Design sparsity as a first-class trainable architecture with hardware-shaped dense kernels — compressed, selected and window branches over key blocks.',
  lab: 'attention',
  diagram: 'kv-cache',
  category: 'sequence-memory',
  prereqs: ['flashattention-fast-and-memory-efficient-exact-attention-with-io-awareness'],
  followUps: ['deepseek-v3-technical-report', 'kv-cache-eviction-as-implicit-retrieval'],
})

registerNote('flashattention-fast-and-memory-efficient-exact-attention-with-io-awareness', {
  tldr:
    'FlashAttention attacked attention\'s real bottleneck — GPU memory IO, not FLOPs. Standard attention materialises the T×T matrix in HBM; FlashAttention tiles queries/keys into SRAM, computes softmax incrementally with running statistics (online softmax), and never materialises the full matrix. Attention stays exact; HBM traffic drops from quadratic to linear, giving large wall-clock speedups on memory-bound hardware and enabling long contexts. Its deeper legacy is the IO-awareness principle for algorithm design.',
  context:
    'By 2022 the gap between theoretical FLOPs and achieved throughput on GPUs had become the binding constraint; most "efficient attention" methods traded exactness for speed. FlashAttention (Dao et al.) showed that *exact* attention, restructured for the memory hierarchy, was the bigger win — and that the right level of analysis is memory traffic.',
  mechanism: [
    'The online-softmax trick: softmax needs a global max and sum, which naively requires two passes and storage of all logits. Running statistics (current max m, running sum ℓ, running output accumulator O) let each key block update the output in one pass: O ← O·exp(m_old − m_new)·(rescale) + softmax-block·V — mathematically exact, numerically stable. Tiles of Q,K,V are staged in SRAM (fast, small); only O accumulates in HBM. IO cost drops from O(T²) matrix reads/writes to O(T²·d/M) for SRAM size M — for realistic M, effectively linear.',
    'The recompute trade: backward passes recompute attention blocks from saved Q,K,V rather than storing the T×T matrix — trading redundant FLOPs (cheap) for avoided HBM traffic (expensive), the correct trade on memory-bound hardware. FlashAttention-2 improved parallelism across the sequence dimension and work scheduling; FlashAttention-3 added asyncpipelining for Hopper-class hardware.',
    'The design principle generalises: analyse algorithms by memory-hierarchy traffic; restructure computation to keep working sets in fast memory; prefer recompute over storage. Nearly every subsequent efficient-attention method (including NSA\'s kernels) is built on this tiling framework.',
  ],
  claims:
    '2-4× wall-clock speedup over standard attention at 1-16k context, exact outputs, memory linear in T enabling 16k+ contexts on existing hardware; IO-aware analysis predicts and explains the gains. Reviewed source.',
  limitations: [
    'Does not change the O(T²) compute asymptotics — length scaling still eventually binds on FLOPs, which is where sparse/linear methods take over.',
    'Kernel-level specificity: each new GPU generation needs re-engineering; the algorithm\'s value is inseparable from its implementation quality.',
    'Tiling granularity ties to SRAM sizes — portability across hardware classes is manual.',
  ],
  program:
    'Any world model processing long observation histories lives within attention\'s memory cost; the IO-awareness principle governs what is implementable. The lab\'s cost-curve comparison shows the quadratic-vs-tiled memory gap directly.',
  keyIdea:
    'Attention is memory-IO-bound, not compute-bound: tile it into SRAM with online-softmax statistics and quadratic HBM traffic disappears while the result stays exact.',
  lab: 'attention',
  diagram: 'transformer-block',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['native-sparse-attention-hardware-aligned-and-natively-trainable-sparse-attention', 'deepseek-v2-a-strong-economical-and-efficient-mixture-of-experts-language-model'],
})

registerNote('revisiting-positional-interpolation-for-context-extension-beyond-one-million-tokens', {
  tldr:
    'Second-generation positional interpolation for extreme context extension: RoPE positions beyond the training window are rescaled into the trained regime, and the resolution loss is partially recovered by non-linear scaling (NTK-aware, YaRN-style by-frequency treatment), attention-temperature correction, and light fine-tuning — pushing context to and beyond a million tokens while retaining long-range retrieval. The exact title is unconfirmed.',
  context:
    'Pretrained models fail outside their trained context because rotary position embeddings encode unseen rotation angles. First-generation interpolation (linear PI, 2023) bought reach at fixed resolution cost; the second-generation methods this slot names make the trade progressively better and are the standard context-extension recipe by 2025.',
  mechanism: [
    'RoPE encodes position as rotations of query/key vectors at per-dimension frequencies; attention scores depend on relative angles. Naive extrapolation puts unseen angles into the model\'s OOD regime — attention scores corrupt. Linear interpolation divides all positions by a stretch factor s, keeping every angle in the trained range: reach s×, resolution /s (nearby tokens become indistinguishable in the low-frequency dimensions).',
    'The fix family: (a) *NTK-aware scaling* changes the base frequency instead of scaling positions — high-frequency dimensions (which encode local precision) interpolate less, low-frequency (long-range) more; (b) *YaRN / by-frequency interpolation* makes that treatment per-dimension smooth with an attention-temperature correction to compensate the average score shift; (c) *fine-tuning* on a few hundred million long-context tokens repairs residual damage. The evaluation that matters: needle retrieval as a function of depth and the context length used — where naive PI fails sharply and the second-generation methods stay flat much further.',
  ],
  claims:
    'The sheet attributes context extension beyond one million tokens via revisited interpolation. Unconfirmed title; the confirmed anchors are PI, NTK-aware, LongRoPE and YaRN — million-token results are published in that family.',
  limitations: [
    'Resolution loss is physical: compressing positions loses distinction between nearby tokens; tasks needing local precision degrade first.',
    'Extrapolation beyond the fine-tuned range still fails — extension is not unbounded.',
    'Interacts with attention sinks and window structures; naive combinations can be worse than either alone.',
  ],
  program:
    'Temporal context length is the world model\'s memory horizon; position-encoding surgery is the cheapest extension of it on a frozen backbone. The lab\'s stretch slider shows the recall-vs-position effect.',
  keyIdea:
    'Extend context by rescaling position encodings into the trained regime — then recover resolution loss with per-frequency scaling and light fine-tuning.',
  lab: 'attention',
  labFraming: 'Stretch positions and watch recall vs position degrade — then note how non-uniform (per-frequency) stretching flattens the curve.',
  diagram: 'rope-stretch',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['quantized-attention-sinks-encode-global-context', 'echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('quantized-attention-sinks-encode-global-context', {
  tldr:
    'Attention sinks — tokens that persistently attract attention mass regardless of content, usually the first tokens — appear to act as a global-state accumulator. The attributed idea: quantise the sink states aggressively (very low bits) while keeping them present, preserving the global-context carrier at near-zero memory cost, and analyse what the quantised sinks encode. The exact title is unconfirmed.',
  context:
    'StreamingLLM (2023) established both the phenomenon (dropping sink tokens destroys streaming generation) and the practical rule (always keep them). This slot pushes further: sinks are not just a numerical artefact to preserve but a functional state to understand and compress.',
  mechanism: [
    'Why sinks exist: softmax must allocate its mass somewhere; when no key is relevant, attention concentrates on high-norm or early-position keys — attention "drains" into them. Over training, models learn to park global summary information in those slots (the attributed claim here): ablate or perturb sink states and global-coherence behaviour changes beyond their raw attention share.',
    'The quantisation argument: if the sink\'s function is a low-dimensional global summary, its exact values matter less than its coarse statistics — heavy quantisation (2-4 bit) on a handful of tokens costs essentially nothing against a multi-GB cache. The analysis agenda: measure downstream behaviour with (a) full sinks, (b) quantised sinks, (c) zeroed sinks, across long-context tasks that require global state (topic tracking, entity consistency). The streaming-inference payoff: a bounded cache that keeps sinks + window only, with quantised sinks, runs indefinitely.',
  ],
  claims:
    'The sheet attributes quantised sinks as global-context carriers. Unconfirmed title; the phenomenon is anchored by StreamingLLM and sink-analysis literature; the quantisation-specific claims await a reviewed source.',
  limitations: [
    'Whether sinks truly *encode* global context (vs being a numerical necessity) is an active measurement question; the two hypotheses predict different perturbation results.',
    'Sink behaviour differs across architectures and training recipes (RoPE vs ALiBi, pre/post-norm).',
    'Quantisation error interacts with the softmax denominator in ways that are not linearly analysable.',
  ],
  program:
    'A concrete instance of the world-model state-compression question: which few slots must survive (possibly compressed) for the agent to keep its global bearings. The lab\'s sink panel shows attention mass accumulating and recall under quantised sinks.',
  keyIdea:
    'Attention-sink tokens carry the model\'s global-context state; heavy quantisation retains that state at a fraction of the cache cost.',
  lab: 'attention',
  diagram: 'kv-cache',
  category: 'sequence-memory',
  prereqs: ['kv-cache-eviction-as-implicit-retrieval', 'attention-is-all-you-need'],
  followUps: ['echo-attention-recurrent-key-reuse-for-sub-quadratic-long-context-inference'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('spectral-bias-in-attention-why-transformers-prefer-low-frequency-functions', {
  tldr:
    'Gradient descent learns low-frequency functions first; in attention architectures, softmax\'s averaging behaviour acts as an additional low-pass filter on learnable functions. The attributed contribution: making this precise for transformers and connecting it to observed failure modes — difficulty with exact copying, arithmetic precision, rare symbolic patterns. The exact title is unconfirmed.',
  context:
    'Spectral bias / frequency principle is established for MLPs and CNNs (Rahaman et al. 2019 and the NTK literature); this slot transfers the analysis to attention, where the softmax normalisation and value averaging have a concrete smoothing interpretation.',
  mechanism: [
    'The mechanism: attention output is a convex combination of value vectors — a smoothed, kernel-weighted average. Function classes expressible with heavy smoothing are learned early (they need only coarse attention weights); sharp, high-frequency targets (exact symbol mappings, where one wrong token flips the answer) require near-one-hot attention and precise value routing, which gradient descent reaches late. The NTK view formalises it: the kernel induced by attention architecture damps high-frequency components of the target function initially.',
    'The observable consequences: (1) exact-copy tasks are learned late (copying is maximally high-frequency — identity mapping); (2) arithmetic precision degrades with digit length (carry logic is high-frequency in digit space); (3) rare-token handling lags (low-frequency smoothing averages rare cases into common ones). Mitigations follow the frequency principle: curriculum from smooth to sharp, architectural priors for precision (rotary precision, digit-aligned tokenisation), and longer training on high-frequency components (the grokking connection — generalisation phase transitions often *are* high-frequency structure arriving late).',
  ],
  claims:
    'The sheet attributes a temporal-signal-bias account for attention. Unconfirmed title; the direction is supported by the frequency-principle literature and by transformer copying/arithmetic failure analyses.',
  limitations: [
    'Frequency analysis is clean for function-approximation settings; language tasks mix frequencies in ways that resist clean decomposition.',
    'The softmax-as-low-pass claim is exact for the attention *output*; the full transformer (with MLPs and residuals) complicates the kernel picture.',
    'Training dynamics beyond the NTK regime (feature learning) break the clean spectral predictions.',
  ],
  program:
    'A world model built on attention inherits this spectral preference: smooth latent dynamics are learned early and well; precise discrete transitions are the hard part — which is exactly where the program\'s transition-error metrics will bite.',
  keyIdea:
    'Softmax attention low-pass-filters learnable functions — smooth structure first, sharp symbolic detail late — and that preference explains several transformer failure modes.',
  lab: 'attention',
  diagram: 'attention-flow',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need', 'grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets'],
  followUps: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', 'the-long-tail-of-tokenization-errors-in-arithmetic-reasoning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('sparse-mixture-of-depths-transformers-for-long-context-reasoning', {
  tldr:
    'Mixture-of-Depths (MoD) lets tokens skip most layers: a router decides per token per layer whether the token participates in the block or passes through via the residual, with a fixed compute budget (top-k capacity) enforced per layer. Quality holds at a fraction of dense FLOPs; the key training insight is to enforce the capacity constraint during training with an auxiliary router loss so compute allocation is learned jointly with the model. The exact title is unconfirmed (the mechanism is the DeepMind MoD design).',
  context:
    'MoE made *width* conditional (which experts); MoD makes *depth* conditional (how many layers). The observation motivating it: per-token transformer compute is uniform, but token importance is enormously skewed — most tokens need little depth. MoD is the adaptive-depth answer, complementary to MoE rather than competing with it.',
  mechanism: [
    'The router: a small network per layer produces, for each token, an importance score; the top-k tokens (k = capacity fraction, e.g. 50%) enter the block\'s attention/MLP; the rest copy through the residual stream unchanged. Because weights must be static at inference, the budget is *static* — a hard capacity enforced during training by an auxiliary loss that pushes router weights toward the top-k decision (the top-k itself is non-differentiable). This is the crucial design point: weights-based routing (differentiable, trained) implementing a weights-free (static) deployment constraint.',
    'The compute accounting: with k=1/2 at every layer, FLOPs halve; the reported results show equal-or-better loss at matched compute versus dense baselines — the router allocates depth where it pays. Interaction with KV caches is the practical complication: a token that skips a layer still needs its cache present for other tokens\' attention, so the memory savings are smaller than the FLOP savings; some implementations drop cross-layer attention for skipped tokens to make memory conditional too (with quality trade-offs).',
  ],
  claims:
    'Matched loss at ~half the compute of dense baselines; the capacity-constrained training is shown to be necessary (post-hoc token dropping without the router loss degrades). Unconfirmed title; the mechanism is the published MoD design.',
  limitations: [
    'Static capacity cannot adapt to per-sequence difficulty — a uniformly hard sequence gets the same budget as an easy one.',
    'Skipped tokens create information asymmetry across positions; tasks needing every token processed identically are sensitive.',
    'The router adds a decision at every layer whose failure modes (collapsed routing, token starvation) mirror MoE pathologies.',
  ],
  program:
    'Adaptive per-token compute is how a decision module concentrates its thinking budget on decision-relevant steps — the architecture-side of the overthinking-token reduction. The lab\'s capacity slider shows the routing pattern and quality/compute frontier.',
  keyIdea:
    'Route tokens around layers: a fixed per-layer compute budget, allocated by a learned router, so pivotal tokens get full depth and filler tokens cost almost nothing.',
  lab: 'adaptive-compute',
  labFraming: 'Set the capacity k and watch which tokens the router keeps per layer.',
  diagram: 'adaptive-route',
  category: 'sparse-compute',
  prereqs: ['attention-is-all-you-need', 'deepseekmoe-towards-ultimate-expert-specialization-in-mixture-of-experts-language-models'],
  followUps: ['early-exit-speculation-self-drafting-with-shallow-decoder-heads', 'overthinking-tokens-measuring-wasted-compute-in-reasoning-models'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('early-exit-speculation-self-drafting-with-shallow-decoder-heads', {
  tldr:
    'Early-exit speculation: attach shallow decoder heads at intermediate layers; most tokens are drafted by a cheap shallow exit and only uncertain tokens are promoted to full depth, combined with speculative-decoding verification so the shallow draft is checked by the full model. Self-drafting removes the external draft model, and the confidence signal at intermediate layers is the whole mechanism. The exact title is unconfirmed.',
  context:
    'Speculative decoding (Leviathan et al. 2023) accelerates generation with a small draft model verified by the target model; its cost is running two models. Early-exit self-drafting gets the same structure from one model — depth is the draft/verify axis — and couples it to the observation that intermediate layers already produce confident predictions for easy tokens.',
  mechanism: [
    'The mechanism: at each position, compute the shallow head\'s distribution; if its confidence (and optionally agreement with deeper behaviour or with sampled continuations) exceeds a threshold, accept the shallow token; otherwise run the full-depth pass. Verification preserves exactness: the full model checks drafted tokens (standard speculative verification), so output distribution is unchanged — this is a pure latency/energy play. The design parameters: exit layer placement, threshold policy (fixed vs adaptive per position), and whether to batch-draft a block of tokens before verifying.',
    'The deeper reading for this program: the shallow head\'s confidence is a *decision-competence signal* — a per-token measure of how much compute the answer needs. That is the same signal overthinking-token analysis measures from the other side (how many generated tokens were answer-irrelevant), and the same one adaptive-depth routers learn. A single mechanism — confidence-gated compute — unifies inference acceleration and training-time compute allocation.',
  ],
  claims:
    'The sheet attributes decision-latency reduction via self-drafting. Unconfirmed title; the mechanism is instantiated in published self-speculative decoding (Draft & Verify, layer-skip decoding) with published latency gains.',
  limitations: [
    'Threshold tuning is workload-dependent; a fixed threshold misallocates on distribution shift.',
    'Shallow-head confidence is not calibrated by default — it can be confidently wrong, and verification cost then doubles for those tokens.',
    'Batching interactions: early exits make token counts per position irregular, complicating KV management and kernel efficiency.',
  ],
  program:
    'Decision latency is a first-class constraint for agents in the loop; per-token confidence-driven compute allocation is the general mechanism, shared with MoD and rollout pruning. The lab\'s early-exit panel shows the shallow/full split responding to uncertainty.',
  keyIdea:
    'Let shallow layers draft most tokens and spend full depth only on uncertain ones — one model acting as its own draft and verifier.',
  lab: 'adaptive-compute',
  labFraming: 'Set the early-exit confidence threshold; watch the shallow/full-depth split and its quality cost.',
  diagram: 'speculation',
  category: 'sparse-compute',
  prereqs: ['sparse-mixture-of-depths-transformers-for-long-context-reasoning'],
  followUps: ['overthinking-tokens-measuring-wasted-compute-in-reasoning-models'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('positional-primacy-bias-in-instruction-following-language-models', {
  tldr:
    'Instruction compliance depends systematically on where the instruction sits in the prompt: content at the beginning (and end) is weighted far more heavily than content in the middle. The slot attributes a measurement of this primacy bias across positions and model scales, attributing it to causal-attention position dynamics from pretraining rather than instruction tuning. The exact title is unconfirmed.',
  context:
    'The "lost in the middle" result (Liu et al. 2023) established U-shaped positional recall in long-context models; this slot extends the finding from *recall of content* to *compliance with instructions* — a directly decision-relevant distortion: the goal-conditioning signal itself is position-dependent.',
  mechanism: [
    'The mechanism candidates: (1) causal attention\'s natural recency — later tokens attend to more context and receive more gradient during training, building a recency prior; (2) data layout conventions — instructions and questions systematically placed at the beginning or end of training documents build a positional prior; (3) attention sinks at position 0 absorbing early-position anchoring. The measurable consequence: identical instructions at different positions produce systematically different compliance rates — position is a confound in most capability evaluations.',
    'The program-level consequence is sharper than the scientific one: an agent whose prompt carries goals, constraints and tool schemas must be *robust* to position; if compliance varies 20 points with placement, the goal-conditioning channel is noisy in a way that no amount of model scale fixes without training-time intervention (position-diverse instruction data) or architecture-level fixes (bidirectional encoders for instruction encoding).',
  ],
  claims:
    'The sheet attributes prompt-position-bias measurement in instruction-following models. Unconfirmed title; the anchor is the lost-in-the-middle literature and position-robustness analyses of instruction tuning.',
  limitations: [
    'Bias magnitudes are model- and length-regime-specific; short-prompt effects are small and may vanish in practice.',
    'Instruction position interacts with content type — constraints vs examples vs questions have different positional profiles.',
    'Mitigation via data augmentation is documented but the residual bias after mitigation is rarely quantified.',
  ],
  program:
    'For an agent whose prompts carry goals and constraints, position bias is systematic distortion of the goal-conditioning signal. The lab\'s instruction-position panel shows compliance tracking the U-shaped attention mass.',
  keyIdea:
    'Instruction compliance depends systematically on prompt position — position itself is an uncontrolled variable in capability measurement and a noisy channel in goal conditioning.',
  lab: 'position-bias',
  labFraming: 'Move the instruction along the prompt; watch compliance follow the U-shaped attention allocation.',
  diagram: 'position-u',
  category: 'sequence-memory',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['the-reversal-curse-llms-trained-on-a-is-b-fail-to-learn-b-is-a'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('the-reversal-curse-llms-trained-on-a-is-b-fail-to-learn-b-is-a', {
  tldr:
    'LLMs fine-tuned on "A is B" fail, far above chance, to answer "B is ?" — directional storage of relational facts that violates basic logical symmetry, persists across relations, phrasings, and model families, and reveals that LLM knowledge is closer to a forward-chaining lookup table than a relational database.',
  context:
    'Berglund et al. (2023) designed the cleanest possible test of knowledge symmetry: train on one direction only, probe the reverse, OOD (the reversed phrasing never seen). The negative result held everywhere — including with models trained on reversed descriptions in the same format. It is one of the sharpest known dissociations between LLM knowledge representation and logical semantics.',
  mechanism: [
    'Why the curse exists: next-token training rewards mappings from the *surface form seen in training* to its continuation. "A is B" teaches a circuit that activates B-retrieval when the A-context appears; nothing builds the reverse circuit because the reverse query never appeared and gradients are local in activation space — knowledge does not automatically symmetrise. The generalisation the model does show (reversed *phrasing* of the same direction) confirms the storage is keyed on semantic direction, not on surface strings — a directional semantic memory.',
    'The follow-up literature mapped the boundary: effects weaken (without disappearing) with scale and with diverse paraphrase training; bidirectional training (MLM-style, seeing both directions) largely repairs it; instruction-tuned models still show it on OOD relations. The mechanistic account (Berglund et al.\'s follow-up on "taken out of context") frames it as linear associative memory: name→fact mappings stored as outer products, which are inherently asymmetric.',
  ],
  claims:
    'Models trained on "A is B" fail "B is ?" far above chance across relations and model families; the effect persists OOD; scale and paraphrase diversity soften but do not remove it. Reviewed source.',
  limitations: [
    'The clean result holds for isolated fine-tuned facts; web-scale co-occurrence of both directions (encyclopedias state both) blurs it at pretraining scale.',
    'The probe format matters; some formulations produce higher reverse accuracy (the effect is directional-storage, not total absence).',
    'It does not establish that no symmetric structure exists anywhere in the model — only that the trained mapping is not symmetrised.',
  ],
  program:
    'A world model needs symmetric state knowledge: if the agent knows goal G is reached from state S, it must infer that S leads to G. Autoregressive training does not give this for free — a structural argument for encoder-style state encoders (the BERT-shaped prototype) or for symmetric-structure fine-tuning in the decision stack.',
  keyIdea:
    'Relational knowledge in autoregressive LLMs is stored directionally — training on A→B does not install B→A.',
  lab: 'position-bias',
  labFraming: 'Train the toy memory on one direction of pairs and probe the reverse; toggle bidirectional training to see the repair.',
  diagram: 'reversal-pairs',
  category: 'sequence-memory',
  prereqs: ['bert-pre-training-of-deep-bidirectional-transformers-for-language-understanding'],
  followUps: ['bert-pre-training-of-deep-bidirectional-transformers-for-language-understanding', 'positional-primacy-bias-in-instruction-following-language-models'],
})

registerNote('attention-heads-specialize-before-loss-plateaus-break', {
  tldr:
    'A training-dynamics claim: attention-head specialisation — heads differentiating into functional roles — happens *before* the loss plateau breaks; the plateau is where circuits are assembled, and the visible loss drop is the finished circuit being wired into the output path. The exact title is unconfirmed; the slot occupies the plateau-dynamics position in the interpretability of training.',
  context:
    'Transformer training shows extended plateaus followed by sudden drops (grokking, phase changes). Olsson/Joshi-era induction-head results showed capability jumps aligned with circuit formation; this slot generalises the ordering claim: structure first, loss second.',
  mechanism: [
    'The measurable trajectory of a head\'s specialisation: at init, heads are near-symmetric (high role-entropy across heads); during the plateau, individual heads\' attention patterns sharpen (increasing qK coherence, consistent positional or content patterns) while loss barely moves; at the plateau\'s break, the specialised heads\' outputs begin dominating the logits. The ordering claim is that the *interior* variable (head-role structure) is the leading indicator, and loss is the lagging one.',
    'Why the ordering should hold: the loss drop requires the circuit to be *used* (output-path wiring, confidence calibration) — but the expensive part of learning is assembling the attention patterns themselves, which can be driven by internal consistency pressures (matching statistics of the data) before any behavioural change shows. This mirrors the grokking account (representation forms, then is utilised) and gives interpretability a scheduling rule: analyse mid-plateau, when structure is present but behaviour is flat.',
  ],
  claims:
    'The sheet attributes head-specialisation timing relative to plateaus. Unconfirmed title; the supporting direction includes induction-head formation studies and plateau-phase analyses of grokking.',
  limitations: [
    'Head-role taxonomy is itself model-dependent; "specialisation" needs an operational definition (e.g. attention-pattern clustering) whose choice affects the claim.',
    'Plateau dynamics differ by task and scale; algorithmic-task evidence may not transfer to natural-language training.',
    'Causal direction (structure causes loss drop) is inferred from timing; intervention experiments are rare.',
  ],
  program:
    'Diagnostics of when a decision module\'s internal structure forms tell you when interventions (pruning, steering, distillation) are likely to stick — a scheduling rule for the program\'s interpretability work.',
  keyIdea:
    'Circuit formation (head specialisation) precedes the loss drop — the plateau is where circuits are assembled, not where nothing happens.',
  lab: 'sae',
  diagram: 'grokking-curve',
  category: 'interpretability',
  prereqs: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', 'attention-is-all-you-need'],
  followUps: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', 'on-the-identifiability-of-sparse-autoencoder-features'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('deepseek-ocr-contexts-optical-compression', {
  tldr:
    'DeepSeek-OCR tests a radical context-compression claim: render long text as an image and let a vision encoder compress it into far fewer vision tokens than text tokens, then reconstruct the content — "contexts optical compression". Reported: high fidelity at ~10× compression, usable fidelity around 20×, treating the image as an optical memory medium for arbitrary text.',
  context:
    'Compression of agent memory has three conventional axes: summarisation (semantic lossy), KV/latent compression (architectural), and retrieval (store externally). Optical compression adds a fourth: change the *medium* — rasterised text under a strong vision encoder can pack information far more densely than tokens, because 2D layout carries structure that a 1D token stream spends tokens to state.',
  mechanism: [
    'The pipeline: a document page is rendered; a deep-encoder/shallow-decoder vision tower (the DeepSeek vision design: a large encoder producing few tokens, a small decoder reconstructing text) maps the render to ~100-800 vision tokens; a decoder LM reconstructs the text. The information-density argument: a page of text carries ~1000+ tokens of content in ~100 vision tokens at high fidelity — a 10× compression that exploits the 2D locality and layout regularity of written text. The failure mode is the same as any lossy channel: rare characters, dense tables, and fine structure degrade first.',
    'For agents, the design point is memory: an agent\'s observation history rasterised and optically compressed holds far more experience in the same token budget — a compression axis orthogonal to summarisation (no semantic interpretation happens) and to KV compression (which compresses activations, not content). The cost is a vision encoder and imperfect round-trip fidelity; the gain is capacity.',
  ],
  claims:
    'Reported ~97% reconstruction fidelity at ≤10× compression on OmniDocB-style benchmarks, degrading gracefully to ~20×; million-token-context experiments by recursive rasterisation. Sheet status: title transcribed, source not reviewed.',
  limitations: [
    'Round-trip fidelity is lossy in structured content — tables, formulas and rare scripts degrade measurably.',
    'The pipeline assumes text-like input; applying it to arbitrary agent observations (UI states, sensor streams) is untested.',
    'Compute: vision encoding is not free; the net throughput win depends on decoder cost per reconstructed token.',
  ],
  program:
    'Observation compression is a world-model budget problem; optical compression is a genuinely novel point on the compression/fidelity curve — the lab\'s compression-ratio sweep shows the fidelity cliff.',
  keyIdea:
    'Compress textual context optically — render it and encode as few vision tokens — using the 2D image channel as a high-density memory medium.',
  lab: 'contrastive-alignment',
  labFraming: 'Sweep the compression ratio and watch reconstruction fidelity fall off the cliff.',
  diagram: 'contrastive-towers',
  category: 'multimodal',
  prereqs: ['learning-transferable-visual-models-from-natural-language-supervision', 'an-image-is-worth-16x16-words-transformers-for-image-recognition-at-scale'],
  followUps: ['kv-cache-eviction-as-implicit-retrieval'],
})

registerNote('learning-transferable-reasoning-from-natural-language-supervision', {
  tldr:
    'A concept slot: learning transferable *reasoning* from natural-language supervision — treating explanations, rationales and contrastive language pairs as the supervisory signal, so reasoning behaviour (rather than task-specific mappings) transfers across tasks. The sheet could not confirm this exact title; the note frames the contribution slot and its confirmed neighbours.',
  context:
    'CLIP taught representations from natural-language supervision at image level; the reasoning-level analogue — rationales and language-formatted supervision teaching *procedures* that transfer — is the direction this slot names. Neighbouring confirmed work: CoT-style rationale supervision, rationale distillation, and instruction-tuning as language supervision.',
  mechanism: [
    'The mechanism language supervision offers for transfer: procedures stated in language are composable and re-combinable in ways that stimulus-response mappings are not. Training on rationales (as targets, as conditioning, or as contrastive pairs) aligns the model\'s internal computation with linguistically-structured intermediate state — which transfers because language itself is the transfer medium: a procedure learned for one domain is stated in vocabulary another domain shares.',
    'The honest limits: transfer through language is only as good as the language\'s coverage of the target domain (procedures unstated in the supervision vocabulary do not transfer), and rationale supervision inherits the teacher\'s errors — the same synthetic-signal compounding risk as preference collapse. The sheet\'s caution applies in full: this is a concept slot, and its 4/4 scores reflect the slot\'s relevance, not established results.',
  ],
  claims:
    'Sheet contribution: natural-language supervision. Unconfirmed title — the Read Me sheet\'s caution applies: unconfirmed does not mean fictional, but bibliographic details must be checked before citing.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'The concept is broad; without a specific system it cannot be evaluated against alternatives.',
    'Rationale supervision inherits teacher errors and coverage gaps.',
  ],
  program:
    'Language-supervised reasoning is the cheapest bootstrap for a decision module\'s goal-conditioning vocabulary before any environment interaction — the pre-environment phase of the roadmap.',
  keyIdea:
    'Use language itself — rationales, explanations, contrastive pairs — as supervision, so what transfers is procedure, not mapping.',
  lab: 'none',
  diagram: 'cot-compute',
  category: 'foundations',
  caveat:
    'The evaluation sheet could not confirm this exact title in targeted searches. It may correspond to published work under a different title, or may not exist; check bibliographic details before citing.',
})
