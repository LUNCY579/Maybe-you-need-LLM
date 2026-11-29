import { registerNote } from '../data/papers'

// Categories: Optimisation & Training Dynamics; Interpretability; Data &
// Tokenisation; Value/Distillation — full research notes.

registerNote('muon-is-scalable-for-llm-training', {
  tldr:
    'Muon is an optimiser for 2D hidden-state weight matrices that applies Newton–Schulz orthogonalisation to the momentum gradient before stepping — descending along the orthogonal polar factor of the gradient, which equalises update magnitude across singular directions. At LLM scale it reported dramatically better sample efficiency than AdamW (comparable loss at roughly half the FLOPs in Kimi K2-scale experiments), making it the first serious challenger to AdamW\'s monopoly.',
  context:
    'AdamW has been the default for a decade; its per-coordinate preconditioning treats matrix parameters as flat vectors, ignoring spectral structure. Muon (Keller Jordan et al., from the NanoGPT speedrun lineage) is the scaled-up successor of Shampoo/SOAP-style whitening ideas, distinguished by being *cheap*: Newton–Schulz needs a few matrix multiplications per step, not eigendecomposition.',
  mechanism: [
    'The update: maintain momentum O_t of gradients; compute the orthogonal polar factor of O_t via a fast iterative polynomial (Newton–Schulz: O ← aO + b(OOᵀ)O + c(OOᵀ)²O, a few iterations converge the singular values toward 1); step along that orthogonalised matrix with an RMS-matched learning rate. The geometric meaning: the raw gradient concentrates its magnitude in the largest singular directions; orthogonalisation distributes it so every direction gets a balanced step — for an anisotropic loss surface, this is precisely the cure for slow-progress directions.',
    'The scaling findings that made it matter: (1) the gain survives — and grows — with scale (Kimi K2 / Moonlight experiments: ~2× sample efficiency vs AdamW on trillion-parameter MoE training); (2) Muon should be applied only to hidden 2D matrices; embeddings, LM heads and 1D parameters stay on AdamW/Lion — the hybrid-optimiser pattern is part of the recipe; (3) weight decay and update-RMS matching need re-tuning vs AdamW habits.',
  ],
  claims:
    '~2× FLOP efficiency vs AdamW at multi-billion scale (Kimi K2 technical report); consistent speedrun-level wins at small scale; open-source adoption across 2025 lab stacks. Sheet status: transcribed, source not reviewed (the reports are public).',
  limitations: [
    'Only for 2D hidden matrices — the hybrid recipe adds moving parts and needs careful LR transfer between optimisers.',
    'Newton–Schulz is approximate; the orthogonality error at few iterations is a tuned trade-off.',
    'Long-run stability at extreme scale has less accumulated track record than AdamW\'s.',
  ],
  program:
    'Optimiser sample efficiency is a direct lever on the compute budget of every run in this program — a 2× efficiency gain halves the cost of the value-pretraining phase. The lab races the update rules on an anisotropic surface where the mechanism is visible.',
  keyIdea:
    'Orthogonalise the momentum gradient before stepping (Newton–Schulz) — balanced, well-conditioned steps across singular directions instead of letting dominant directions monopolise the update.',
  lab: 'optimizer',
  diagram: 'optimizer-landscape',
  category: 'optimisation',
  prereqs: [],
  followUps: ['warmup-stable-decay-schedules-implicitly-regularize-sharpness', 'rank-adaptive-optimizer-states-for-memory-efficient-pretraining'],
})

registerNote('warmup-stable-decay-schedules-implicitly-regularize-sharpness', {
  tldr:
    'The WSD schedule — linear warmup, long constant-LR stable phase, short decay — replaces cosine with two practical advantages (stable-phase checkpoints are all usable; runs can extend without restarting) and an attributed theoretical story: the schedule acts as implicit regularisation of loss sharpness, with the decay phase relocating the iterate from high-curvature regions to flatter minima that correlate with better downstream behaviour.',
  context:
    'Cosine decay commits to a total-token budget at step zero; WSD decouples training length from schedule shape. The practical adoption (MiniCPM, DeepSeek lines, many 2024-25 runs) came from the checkpoint flexibility; the sharpness story is the theoretical justification this slot attributes.',
  mechanism: [
    'The sharpness dynamics: during the stable phase at constant LR, the iterate explores; the top Hessian eigenvalue (sharpness) climbs — the parameter trajectory rides along high-curvature directions that the LR allows. The decay phase reduces the step size sharply; gradient noise shrinks, and the iterate settles into a nearby minimum — empirically a flatter one, because the descent from a noisy high-sharpness point preferentially lands in wide basins (the same selection effect edge-of-stability analyses describe). The measurable signature: sharpness spikes during stable, drops through decay; downstream metrics improve disproportionately in the decay window.',
    'The practical consequences: (1) branchable training — any stable-phase checkpoint can be forked for a cheap decay-phase experiment (data mixture changes, domain stamping — the curriculum-annealing note); (2) the decay window is short, so its data cost is small relative to its influence; (3) the LR schedule becomes a curvature-control instrument rather than loss-curve cosmetics.',
  ],
  claims:
    'WSD matches or beats cosine at equal compute with branchable checkpoints; the sharpness trajectory is measurable and correlates with the decay-phase improvements. Sheet status: transcribed, source not reviewed.',
  limitations: [
    'The sharpness→generalisation link is correlational; interventions isolating it are rare.',
    'Decay too fast or too late loses the benefit; the schedule\'s sensitivity is a real hyperparameter burden.',
    'Constant-LR phases accumulate optimizer-state staleness that needs management.',
  ],
  program:
    'Schedule design is one of the few free levers on every training run in this program; the lab\'s schedule selector traces the sharpness curve live.',
  keyIdea:
    'Treat the LR schedule as a sharpness-control instrument: a long stable phase explores, a short decay relocates the iterate to flatter minima.',
  lab: 'optimizer',
  diagram: 'lr-schedule',
  category: 'optimisation',
  prereqs: ['muon-is-scalable-for-llm-training'],
  followUps: ['curriculum-annealing-data-ordering-effects-at-the-end-of-pretraining', 'a-unified-theory-of-learning-rate-warmup'],
})

registerNote('a-unified-theory-of-learning-rate-warmup', {
  tldr:
    'LR warmup is universal but theoretically scattered — the standard explanations (Adam\'s second-moment estimates are unreliable early; early gradients are unrepresentative; high early LR risks bad basins) coexist without a unifying account. The slot attributes a single theory that subsumes them and predicts required warmup length. The exact title is unconfirmed.',
  context:
    'Warmup is the one hyperparameter practice with the widest adoption and the thinnest theory. A principled account would convert a cargo-cult ritual into a predictable design rule — relevant to every short, tight decision-module run in this program.',
  mechanism: [
    'The candidate unification directions: (1) *preconditioner transient* — Adam\'s v_t needs ~1/(1−β₂) steps to reflect the true gradient scale; during that window the effective LR is wrong by orders of magnitude, and warmup masks the error; (2) *curvature transience* — early in training the iterate sits in a region whose sharpness is unrepresentative of the trajectory; warming up avoids the edge-of-stability explosion while sharpness information accumulates; (3) *direction quality* — early gradients dominated by embedding/top-layer mechanics (the loss-spike note\'s embedding-norm dynamics) are poor descent directions for the deeper structure; low LR buys time for the useful signal to dominate. A unified theory would identify which mechanism binds in which regime and derive warmup length from measurable quantities (β₂, sharpness, gradient statistics) rather than folklore.',
  ],
  claims:
    'The sheet attributes a unifying account of warmup. Unconfirmed title; the component mechanisms are each individually documented in the literature; the unification is the attributed contribution.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'The mechanisms may genuinely be regime-dependent — a single theory may be the wrong target.',
    'Warmup-length prescriptions must be validated across optimisers and architectures to count as theory.',
  ],
  program:
    'Compact decision-module runs are short and tight; over- or under-warming wastes the budget. The lab\'s warmup slider shows early-training stability vs warmup length.',
  keyIdea:
    'Warmup manages the transient where preconditioner statistics and early gradients are unreliable — a theory should predict its required length, not just justify it post hoc.',
  lab: 'optimizer',
  diagram: 'lr-schedule',
  category: 'optimisation',
  prereqs: ['muon-is-scalable-for-llm-training'],
  followUps: ['warmup-stable-decay-schedules-implicitly-regularize-sharpness', 'on-the-origin-of-loss-spikes-in-large-scale-pretraining-an-embedding-norm-perspective'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('rank-adaptive-optimizer-states-for-memory-efficient-pretraining', {
  tldr:
    'Adam-family optimisers carry two full-size state matrices per parameter — most of pretraining\'s memory cost. Rank-adaptive methods track optimizer state in a low-rank factorised subspace with the *rank chosen adaptively* per layer and phase: full-rank quality where gradients need it, low-rank compression where they do not. The exact title is unconfirmed.',
  context:
    'GaLore, LoRA-style gradient projection and Adafactor established low-rank optimizer states; the adaptive-rank question — how much rank does each layer actually need — is this slot\'s contribution, mirroring the SAE dictionary-size question in interpretability.',
  mechanism: [
    'The mechanism: project gradients (and momentum) onto a learned subspace Q_t (via SVD of accumulated gradient statistics, or randomised range finders) and keep optimizer state in the projected coordinates: state memory ∝ rank r instead of full dimension. The adaptive part: monitor the residual gradient energy outside Q_t; when it exceeds a threshold, grow r; when it stays low, shrink. The theory mirror: gradient streams of deep networks concentrate in low-dimensional subspaces that evolve slowly — the same empirical fact that makes LoRA work for *adaptation* works here for *optimisation state*.',
    'The design tensions: subspace switching costs (reprojection transients), the interaction with Muon-style orthogonalisation (orthogonalised updates already control the spectrum — do the two compose?), and the fidelity metric (state compression must preserve the *update direction*, not just the gradient norm).',
  ],
  claims:
    'The sheet attributes memory-efficient pretraining with adaptive rank. Unconfirmed title; the direction is anchored by GaLore, Adafactor and adaptive-rank experiments.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Subspace tracking adds compute per step that partially offsets the memory win on some hardware.',
    'Very low rank can silently misdirect long-horizon training — the failure is slow and hard to detect.',
  ],
  program:
    'Memory-efficient optimisation is what makes single-GPU decision-module training viable; the same subspace logic underlies LoRA. The lab\'s state-rank slider shows the memory/quality trade.',
  keyIdea:
    'Store optimizer state in an adaptively chosen low-rank subspace — compression where gradients allow, fidelity where they demand.',
  lab: 'optimizer',
  diagram: 'optimizer-landscape',
  category: 'optimisation',
  prereqs: ['lora-low-rank-adaptation-of-large-language-models'],
  followUps: ['muon-is-scalable-for-llm-training'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('on-the-origin-of-loss-spikes-in-large-scale-pretraining-an-embedding-norm-perspective', {
  tldr:
    'Loss spikes in large-scale pretraining traced to embedding-norm dynamics: input/output embedding norms grow over training, and crossing an instability threshold drives a transient logit/softmax blow-up — spikes as norm catastrophe rather than data glitch. Remedies follow: constrain or monitor embedding-norm growth and spikes become predictable. The exact title is unconfirmed.',
  context:
    'Frontier runs report loss spikes that can destroy weeks of compute; the folk explanations (bad data shards, numerical accidents) have never fully held up. This slot holds the mechanistic diagnosis — a single state variable whose monitoring converts spikes from mystery to maintenance item.',
  mechanism: [
    'The mechanism: embedding matrices\' norms grow steadily during training (weight-norm growth is generic under weight decay + Adam dynamics). The logit scale is the product of embedding norm and hidden-state norm; when the product crosses a threshold, softmax saturates, gradients through the softmax become extreme, and the loss spikes — after which norm dynamics and optimiser state reset partially, and the spike self-heals. The prediction that makes this a theory: spikes are predictable from the norm trajectory (a monitored variable), their magnitude scales with the norm overshoot, and constraining norm growth (normalisation layers, weight-decay tuning, QK-norm-style interventions) removes them.',
    'The monitoring discipline is the practical deliverable: instrument embedding norms (and their growth rate) as first-class training telemetry alongside loss; alarm on the growth rate, not the spike. This converts the operational runbook from reactive (restart from checkpoint) to preventive (constrain the norm).',
  ],
  claims:
    'The sheet attributes spike origin in embedding-norm growth. Unconfirmed title; the direction is consistent with published spike investigations (norm blow-ups, logit drift) in frontier-scale training reports.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Spikes are multi-causal — data shocks can trigger genuine distribution shifts that norm dynamics only amplify.',
    'The threshold is architecture- and precision-dependent (FP8 changes the instability boundary).',
  ],
  program:
    'Predictable failure modes make long training runs plannable — the operational precondition for the program\'s compact decision-module training. The lab\'s spike panel drives the norm past its threshold.',
  keyIdea:
    'Loss spikes originate in embedding-norm growth crossing an instability threshold — monitor the norm, constrain it, and spikes become predictable.',
  lab: 'optimizer',
  diagram: 'loss-spike',
  category: 'optimisation',
  prereqs: ['muon-is-scalable-for-llm-training'],
  followUps: ['gradient-tempering-for-stable-mixture-of-experts-pretraining-at-trillion-parameter-scale'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('the-hessian-trace-of-pretrained-transformers-is-nearly-constant-across-scale', {
  tldr:
    'A curvature-diagnostics claim: the Hessian trace (average curvature over random directions) of pretrained transformers is nearly constant across model scale, even though sharpness (the largest eigenvalue) is not — separating "how sharp is the typical direction" from "how sharp is the sharpest". The exact title is unconfirmed; the slot holds the scale-invariance diagnostic position.',
  context:
    'Sharpness scaling with width is established (and motivates LR scaling rules); the trace is the cheaper, more stable statistic — computable with a handful of Hutchinson Hessian-vector products, hence attractive as a training-time monitor.',
  mechanism: [
    'The measurement: Tr(H) = E[vᵀHv] over random v — estimated with a few HVPs per checkpoint. The claimed invariance: across width/depth/scale, the trace stays in a narrow band while λ_max grows — implying the *bulk* of curvature is scale-stable and only the extremal directions sharpen. The consequences: (1) trace-based diagnostics transfer across scale (a small-model monitor predicts large-model health); (2) loss spikes and instability live in the extremal spectrum, not the bulk — consistent with the edge-of-stability picture; (3) LR scaling rules should key on λ_max, while health monitors can key on the trace.',
  ],
  claims:
    'The sheet attributes near-constant Hessian trace across scale. Unconfirmed title; the direction connects Hutchinson-estimator curvature studies and sharpness-scaling results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Trace estimates are noisy in high dimensions; the invariance claim needs careful confidence intervals.',
    'The bulk-vs-extremal separation may be an artefact of normalisation layers\' spectral effects.',
  ],
  program:
    'Cheap curvature diagnostics let a small team monitor compact decision-module training health without frontier compute. The lab\'s sharpness trace is the toy version of the monitor.',
  keyIdea:
    'Average curvature (Hessian trace) is scale-invariant in pretrained transformers even as sharpness is not — a cheap, transferable training-health monitor.',
  lab: 'optimizer',
  diagram: 'loss-spike',
  category: 'optimisation',
  prereqs: ['muon-is-scalable-for-llm-training'],
  followUps: ['on-the-origin-of-loss-spikes-in-large-scale-pretraining-an-embedding-norm-perspective'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('learning-to-learn-by-gradient-descent-by-gradient-descent', {
  tldr:
    'The learned-optimiser paper: an LSTM observes an optimisee\'s gradient history and emits parameter updates, itself trained by gradient descent through unrolled optimisation episodes. The learned optimiser discovers update rules competitive with hand-designed ones on trained tasks — and reveals how much structure classical optimisers impose (momentum ≈ a learned EMA; Adam ≈ learned per-coordinate scaling).',
  context:
    'Andrychowicz et al. (2016) posed optimisation itself as a learning problem — a meta-level decision process whose action space is parameter updates. Historically it seeded the learned-optimiser / learned-schedule line (and, at scale, learned LR schedules), with the enduring caveat of domain-boundedness.',
  mechanism: [
    'The architecture: the optimiser LSTM maintains a hidden state per optimizee parameter (coordinate-wise, with preprocessing that compresses the gradient\'s scale — log|g| and sign), emits Δθ. Training: sample optimisation problems, unroll T steps of the LSTM-driven optimisation, differentiate the final loss through the unroll, update the LSTM. The discovered behaviour matches hand-designed structure where it exists (EMA-like momentum emerges; per-coordinate adaptivity emerges) and occasionally exceeds it on the trained family.',
    'The two classic caveats: (1) *domain-boundedness* — the optimiser is excellent on problems like its training distribution and can be arbitrarily bad off it (a meta-overfitting instance); (2) *state cost* — per-parameter LSTM state is heavier than Adam\'s two scalars, so deployment is selective. The intellectual payoff for this program is structural: it is a pure case study of a decision module whose action space is updates — credit assignment at the meta level, with the same variance/stability problems.',
  ],
  claims:
    'Learned optimisers matched or beat RMSprop/Adam on trained task families (quadratic functions, MNIST, CIFAR with transfer caveats); the analysis of what structure the LSTM rediscovers is the paper\'s lasting contribution. Reviewed source.',
  limitations: [
    'Poor off-distribution transfer — the learned optimiser is a specialist.',
    'Coordinate-wise design limits interactions between parameters.',
    'Unrolled training is expensive and unstable at long horizons.',
  ],
  program:
    'A learned optimiser is a decision module whose actions are updates — a pure meta-level credit-assignment case study. The lab trains the toy meta-optimiser against hand-designed rules.',
  keyIdea:
    'Cast optimisation as a learning problem: train an LSTM to map gradient history to updates, and let it reveal the structure of good update rules.',
  lab: 'optimizer',
  diagram: 'optimizer-landscape',
  category: 'optimisation',
  prereqs: [],
  followUps: ['muon-is-scalable-for-llm-training', 'scaling-laws-for-neural-language-models'],
})

registerNote('grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', {
  tldr:
    'The canonical delayed-generalisation result: small transformers on modular arithmetic first memorise the training set (train 100%, test chance) and sit there for millions of steps, then abruptly transition to perfect generalisation — driven by weight decay preferring a simple, structured (Fourier-circular) circuit over the memorisation circuit. Generalisation arrives as a phase transition in weight space, not a smooth curve.',
  context:
    'Power et al. (2022) named and measured the phenomenon; Nanda et al.\'s reverse-engineering then explained *why* — the network gradually shifts from a memorisation circuit to a clean circular-representation algorithm under weight decay\'s pressure toward low-norm solutions. Grokking became the canonical example of representation formation preceding behavioural change, and the cautionary tale for early stopping.',
  mechanism: [
    'The dynamics: with limited training data (e.g. 60% of (a+b) mod p pairs) and regularisation, gradient descent first finds the fast, high-capacity solution (memorise the seen pairs — lookup-like circuitry). This solution is expensive in norm; weight decay applies constant pressure toward cheaper solutions. The structured solution (represent numbers as angles on a circle; addition = rotation; read out with trigonometric identities) is low-norm and generalises — but it is *slower to find* because it requires coordinated representational change. For a long window both circuits coexist: behaviour is memorised, structure is forming. The transition fires when the structured circuit\'s output path takes over.',
    'The knobs that move the transition: weight decay (drives it — too much kills learning entirely, too little never arrives), data fraction (more data shortens the plateau), optimiser/LR schedules (decay-phase annealing often triggers the transition — the WSD connection), and scale. The delayed-generalisation family (this paper, second-order grokking, delayed generalisation in RLHF) shares the signature: behavioural plateau + internal restructuring + sudden transition.',
  ],
  claims:
    'Grokking demonstrated on modular arithmetic with small transformers; weight decay identified as the driver; later work reverse-engineered the Fourier/circular algorithm and showed interventionist proofs (removing the memorisation circuit accelerates generalisation). Reviewed source.',
  limitations: [
    'Clean demonstrations are on algorithmic tasks; natural-language analogues (delayed generalisation in RLHF) are noisier and less controlled.',
    'Practical relevance depends on regime: large-data training rarely sits in the memorisation regime at all.',
    'The transition\'s unpredictability from loss curves alone is the operational problem — internal probes are needed to see it coming.',
  ],
  program:
    'Delayed generalisation is a fundamental risk for decision modules trained on small data: a run may look converged while sitting in a memorising basin. The lab makes the transition directly observable — sweep weight decay and watch it arrive, move, or never.',
  keyIdea:
    'Generalisation can arrive long after memorisation as a phase transition, driven by regularisation preferring simple structured circuits over memorisation circuits.',
  lab: 'grokking',
  labFraming: 'Sweep weight decay and learning rate; watch the test-accuracy transition appear, move, or vanish.',
  diagram: 'grokking-curve',
  category: 'optimisation',
  prereqs: [],
  followUps: ['second-order-grokking-in-modular-arithmetic-transformers', 'delayed-generalization-in-reinforcement-learning-from-human-feedback', 'attention-heads-specialize-before-loss-plateaus-break'],
})

registerNote('second-order-grokking-in-modular-arithmetic-transformers', {
  tldr:
    'A two-stage generalisation dynamic: an initial grokking-like transition into a partial-structure regime, followed by a much later second transition into the fully algorithmic solution — with different signatures and different regularisation sensitivities at each stage. The exact title is unconfirmed; the slot generalises grokking from one transition to a cascade.',
  context:
    'If generalisation is a phase transition, the natural question is whether it is *one* transition. Second-order grokking claims cascaded ones — each reorganising the representation at a different abstraction level, with the first transition\'s "generalised" solution still partially memorisation-flavoured.',
  mechanism: [
    'The hypothesised structure: the first transition installs an intermediate representation (e.g. approximate circular structure that generalises to most but not all residues); behaviour looks grokked (test accuracy high) but internal analysis shows residual memorisation components. The second transition — much later, driven by continued weight-decay pressure — purges the residual lookup components and completes the algorithmic structure. The empirical signatures to look for: a second loss/accuracy discontinuity, changes in representation probes (Fourier content purity) without behavioural change, and different sensitivity to regularisation strength at the two stages.',
    'The general lesson is about *stopping rules and patience*: behavioural metrics saturate before representational completion, so "converged" runs may still be mid-transition — the same lesson the attention-head-specialisation note draws about plateaus.',
  ],
  claims:
    'The sheet attributes cascaded generalisation transitions in modular-arithmetic transformers. Unconfirmed title; the direction is consistent with multi-plateau loss curves and progressive-simplification analyses in the grokking literature.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Second transitions may be artefacts of specific training setups (LR schedules, data fractions).',
    'Operational significance depends on whether real training runs (not toy arithmetic) show the cascade.',
  ],
  program:
    'Multi-stage generalisation means training-time patience and regularisation scheduling matter more than single-metric early stopping suggests. The lab\'s extended runs can display two-plateau curves.',
  keyIdea:
    'Generalisation can cascade: a first transition into partial structure, then a later transition into the fully algorithmic solution — with distinct mechanisms per stage.',
  lab: 'grokking',
  diagram: 'grokking-curve',
  category: 'optimisation',
  prereqs: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets'],
  followUps: ['attention-heads-specialize-before-loss-plateaus-break'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('delayed-generalization-in-reinforcement-learning-from-human-feedback', {
  tldr:
    'The grokking signature in RLHF: policies first fit the preference training distribution (memorising label patterns), plateau, and only later transition to behaviour that generalises to unseen prompts — governed by KL regularisation, data diversity and training duration rather than visible training-reward improvement. Stop at the plateau and you keep the memoriser. The exact title is unconfirmed.',
  context:
    'RLHF runs are usually stopped when training reward plateaus. If generalisation arrives after the plateau (the grokking pattern), standard stopping keeps the wrong policy — an operational claim with direct pipeline consequences.',
  mechanism: [
    'The mechanism translated to the RL setting: the policy first overfits the preference pairs (label-memorising features: surface style, length, position cues that correlate with the training labels); training reward saturates because the training prompts are satisfied. Continued training under KL pressure reorganises the policy toward features that generalise (content-level quality signals) — a transition invisible in training reward but visible in held-out preference accuracy and downstream evaluations. The knobs: KL strength (too tight freezes at memorisation; too loose allows hacking), preference-data diversity (diverse comparisons shorten the plateau), and duration (the transition needs steps past the plateau).',
    'The measurement discipline: evaluate held-out preference agreement *throughout* the run, not at the end — the analogous advice to probing internal structure mid-plateau in the grokking literature.',
  ],
  claims:
    'The sheet attributes delayed generalisation in RLHF. Unconfirmed title; the direction is consistent with grokking-style results in RL settings and with documented late improvements in RLHF training.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'RLHF reward curves are noisy; distinguishing plateau-plus-transition from slow improvement requires careful statistics.',
    'Continued training past the plateau risks reward hacking — patience has a competing cost.',
  ],
  program:
    'Evaluation timing is part of decision-module training design: probe held-out behaviour throughout. The grokking lab\'s delayed-transition dynamics demonstrate the phenomenon.',
  keyIdea:
    'RLHF policy quality can jump after training reward has plateaued — stop too early and you keep the memoriser, not the generaliser.',
  lab: 'grokking',
  diagram: 'grokking-curve',
  category: 'optimisation',
  prereqs: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', 'training-language-models-to-follow-instructions-with-human-feedback'],
  followUps: ['reward-hacking-scales-predictably-with-policy-size'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('on-the-identifiability-of-sparse-autoencoder-features', {
  tldr:
    'An identifiability analysis for sparse autoencoders: SAE decompositions are underdetermined — many sparse codes reconstruct the same activations — so which properties of the "true" features can be recovered from activation statistics alone, and which are training artefacts (seed, dictionary size, sparsity coefficient)? The exact title is unconfirmed; the slot holds the measurement-theory foundation for SAE interpretability.',
  context:
    'SAEs (Following Anthropic\'s sparse-dictionary-learning line) decompose activations into sparse, hopefully-interpretable features; they are now the standard microscope. But without identifiability analysis, "the feature the SAE found" may be an artefact of training variance — the difference between measurement and anecdote.',
  mechanism: [
    'The statistical structure of the problem: reconstruction of activations X ≈ D·a with sparse a is a matrix factorisation with sparsity — known to be non-identifiable in general (dictionary learning\'s classical result): rotations of the dictionary plus compensating codes reconstruct equally well. Identifiability returns only under additional assumptions: statistical properties of true features (near-orthogonality via superposition theory, specific sparsity distributions), ground-truth anchors (known features from targeted interventions), or agreement across training conditions (stability across seeds/sizes as a proxy).',
    'The practical protocol this implies: report SAE features with stability metadata — variance across seeds, sensitivity to sparsity coefficient, agreement with intervention-verified ground truth. The atlas\'s SAE lab implements exactly this: train multiple SAEs on identical synthetic activations with known ground-truth features and measure recovery consistency — the toy version of the identifiability audit any serious SAE claim needs.',
  ],
  claims:
    'The sheet attributes an identifiability analysis for SAE features. Unconfirmed title; the direction follows classical dictionary-learning identifiability results and the SAE-reproducibility discussions in the interpretability community.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Identifiability under realistic (correlated, non-random) activation distributions is largely open.',
    'Stability is a proxy, not a proof — stable-but-wrong decompositions are possible.',
  ],
  program:
    'A world model\'s latent state must be auditable; identifiability determines whether that audit is trustworthy. The lab\'s multi-seed SAE panel is the demonstration.',
  keyIdea:
    'SAE decompositions are underdetermined — identifiability analysis determines which feature properties are recoverable from activations alone and which are training artefacts.',
  lab: 'sae',
  labFraming: 'Run SAEs with different seeds on the same superposed activations; compare recovered dictionaries against ground truth.',
  diagram: 'sae-unmix',
  category: 'interpretability',
  prereqs: ['the-superposition-bottleneck-in-sparse-autoencoder-features'],
  followUps: ['the-superposition-bottleneck-in-sparse-autoencoder-features', 'cross-architecture-transfer-of-steering-vectors-via-anchor-alignment'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('the-superposition-bottleneck-in-sparse-autoencoder-features', {
  tldr:
    'Superposition — networks representing more features than dimensions via near-orthogonal combinations — is what SAEs exist to un-mix; but SAEs face a bottleneck: finite dictionary size and sparsity pressure limit how much superposed structure can be recovered, with the failure showing up as impure atoms, feature splitting, or absorbed noise. The exact title is unconfirmed.',
  context:
    'Elhage et al.\'s superposition hypothesis (2022) explains how networks store more features than neurons; Toy Models established the geometry. SAEs are the practical un-mixing tool; their recovery limits are this slot\'s subject — the quantitative version of "how much of the true feature structure can a dictionary of size m recover".',
  mechanism: [
    'The bottleneck mechanism: with F true features superposed in D dimensions, recovery requires the dictionary to represent each feature direction distinctly. When dict m < F (or sparsity pressure is too strong), the SAE must merge features (impure atoms responding to several true features), split them (multiple atoms per true feature, each partial — raising sparsity), or absorb interference as noise. The recovery frontier as a function of (m, λ, data distribution) is the measurable object; the qualitative shape from toy studies: recovery is good while m comfortably exceeds the "effective feature count" and degrades smoothly until a sharp collapse when interference dominates.',
    'The operational consequence for interpretability practice: dictionary size sweeps are mandatory, and "the SAE found a feature" claims need the sweep\'s context — a feature present at m=65k but absent at m=16k is a different object than one stable across sizes.',
  ],
  claims:
    'The sheet attributes a bottleneck characterisation for SAE feature recovery. Unconfirmed title; the direction is anchored by Toy Models of Superposition and the SAE scaling literature (recovery vs dictionary size curves).',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Recovery metrics (purity, cosine to ground truth) are defined against synthetic ground truth; real activations lack it.',
    'Superposition geometry in real networks may differ qualitatively from the toy uniform-overlap model.',
  ],
  program:
    'Latent-state interpretability depends on un-mixing; the bottleneck\'s shape tells you when a decoded latent can be trusted. The lab\'s dictionary-size sweep traces the recovery curve against known features.',
  keyIdea:
    'SAE recovery of superposed features is bottleneck-limited: dictionary size and sparsity pressure determine how much of the true feature structure can be un-mixed.',
  lab: 'sae',
  labFraming: 'Sweep dictionary size and L1 sparsity; watch feature purity rise and the interference floor appear.',
  diagram: 'sae-unmix',
  category: 'interpretability',
  prereqs: ['on-the-identifiability-of-sparse-autoencoder-features'],
  followUps: ['on-the-identifiability-of-sparse-autoencoder-features', 'activation-sparsity-as-a-pruning-signal-in-gated-linear-units'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('cross-architecture-transfer-of-steering-vectors-via-anchor-alignment', {
  tldr:
    'Steering vectors — directions added to activations to elicit or suppress behaviour — are usually model-specific. The attributed idea: transfer steering across architectures via anchor alignment — correspondences between representation spaces found through shared anchor concepts — then map the steering vector through. Success would be evidence that functional feature directions are architecture-independent. The exact title is unconfirmed.',
  context:
    'Representation-steering (activation engineering) works within one model; the cross-architecture question is the strong version of interpretability\'s universality hypothesis: do different models trained on similar data learn the same features, arranged differently?',
  mechanism: [
    'The procedure: (1) extract a steering vector v_A in model A for a behaviour (from contrastive activation pairs); (2) find anchors — concepts both models represent (measured by behavioural probes or by matching decoders); (3) fit a mapping between representation spaces anchored on those correspondences (linear, or per-anchor local affine); (4) map v_A → v_B and test whether applying v_B steers the same behaviour in B. Success criteria: behavioural effect transfer with control vectors not transferring (specificity), and effect-strength correlation across behaviours.',
    'The stakes: success supports the universality program (features are somewhat architecture-independent, which would make interpretability findings portable and safety properties transferable); failure is equally informative (features are idiosyncratic, and per-model auditing is unavoidable). The failure modes to control for: anchors that are superficial (both models encode "the token appears") rather than functional, and steering via generic directions (any large perturbation shifts behaviour).',
  ],
  claims:
    'The sheet attributes cross-architecture steering transfer via anchor alignment. Unconfirmed title; the direction is anchored by universality-hypothesis research and cross-model representation-mapping studies.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Anchor quality is the whole game; superficial anchors produce positive-looking results that fail on functional probes.',
    'Even successful transfer may be shallow (global style steering) rather than feature-level.',
  ],
  program:
    'Cross-architecture steering would let an audited small model\'s safety-relevant structure inform a larger black-box policy — a decision-module safety mechanism. The lab\'s anchor-alignment panel demonstrates the mapping and its failure modes.',
  keyIdea:
    'Map steering vectors across architectures through anchor-concept correspondences — a live test of whether feature directions survive architecture changes.',
  lab: 'sae',
  diagram: 'steering',
  category: 'interpretability',
  prereqs: ['on-the-identifiability-of-sparse-autoencoder-features'],
  followUps: ['shallow-alignment-is-recoverable-from-base-model-logits'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('activation-sparsity-as-a-pruning-signal-in-gated-linear-units', {
  tldr:
    'GLU-gated networks have naturally sparse activations; the attributed idea: use measured activation sparsity directly as the pruning signal — units almost always inactive for an input distribution can be structurally removed with minimal quality loss, yielding compact inference without post-training pruning searches. The exact title is unconfirmed.',
  context:
    'Structured pruning needs a saliency criterion; the standard ones (weight magnitude, gradient sensitivity) require calibration runs. GLU gates make the criterion free: the gate already decides per token which hidden units compute — the activation statistics *are* the importance measure.',
  mechanism: [
    'The mechanism: in SwiGLU-style FFNs, output = W_down·(SiLU(W_gate·x) ⊙ W_up·x); the gate value silences units per token. Measured over a representative corpus, per-unit gate-open rates give an importance distribution; units with near-zero open rates across the deployment distribution contribute marginally and can be removed (with the usual structured-pruning care: remove matched rows/columns of the paired matrices). The distribution-shift caveat is essential: open rates are corpus-dependent, and pruning on one domain can silently break another.',
    'The connection to the conditional-computation family: this is MoE-like routing decided by measurement rather than by a learned router — the gate is the router, and sparsity statistics are its load report. The same statistics also feed the interpretability picture (which units are doing what for which inputs).',
  ],
  claims:
    'The sheet attributes sparsity-driven pruning in GLUs. Unconfirmed title; the direction is consistent with activation-sparsity analyses of LFFs/ReLU-FFNs and structured-pruning results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Corpus-dependence of the pruning signal — distribution shift invalidates the statistics.',
    'SiLU gates are soft (rarely exactly zero); thresholding introduces discretisation error the raw statistics hide.',
  ],
  program:
    'Compact inference is the deployment constraint of the whole program; sparsity-as-signal is the cheapest available pruning metric. The lab\'s sparsity panel measures gate statistics on synthetic data.',
  keyIdea:
    'GLU gates make activations naturally sparse; measure the sparsity and prune what is consistently silent — the statistics are the pruning criterion.',
  lab: 'sae',
  diagram: 'adaptive-route',
  category: 'sparse-compute',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['the-superposition-bottleneck-in-sparse-autoencoder-features'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('tokenizer-drift-how-vocabulary-overlap-shapes-cross-lingual-transfer', {
  tldr:
    'Cross-lingual transfer is partly decided at tokenization time: languages whose subword inventory overlaps heavily with the training-dominant language transfer well; languages with divergent token distributions fragment into long, rare sequences the model handles poorly. The slot attributes a quantification of this drift — fertility (tokens/word) and overlap across language pairs versus transfer performance. The exact title is unconfirmed.',
  context:
    'Multilingual tokenizers allocate a fixed vocabulary budget across languages; the allocation is made before any model training and shapes everything after. This slot holds the analysis connecting allocation to transfer — the encoding-level explanation for capability gaps that look like model failures.',
  mechanism: [
    'The mechanism: subword vocabulary is learned (by BPE/unigram frequency) on a corpus whose language mix is a design decision. Languages under-represented in that mix receive fragmented tokenisation — high fertility (many tokens per word), rare token sequences that pretraining sees seldom. The consequence chain: higher fertility → longer sequences for the same content → dilution of attention and higher compute, plus rare-token embeddings that are poorly trained. Transfer performance then correlates with vocabulary overlap even when model capacity is identical — the "drift" is in the encoding, not the model.',
    'The design levers: vocabulary construction (shared subword inventory as a deliberate resource allocation), fertility-aware evaluation (report tokens/word per language as a first-class metric), and post-hoc remedies (vocabulary extension, tokenizer adaptation — costly and imperfect).',
  ],
  claims:
    'The sheet attributes tokenizer-drift analysis of cross-lingual transfer. Unconfirmed title; the direction is anchored by multilingual tokenizer analyses and fertility-performance correlations in the literature.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Fertility is one factor among several (data quantity, script, morphology) — attributing transfer gaps to tokenization alone overclaims.',
    'Vocabulary redesign is disruptive: pretrained checkpoints are tokenizer-locked.',
  ],
  program:
    'The observation encoding of a decision module inherits tokenizer pathologies; the lab\'s overlap slider shows fertility divergence directly.',
  keyIdea:
    'Cross-lingual transfer is partially determined at tokenization time — vocabulary overlap controls how efficiently each language maps into the token space.',
  lab: 'tokenizer',
  labFraming: 'Adjust vocabulary overlap and watch fertility diverge between the two toy languages.',
  diagram: 'tokenizer-split',
  category: 'data-tokenisation',
  prereqs: [],
  followUps: ['the-long-tail-of-tokenization-errors-in-arithmetic-reasoning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('the-long-tail-of-tokenization-errors-in-arithmetic-reasoning', {
  tldr:
    'A diagnostics paper-slot: a significant share of arithmetic failure in LLMs is tokenization artifact — numbers split into multi-digit tokens misaligned with place value, with the rare token sequences (the long tail) producing most hard errors. The attributed contribution: an error taxonomy linking tokenization patterns to failure classes, plus evaluation of fixes (digit-level tokenization, boundary-aware training). The exact title is unconfirmed.',
  context:
    'Arithmetic has been the standard exhibit of LLM brittleness; the tokenization contribution to that brittleness is measurable and fixable — which makes it the cleanest demonstration that "reasoning failure" and "encoding failure" must be diagnosed separately.',
  mechanism: [
    'The error classes: (1) *boundary-crossing carries* — a carry propagating across a token boundary (where "247"+"381" are 3-digit tokens, the carry from the ones digit crosses into the token the model treats as an atomic unit); (2) *non-uniform splits* — numbers tokenised inconsistently across the corpus ("19" one token here, "1"+"9" there); (3) *rare multi-digit tokens* — the long tail of number tokens that appear seldom, with poorly-trained embeddings. Each class predicts a specific error pattern; the taxonomy\'s value is converting anecdotal failure into diagnosable classes with targeted fixes (digit-level tokenization removes class 1 and 2 at a fertility cost).',
    'The broader lesson for decision modules: action scoring over numeric quantities inherits encoding artifacts; any program measuring "action accuracy" must first verify the encoding is not the bottleneck — the atlas\'s evaluation plan separates encoding diagnostics from decision metrics for exactly this reason.',
  ],
  claims:
    'The sheet attributes a tokenization-error taxonomy for arithmetic. Unconfirmed title; the direction is anchored by digit-tokenization studies (Llama 3\'s digit-splitting change is the industrial adoption of the fix).',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Digit-level tokenization costs sequence length (fertility) and interacts with other numeric formats (dates, decimals).',
    'Error attribution is correlational without intervention experiments (retrain with modified tokenization and compare).',
  ],
  program:
    'The lab reproduces boundary-crossing carry errors under different digit splits — the minimal demonstration that encoding, not reasoning, can be the bottleneck.',
  keyIdea:
    'A significant share of arithmetic reasoning errors are tokenization errors — diagnose the encoder before blaming the reasoner.',
  lab: 'tokenizer',
  labFraming: 'Switch digit-split granularity and watch boundary-crossing carry errors move.',
  diagram: 'tokenizer-split',
  category: 'data-tokenisation',
  prereqs: ['tokenizer-drift-how-vocabulary-overlap-shapes-cross-lingual-transfer'],
  followUps: ['tokenizer-drift-how-vocabulary-overlap-shapes-cross-lingual-transfer'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('scaling-laws-for-neural-language-models', {
  tldr:
    'The paper that turned compute planning into calculation: cross-entropy loss falls as smooth power laws in model size, data and compute over many orders of magnitude, with each parameter\'s exponent fixed and the dependencies coupled. The original prescription (grow parameters faster than data) was later revised by Chinchilla toward more tokens per parameter — but the framework\'s power is permanent: budget allocation becomes an optimisation problem with a predictable optimum.',
  context:
    'Kaplan et al. (2020) gave the scaling hypothesis its quantitative form. Every frontier run since has been planned against (and progressively refined) these curves — Chinchilla\'s data-heavy correction (2022), data-quality and repeated-data modifications, and the compute-optimal-inference analyses. The laws\' enduring value is the *methodology*: fit on cheap runs, extrapolate, verify.',
  mechanism: [
    'The functional form: L(N, D) = E + A/N^α + B/D^β with α≈0.34, β≈0.28 (Kaplan parameterisation), plus the compute frontier C ≈ 6ND for training FLOPs. Three consequences define the practice: (1) *irreducibility* — loss depends on both N and D with no substitution; starving either wastes the other; (2) *allocation* — for fixed C, maximising N^α·D^β-type progress gives a specific N:D ratio (Kaplan said parameters-heavy; Chinchilla\'s re-fit with more careful LR/epoch handling said ~20 tokens/parameter — the empirical correction that reshaped training); (3) *extrapolation* — small-model fits predict large-model loss, which is the predictable-scaling workflow GPT-4 operationalised.',
    'The limits where the laws bend: data quality and composition (repeated epochs change the D-dependence), emergent downstream metrics (loss is smooth; task accuracy can jump), and inference-time compute (the training-compute frontier is not the only frontier — the overthinking/k1.5 line adds inference FLOPs to the plan).',
  ],
  claims:
    'Power-law fits across >6 orders of magnitude of compute; optimal allocation prescriptions; sample-efficiency and architecture-independence observations (within the transformer family). Reviewed-adjacent classic, heavily replicated with refinements.',
  limitations: [
    'The original parameter-data ratio prescription was substantially revised — the functional form survives, the constants move.',
    'Data-quality effects break the clean D-dependence.',
    'Downstream capability is not loss — emergent task metrics need their own treatment.',
  ],
  program:
    'The compute-planning question — what should a compact decision module cost to train — is answered by these laws first and corrected by Chinchilla-style analysis. The lab implements the allocation sweep directly.',
  keyIdea:
    'Loss follows power laws in parameters, data and compute — training-budget allocation becomes an optimisation problem with a predictable optimum.',
  lab: 'scaling',
  labFraming: 'Fix the compute budget, sweep tokens-per-parameter, and find the allocation optimum.',
  diagram: 'scaling-curve',
  category: 'optimisation',
  prereqs: [],
  followUps: ['gradient-noise-scale-predicts-emergent-capabilities', 'gpt-4-technical-report'],
})

registerNote('gradient-noise-scale-predicts-emergent-capabilities', {
  tldr:
    'A diagnostics paper-slot: the gradient noise scale — the critical batch size above which more batching wastes compute (McCandlish et al.) — appears to also forecast *emergent capabilities*: tasks whose performance jumps at certain scales show corresponding structure in gradient-noise statistics during training. The exact title is unconfirmed.',
  context:
    'Emergent capabilities are usually measured, not predicted; if a training-time statistic forecast them, capability emergence becomes plannable — the difference between "capabilities appear unpredictably" and "the diagnostics said so 40B tokens earlier".',
  mechanism: [
    'The noise scale B_noise: the ratio of gradient-variance trace to squared gradient norm — the batch size at which gradient noise stops averaging out. It grows as training progresses and the loss landscape\'s informative directions sharpen. The attributed extension connects it to emergence: tasks requiring precision in a direction whose gradient signal is weak/noisy only become learnable when the noise scale (and the accompanying effective precision) crosses a threshold — so the noise-scale trajectory is a leading indicator of which precision-demanding capabilities will switch on.',
    'The connection to the batch-size literature is exact: B_noise sets the compute-optimal batch (don\'t batch past it); the emergence connection is the speculative half — it requires that task metrics\' discontinuities align with measurable optimisation statistics, which is plausible for precision-limited tasks and unproven generally.',
  ],
  claims:
    'The sheet attributes emergence prediction from gradient noise scale. Unconfirmed title; the noise-scale half is established (McCandlish et al.); the emergence-forecasting half is the attributed extension.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Emergence is metric-dependent — some "jumps" are artefacts of discontinuous metrics (per-token string match) rather than capability.',
    'The forecast would be task-family-specific; a general predictor is a much stronger claim.',
  ],
  program:
    'Forecasting capability emergence from cheap diagnostics would transform compute planning for decision-module training. The lab plots the noise-scale curve alongside task metrics.',
  keyIdea:
    'A measurable optimisation statistic — the gradient noise scale — sets the critical batch size and appears to forecast which capabilities will emerge and when.',
  lab: 'scaling',
  diagram: 'scaling-curve',
  category: 'optimisation',
  prereqs: ['scaling-laws-for-neural-language-models'],
  followUps: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('lora-low-rank-adaptation-of-large-language-models', {
  tldr:
    'LoRA freezes pretrained weights and learns the adaptation as a low-rank delta ΔW = BA with r ≪ d — a few million parameters instead of billions. The insight is that adaptation updates concentrate in a low-dimensional subspace (intrinsic dimensionality), so the delta trains, stores and composes cheaply; at merge time BA adds back into W with no inference latency. It made fine-tuning large models broadly accessible and is the standard mechanism by which a frozen encoder gains decision heads.',
  context:
    'Hu et al. (2021) built on intrinsic-dimension and adapter results: fine-tuning updates live in low-rank subspaces. LoRA\'s specific wins — no inference latency (mergeable), composable adapters, target-module selectivity (attention W_q/W_v first) — made it the default PEFT method, with QLoRA extending it to 4-bit base weights.',
  mechanism: [
    'The design: for a weight W₀, learn ΔW = B·A with A ∈ R^{r×k} (initialised small/random), B ∈ R^{d×r} (zero) so ΔW = 0 at start; scale the update by α/r; apply only to selected modules. The rank r is the capacity dial — task complexity and interference both grow as r falls; the empirical surprise is how small r can be (8-64) for substantial adaptation. Training cost drops because gradients flow only through A, B — optimiser state shrinks proportionally.',
    'The composition property: multiple adapters on one base can be hot-swapped (serving) or added (task arithmetic — the weight-space note in this atlas). The limits: rank bounds expressible adaptation; very different tasks need re-initialisation; and the "intrinsic dimension" premise can fail for large distribution shifts, where higher rank or full fine-tuning wins.',
  ],
  claims:
    'GPT-3 175B fine-tunable on a single GPU with no perplexity degradation across GLUE/E2E/SQL tasks at r=4-64; became the standard PEFT substrate. Reviewed-adjacent: universally replicated.',
  limitations: [
    'Rank bounds adaptation capacity for large shifts.',
    'Adapter interference when composing many tasks.',
    'Target-module choice matters and is mostly empirical.',
  ],
  program:
    'The sheet\'s prototype — frozen compact encoder + small heads — is LoRA-shaped: frozen representation, low-rank decision-specific delta. The lab\'s adapter panel sweeps rank against task fit and interference.',
  keyIdea:
    'Adaptation updates live in a low-rank subspace: learn ΔW = BA with tiny rank instead of updating billions of frozen parameters.',
  lab: 'distillation',
  labFraming: 'The adapter panel trains a low-rank delta on a frozen teacher representation — sweep rank r against fit and interference.',
  diagram: 'task-vector',
  category: 'optimisation',
  prereqs: [],
  followUps: ['weight-space-arithmetic-for-zero-shot-skill-composition', 'rank-adaptive-optimizer-states-for-memory-efficient-pretraining'],
})

registerNote('recursive-self-distillation-improves-reasoning-in-large-language-models', {
  tldr:
    'Self-distillation loops a model\'s outputs back into its training: generate, filter (verification or selection), train on the kept outputs — repeated. The attributed claim: with verification filtering, recursion *improves* reasoning; without it, recursive training on unfiltered self-outputs collapses. The exact title is unconfirmed; the slot holds the stability-condition question for self-improvement loops.',
  context:
    'Between RL and self-play: the "reward" is inherited from the selection rule, and the update is imitation of a filtered self. The literature (self-rewarding LMs, R1\'s rejection-sampled SFT stage, self-improvement loops) makes this pattern mainstream; the open question is exactly which filters keep the loop from degrading.',
  mechanism: [
    'The loop\'s stability condition: each round\'s training distribution must contain information the model did not already fully exploit — i.e., the filter must be correlated with correctness (verification) or with quality the model cannot self-assess. Without that, the model trains on its own samples, which is a fixed point: it reinforces its existing mode structure, sharpening the distribution (entropy collapse) and amplifying errors (error compounding). With verification, each round imports ground-truth information — the loop becomes a form of iterative hard-example mining plus self-consolidation, and the model\'s pass@1 rises toward its pass@k.',
    'The quantitative frame: each round moves the policy toward the conditional distribution given the filter\'s acceptance. If acceptance is exact verification, the fixed point is "always output a verifiable-correct solution" — bounded improvement up to the verifier\'s coverage. If acceptance is self-judged, the fixed point is degenerate. The design lesson: recursion quality = filter quality; the filter is the objective.',
  ],
  claims:
    'The sheet attributes reasoning improvement via recursive self-distillation. Unconfirmed title; the direction is anchored by self-improvement and rejection-sampling results (R1\'s stage-3 SFT is exactly this loop with verification).',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Verifier coverage bounds improvement; beyond it the loop stalls or drifts.',
    'Each round costs full-generation compute; the efficiency vs simple RLVR is unmeasured.',
  ],
  program:
    'Recursive self-improvement is the long-run training loop for a decision module after human data is exhausted; the filter-quality-is-objective-quality lesson is the program\'s central stability constraint. The lab\'s verification toggle demonstrates collapse vs improvement.',
  keyIdea:
    'Iterate generate → filter → train on your own filtered outputs — self-improvement whose stability equals the filter\'s correlation with correctness.',
  lab: 'distillation',
  labFraming: 'Run distillation rounds with the verification filter on and off; watch improvement vs collapse.',
  diagram: 'distill-loop',
  category: 'value-credit',
  prereqs: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['reverse-curriculum-distillation-for-small-reasoning-models', 'synthetic-preference-data-collapses-reward-model-diversity'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('reverse-curriculum-distillation-for-small-reasoning-models', {
  tldr:
    'A distillation schedule for capacity-limited students: start from near-complete reasoning traces (heavy scaffolding) and progressively back off toward harder, less-scaffolded problems — the reverse of easy-to-hard curricula. The student first learns the decisive last steps under scaffolding, then reconstructs earlier stages itself as support is withdrawn. The exact title is unconfirmed.',
  context:
    'Small students fail when asked to reproduce full chains from scratch; the standard fix (easier problems first) has a flaw — the easy problems may have different structure. Reverse curricula keep the *target problem* fixed and vary the *scaffolding*, so the student always trains on the target task\'s structure.',
  mechanism: [
    'The mechanism: from a teacher solution, mask/remove the first k steps and give the student (problem + remaining steps); train it to produce the answer (and optionally the missing steps). Start with k small (mostly given), increase k as competence grows. The student\'s learning signal is always "complete the reasoning from this state" — step-local skills first, integration last. This is the reasoning analogue of DAgger-style guided policy learning and of backward-chaining in classical planning.',
    'The capacity argument: small students have limited working-memory-equivalent (attention depth over the trace); asking for full-chain generation from scratch exceeds it, while step-local completion fits and builds the components the full chain needs. The schedule\'s failure mode: withdrawal too fast reintroduces the original failure; too slow wastes compute on trivial completions.',
  ],
  claims:
    'The sheet attributes compact decision distillation via reverse curricula. Unconfirmed title; the direction is anchored by curriculum and scaffolded-distillation results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Scaffold withdrawal scheduling is a delicate hyperparameter with task-specific behaviour.',
    'Trained-on-scaffolds models may over-rely on given context at inference if the withdrawal is incomplete.',
  ],
  program:
    'Compact decision modules are exactly the "small student" case; reverse curricula are one of the few distillation schedules designed for their capacity limits. The lab\'s scaffold-withdrawal slider shows pass rates.',
  keyIdea:
    'Teach the hardest (last) steps first under scaffolding, then withdraw the scaffolding backwards — a curriculum matched to small students\' capacity.',
  lab: 'distillation',
  diagram: 'distill-loop',
  category: 'value-credit',
  prereqs: ['recursive-self-distillation-improves-reasoning-in-large-language-models', 'lora-low-rank-adaptation-of-large-language-models'],
  followUps: ['recursive-self-distillation-improves-reasoning-in-large-language-models'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('weight-space-arithmetic-for-zero-shot-skill-composition', {
  tldr:
    'Task arithmetic as skill composition: fine-tuning deltas behave like vectors — adding a task\'s delta (W_ft − W_base) to a base model imparts the task, subtracting removes it, combining composes skills — extended to zero-shot composition of skill combinations never trained. The exact title is unconfirmed; the slot holds the composition/interference analysis.',
  context:
    'Ilharco et al.\'s task arithmetic (2023) established add/subtract; multi-task composition with interference management (TIES-merging, DARE) is the follow-on engineering. This slot frames the capability in the decision-module context: a skill library as weight deltas, composed at load time.',
  mechanism: [
    'Why it works at all: fine-tuning from a shared base makes deltas approximately linear in the well-behaved regime — each delta lives largely in the subspace the task needs, and addition superposes them the way linear systems superpose signals. It fails when deltas overlap destructively: same directions used with opposite signs (sign conflicts, handled by TIES\'s majority-sign trimming), or shared capacity that must arbitrate between tasks (handled by weighting, or by disjoint-rank LoRA adapters which make the subspaces disjoint by construction).',
    'The decision-module framing: skills as deltas give an agent a *composable capability store* — compose at load time for a task, subtract afterwards; the failure diagnostics (interference, order-dependence) are measurable per pair, so a skill library can maintain a compatibility graph. LoRA\'s low-rank structure makes the library cheap: each skill is a few MB, not a full model.',
  ],
  claims:
    'The sheet attributes zero-shot skill composition via weight arithmetic. Unconfirmed title; the direction is anchored by task arithmetic, TIES/DARE merging, and adapter-composition results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Composition quality degrades with the number of combined skills; interference grows combinatorially.',
    'The linear-superposition premise weakens with distribution shift between tasks.',
  ],
  program:
    'Compositional skill libraries are a deployment strategy for compact decision modules: store per-skill deltas, compose at load time. The lab\'s task-vector panel shows composition succeeding and failing.',
  keyIdea:
    'Fine-tuning deltas are vectors in weight space: add, subtract and combine them to compose skills zero-shot — no training on the target task.',
  lab: 'distillation',
  labFraming: 'Add, subtract and weighted-compose two skill deltas on the toy tasks; watch where interference bites.',
  diagram: 'task-vector',
  category: 'optimisation',
  prereqs: ['lora-low-rank-adaptation-of-large-language-models'],
  followUps: ['lora-low-rank-adaptation-of-large-language-models'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})
