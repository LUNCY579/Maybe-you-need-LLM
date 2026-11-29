import { registerNote } from '../data/papers'

// Categories: Sparse & Conditional Computation; Foundations; Multimodal;
// Optimisation (schedule papers) — full research notes.

registerNote('deep-residual-learning-for-image-recognition', {
  tldr:
    'ResNet solved the degradation that blocked deep networks — beyond ~20 plain layers, training got *worse*, not from overfitting but from optimisation failure — with the identity shortcut: each block learns a residual F(x) added to its input, so blocks refine a shared stream instead of re-representing it. 100+ layer networks trained smoothly and won ImageNet 2015; the residual stream became the organising abstraction of deep architectures and of this atlas\'s interpretability framing.',
  context:
    'In 2015 the paradox was clear: deeper plain networks underperformed shallower ones even on training error. He et al.\'s move was to make identity the default — if a block is useless it can learn the zero map, never worse than skipping. The 152-layer ImageNet win and COCO detection sweep settled the question; the conceptual legacy (residual stream) outlived the architecture.',
  mechanism: [
    'The block: y = x + F(x), where F is a small conv stack, usually with a bottleneck (1×1 → 3×3 → 1×1) for economy. Two properties carry the result. Optimisation: gradients flow to early layers through the additive identity unattenuated — the loss surface w.r.t. early parameters no longer contains the product of many layer Jacobians. Representation: the network learns *modifications* relative to a running state, which matches how visual recognition composes (edges → textures → parts → objects). Batch norm placement (pre-activation variants later) completes the recipe.',
    'The residual-stream reading that this atlas inherits: the network is a fixed-width bus that layers read from and write to; interpretability treats attention/MLP outputs as writes; composition analysis treats features as directions in that bus. Every residual-stream variant in this atlas (hyper-connections, mHC, manifold dropout, orthogonal streams) is a modification of this bus structure.',
  ],
  claims:
    'ImageNet 2015 winner (3.57% top-5, ensemble); CIFAR 100-1000-layer experiments showing optimisation fix (not overfitting fix); detection/localisation SOTA. Reviewed-adjacent classic.',
  limitations: [
    'Identity shortcuts require dimension matching — projection shortcuts add parameters and slightly interrupt the clean identity.',
    'Very deep ResNets showed diminishing returns; the "deep" lesson partially transferred to width/attention instead.',
    'Batch norm coupling makes training-dependent statistics a moving part.',
  ],
  program:
    'The residual stream is the canonical persistent latent that layers incrementally update — the same design the world-model pillar uses for state over time. The lab\'s stream-mixing controls demonstrate depth/stability trade-offs directly.',
  keyIdea:
    'Learn residuals, not transformations: additive identity shortcuts make deep stacks optimisable because each block only refines the shared stream.',
  lab: 'residual-stream',
  diagram: 'residual-stream',
  category: 'foundations',
  prereqs: [],
  followUps: ['hyper-connections', 'mhc-manifold-constrained-hyper-connections'],
})

registerNote('hyper-connections', {
  tldr:
    'Hyper-Connections generalise the residual connection from one stream with fixed mixing to multiple parallel streams with learned, dynamic mixing coefficients: each layer reads a learned combination of streams and writes back with learned weights, making the information-routing topology a learned quantity. The exact title is unconfirmed; the slot marks the multi-stream design point.',
  context:
    'The single residual stream is a strong prior but a rigid one: fixed unit mixing, one pathway. Multi-stream designs (dense skip wiring, learnable skip coefficients, multi-path architectures) ask how much topology should be learned. This slot holds the generalised design.',
  mechanism: [
    'Formally: maintain m streams s_1..m; layer ℓ computes reads r_i = Σ_j w^r_{ij}(x)·s_j and writes s_i ← s_i + Σ_j w^w_{ij}(x)·f_j(x). Dynamic (input-dependent) coefficients let routing adapt per token; static variants are cheaper. The design space spans width of streams, density of mixing, and dynamism — standard pre-norm residual is the (1 stream, fixed, unit) corner.',
    'The training-stability tension: unconstrained learned mixing can grow stream norms, distort the identity pathway that makes deep training work, and re-introduce the degradation ResNet fixed. That is the specific problem the manifold-constrained variant (mHC) addresses, and the reason this slot and the mHC slot are paired in the atlas.',
  ],
  claims:
    'Sheet contribution: residual feature mixing. Unconfirmed title; neighbouring confirmed systems include multi-stream skip designs and DenseNet-style connectivity, which occupy the same design coordinates.',
  limitations: [
    'No reviewed system behind this exact title.',
    'Learned routing multiplies parameters and adds optimisation burden; gains over a single stream are architecture- and scale-dependent.',
    'Interpretability of multi-stream models is harder — the clean single-bus picture fragmentises.',
  ],
  program:
    'Multiple interacting state streams are one answer to the world-model state question — a small bank of latents with learned read/write structure. The lab\'s stream-mixing panel demonstrates the geometry.',
  keyIdea:
    'Replace the single residual stream with several streams and learned mixing coefficients — let the network learn its own information-routing topology.',
  lab: 'residual-stream',
  diagram: 'residual-stream',
  category: 'foundations',
  prereqs: ['deep-residual-learning-for-image-recognition'],
  followUps: ['mhc-manifold-constrained-hyper-connections', 'manifold-dropout-regularizing-hyper-connected-transformers-via-stochastic-stream-mixing'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('mhc-manifold-constrained-hyper-connections', {
  tldr:
    'mHC constrains the hyper-connection design: learned stream-mixing matrices are projected onto a manifold (doubly-stochastic or orthogonal structure) so mixing preserves norm and information geometry — adaptivity in the residual topology without norm blow-up or identity-pathway distortion. The exact title is unconfirmed.',
  context:
    'Learned routing/mixing recurs across this atlas — MoE routers, stream mixing, attention gates — and the same lesson repeats: unconstrained learned routing destabilises; constraints (stochasticity, orthogonality, norm bounds) keep it trainable. mHC is that lesson applied to residual streams.',
  mechanism: [
    'The constraint does two jobs. Norm control: doubly-stochastic mixing matrices are contractions — mixing cannot amplify the stream norms geometrically with depth, which bounds the residual stream\'s growth. Geometry preservation: orthogonal or doubly-stochastic structure keeps distinct information pathways distinguishable, preventing the streams from collapsing onto one another (the drift pathology the orthogonal-residual-streams slot treats directly). The cost is a projection step (e.g. Sinkhorn iterations to project onto doubly-stochastic) per forward pass or per update — cheap relative to the blocks.',
    'The general design rule this instantiates: put learned routing on a constraint set that is (a) convex or iteratively projectable, (b) compatible with the operation\'s role (mixing should redistribute, not amplify), and (c) cheap to project onto. Sinkhorn routing for MoE is the same rule applied to expert loads.',
  ],
  claims:
    'Sheet contribution: stable residual dynamics. Unconfirmed title; the constraint-based-stabilisation direction is well represented in the routing and residual-stream literature.',
  limitations: [
    'Constraints trade expressivity for stability; the optimal point is architecture-dependent.',
    'Projection iterations add inference cost unless amortised.',
    'No reviewed evidence for this exact system.',
  ],
  program:
    'Stable multi-stream state dynamics is exactly what a recurrent world-model state needs over long horizons. The lab\'s constraint toggle shows stream norms and loss stability with and without the manifold.',
  keyIdea:
    'Constrain learned stream mixing to a norm-preserving manifold — adaptivity in routing without geometric drift.',
  lab: 'residual-stream',
  diagram: 'residual-stream',
  category: 'foundations',
  prereqs: ['hyper-connections', 'deep-residual-learning-for-image-recognition'],
  followUps: ['orthogonal-residual-streams-prevent-representation-drift-in-continual-pretraining'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('manifold-dropout-regularizing-hyper-connected-transformers-via-stochastic-stream-mixing', {
  tldr:
    'Manifold dropout extends dropout to the stream-mixing structure of hyper-connected transformers: instead of dropping units, stochastically perturb mixing coefficients or swap stream combinations, so no single routing topology is load-bearing — implicit ensembling over routing structures. The exact title is unconfirmed.',
  context:
    'Classical dropout regularises activations; structural dropout (DropBlock, path dropout, stochastic depth) regularises *pathways*. This slot is pathway dropout for multi-stream residual architectures — the natural companion of learned mixing, which otherwise overfits to one wiring.',
  mechanism: [
    'The mechanism: during training, with probability p per layer, perturb the mixing coefficients (multiplicative Bernoulli noise on w^r, w^w) or resample the stream assignment. The learned weights must then work across the ensemble of topologies — the same implicit-ensembling argument as unit dropout, applied to routing. Because mixing lives on a manifold (per mHC), the noise can be sampled on the manifold\'s tangent space, keeping perturbed mixings valid.',
    'The expected effects: variance reduction in the routing estimates (like dropout in a classifier head), robustness to stream failure (a stream dropped at test time — e.g. by pruning — degrades gracefully), and a regularisation of the router itself against premature specialisation, mirroring entropy bonuses in MoE routing.',
  ],
  claims:
    'Sheet contribution: architecture regularisation. Unconfirmed title; the mechanism follows established stochastic-depth and structural-dropout results.',
  limitations: [
    'No reviewed evidence for this exact system.',
    'Regularisation strength interacts with the constraint projection; naive noise can push mixings off the manifold.',
    'Inference-time benefit requires train/test consistency — dropout at inference (as implicit ensemble averaging) needs the usual rescaling.',
  ],
  program:
    'Robustness of state-routing to perturbation is what keeps a latent world-model state from collapsing into one fragile pathway. The lab\'s mixing-noise slider demonstrates the robustness/convergence trade.',
  keyIdea:
    'Apply dropout to the stream-mixing structure rather than to units — regularise the routing topology itself.',
  lab: 'residual-stream',
  diagram: 'residual-stream',
  category: 'foundations',
  prereqs: ['hyper-connections', 'mhc-manifold-constrained-hyper-connections'],
  followUps: ['orthogonal-residual-streams-prevent-representation-drift-in-continual-pretraining'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('orthogonal-residual-streams-prevent-representation-drift-in-continual-pretraining', {
  tldr:
    'A continual-pretraining stability paper: representations in the residual stream drift as training continues — later updates rotate or rescale geometry that earlier training relied on. The attributed remedy is orthogonality: constrain new updates to the orthogonal complement of established feature directions, so adaptation adds directions instead of overwriting. The exact title is unconfirmed.',
  context:
    'Continual pretraining (extending a model with new domains or time periods) routinely damages prior capabilities — catastrophic forgetting in the residual geometry. This slot holds the architecture-level remedy, in contrast to optimiser-level (EWK-style regularisation) and data-level (replay) remedies.',
  mechanism: [
    'The mechanism: when writing an update Δ to the stream, project out the components of Δ that lie along established feature directions F: Δ_⊥ = Δ − FFᵀΔ (with F an orthonormal basis of protected directions). The stream\'s geometry for old features is untouched by construction — old probes still read the same values — while new information enters in new directions. The engineering question is maintaining F: estimate it incrementally (streaming PCA of past features, the same machinery as GaLore-style gradient subspaces) and refresh periodically.',
    'The connection to OGD/GEM continual learning is direct — orthogonality to the gradient subspace of past tasks — but applied at the representation level rather than the loss level. The cost: the protected subspace grows with training history; either a rank budget must be enforced (with an eviction policy for stale directions) or the constraint must soften.',
  ],
  claims:
    'The sheet attributes drift prevention in continual pretraining via orthogonal streams. Unconfirmed title; the direction is anchored by orthogonal-gradient continual-learning methods and by latent-decay analyses in extended training.',
  limitations: [
    'Protecting directions conflicts with revising them — knowledge *updates* (corrections to wrong facts) require overwriting, which orthogonality forbids by construction.',
    'Rank budgets for F introduce eviction decisions that are themselves drift sources.',
    'Interference happens in nonlinear readouts too; protecting stream geometry does not protect all downstream uses.',
  ],
  program:
    'Continual adaptation without representation drift is what a world-model state needs when the environment distribution shifts. The lab\'s orthogonality toggle shows old-task retention through a distribution shift.',
  keyIdea:
    'Constrain representation updates to the orthogonal complement of what exists — grow the feature space instead of rotating it.',
  lab: 'residual-stream',
  diagram: 'residual-stream',
  category: 'foundations',
  prereqs: ['deep-residual-learning-for-image-recognition'],
  followUps: ['mhc-manifold-constrained-hyper-connections'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('deepseekmoe-towards-ultimate-expert-specialization-in-mixture-of-experts-language-models', {
  tldr:
    'DeepSeekMoE restructured MoE fine-graining: many small experts (fine-grained activation, each a slice of the FFN) plus a few shared experts every token routes through. Fine-grained experts compose into highly specific combinations; shared experts carry common knowledge so routed experts do not waste capacity duplicating it. Better quality per activated parameter than coarse-grained MoE — at the price of routing complexity where collapse and balancing pathologies become acute.',
  context:
    'Coarse MoE (Mixtral-style, few large experts) left specialisation coarse: an expert is a full FFN serving a broad token cluster. The fine-grained restructure (following GShard-era fine-grained explorations) treats experts as composable vocabulary elements of computation rather than as mini-models.',
  mechanism: [
    'The parameterisation: split the FFN into N_s shared experts (always active) and N_r routed experts (top-k of 64-256 small ones). Two effects: (1) *combinatorial specialisation* — a token can activate the specific small-expert combination its content needs (analogous to composing features rather than choosing one prototype); (2) *isolation of common knowledge* — universal operations live in shared experts, so routed experts differentiate on what is genuinely conditional. The routing cost grows with expert count, which is why load balancing and collapse (the next notes) dominate the follow-on engineering.',
    'The training dynamics differ from coarse MoE: more experts means more collapse pathways but also gentler per-expert gradient statistics (each expert sees fewer, more homogeneous tokens). The evidence in the DeepSeek line: fine-grained + shared beats coarse at matched activated-parameter budgets across V2/V3 generations.',
  ],
  claims:
    'Better quality per activated parameter than coarse-grained baselines (Mixtral 8×7B-style) at multiple scales; the fine-grained+shared layout carried through DeepSeek-V2/V3. Sheet status: transcribed, source not reviewed (the report is public).',
  limitations: [
    'Routing overhead and memory fragmentation grow with expert count.',
    'Fine-grained experts are more collapse-prone; balancing becomes a first-class problem.',
    'Shared-expert sizing is a manual design choice without a principled allocation rule.',
  ],
  program:
    'Sparse conditional computation is how a compact decision module scales capacity without per-step cost — and the router is itself a tiny policy over experts. The lab\'s coarse/fine-grained toggle shows specialisation and collapse side by side.',
  keyIdea:
    'Split experts fine-grained and add always-on shared experts, so routed experts specialise narrowly instead of redundantly.',
  lab: 'moe-routing',
  diagram: 'moe-route',
  category: 'sparse-compute',
  prereqs: ['attention-is-all-you-need'],
  followUps: ['expert-collapse-in-fine-grained-mixture-of-experts-causes-and-remedies', 'deepseek-v3-technical-report'],
})

registerNote('expert-collapse-in-fine-grained-mixture-of-experts-causes-and-remedies', {
  tldr:
    'Expert collapse: the router concentrates on a few experts; unused experts receive vanishing gradients, never improve, and get even less traffic — a self-reinforcing collapse that wastes capacity and concentrates compute. The slot attributes a causal analysis of the collapse dynamics (early imbalance accelerating through token-expert feedback) and remedies aimed at the early phase, where the outcome is decided. The exact title is unconfirmed.',
  context:
    'Load imbalance is the MoE pathology; collapse is its terminal state. Fine-grained layouts (many small experts) are more vulnerable — more collapse pathways, sharper router decisions. The economic framing: collapse destroys MoE\'s entire value proposition (capacity without compute), so prevention is an engineering requirement, not a research nicety.',
  mechanism: [
    'The feedback loop: router logits for unused experts receive no direct training signal (their experts produced no loss contribution), so their scores drift by noise; meanwhile busy experts improve, widening the score gap; top-k selection then starves the weak experts further. Once the load distribution becomes sufficiently skewed, auxiliary losses (which act on current loads) cannot recover the dead experts — the remedy must act *before* the collapse locks in: balanced initialisation, router-temperature schedules, noise injection into routing early in training, expert resets (reinitialise dead experts with data re-routing), and the control-loop approaches (bias adjustment, Sinkhorn) that guarantee loads regardless of router drift.',
    'The diagnostic signature to monitor: expert-load entropy over training steps. Healthy training holds entropy near the uniform-assignment ceiling; collapse shows as a monotone decay — and the *slope of the early decay* predicts the terminal state, which is why the remedies target the first fraction of training.',
  ],
  claims:
    'The sheet attributes collapse causes and remedies in fine-grained MoE. Unconfirmed title; the mechanism family is documented in the load-balancing literature (Switch Transformer\'s aux losses, DeepSeek\'s bias balancing, Sinkhorn methods).',
  limitations: [
    'Remedies trade off against specialisation: perfectly balanced loads can force artificial expert assignment, hurting quality.',
    'Reset schedules interact with optimiser state and can discard genuine partial learning.',
    'The right balance point is workload-dependent; no published rule generalises.',
  ],
  program:
    'Any conditional-computation decision module must keep its routing alive — collapse is the MoE analogue of policy entropy collapse in RL. The lab\'s balancing-mode selector demonstrates collapse and each remedy.',
  keyIdea:
    'Router imbalance is self-reinforcing: unused experts get no gradient and stay unused — collapse must be prevented early, not repaired late.',
  lab: 'moe-routing',
  labFraming: 'Run with balancing "none" and watch the load histogram collapse; then apply each remedy.',
  diagram: 'moe-route',
  category: 'sparse-compute',
  prereqs: ['deepseekmoe-towards-ultimate-expert-specialization-in-mixture-of-experts-language-models'],
  followUps: ['sinkhorn-routing-doubly-stochastic-load-balancing-for-fine-grained-mixture-of-experts', 'hyperspherical-expert-routing-with-auxiliary-loss-free-load-balancing'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('sinkhorn-routing-doubly-stochastic-load-balancing-for-fine-grained-mixture-of-experts', {
  tldr:
    'Replace MoE\'s auxiliary balancing loss with a constraint: project the routing affinity matrix onto the doubly-stochastic set by Sinkhorn iterations, so every expert receives a controlled load and every token\'s routing sums to one — exact balancing as projection, not penalty. The sheet flags the title as unconfirmed.',
  context:
    'Auxiliary balancing losses fight the main objective and need weight tuning; the optimal-transport view offers the alternative — balancing as a projection onto the Birkhoff polytope, the set of doubly-stochastic matrices, via Sinkhorn\'s algorithm.',
  mechanism: [
    'The mechanics: form the token×expert affinity matrix A (from router logits, after softmax); run r iterations of alternating row/column normalisation; the result Π is approximately doubly stochastic; route each token to its top experts under Π (with straight-through or REINSTONE-style gradients through the projection). Column sums bound each expert\'s load exactly; row sums keep token routing probabilistic. The iteration count r is the knob: more iterations = tighter balance, more latency.',
    'The gradient story is the technical meat: the projection is differentiable (Sinkhorn in log domain is smooth), so training signal flows to the router through the balanced assignment — no auxiliary loss ever enters the loss function, and the main objective\'s gradient is untouched. Comparison to the bias-control approach (DeepSeek-V3): Sinkhorn enforces balance *per batch* as a constraint; bias control regulates it *over time* as feedback — constraint vs control, with different latency and robustness profiles.',
  ],
  claims:
    'The sheet attributes doubly-stochastic load balancing for fine-grained MoE. Unconfirmed title; the supporting direction includes Sinkhorn-based assignment in optimal transport and differentiable-sorting/balancing literature.',
  limitations: [
    'Per-batch exact balancing may conflict with what the tokens actually need — forced balance can harm quality more than mild imbalance.',
    'Sinkhorn iterations add latency-sensitive cost inside the forward pass.',
    'Hard top-k after projection still loses the differentiability of the selection itself.',
  ],
  program:
    'Exact load balancing keeps a sparse decision module\'s compute predictable — the deployment property auxiliary losses only approximate. The lab\'s Sinkhorn mode shows the load histogram converge to uniform without touching the loss.',
  keyIdea:
    'Enforce balanced routing as a constraint — Sinkhorn projection onto the doubly-stochastic set — instead of fighting imbalance with an auxiliary loss.',
  lab: 'moe-routing',
  labFraming: 'Select the Sinkhorn balancing mode and watch expert loads equalise without auxiliary-loss interference.',
  diagram: 'moe-route',
  category: 'sparse-compute',
  prereqs: ['expert-collapse-in-fine-grained-mixture-of-experts-causes-and-remedies'],
  followUps: ['hyperspherical-expert-routing-with-auxiliary-loss-free-load-balancing'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('ternary-experts-scaling-mixture-of-experts-with-1-58-bit-routing', {
  tldr:
    'Quantise expert weights (and the router) to ternary values {−1, 0, +1} — 1.58 bits per weight, following BitNet b1.58 — making the expert forward pass multiplication-free (adds only), and spend the saved memory on *more experts* rather than more precision. The scaling story: ternary experts trade precision for expert count. The exact title is unconfirmed.',
  context:
    'MoE\'s value proposition is capacity-per-FLOP; ternary quantisation attacks the other budget — capacity-per-byte. If expert weights cost 1.58 bits instead of 16, the same memory holds ~10× the experts, and the router\'s quantisation keeps the memory-bound routing tables small too.',
  mechanism: [
    'The quantisation: weights constrained to {-1,0,1} via a sign-threshold scheme (absmean-style scaling as in BitNet b1.58); activations stay higher-precision; the matmul becomes an accumulation of signed activations — kernels replace multiply-add with add/subtract and shifts. Training uses quantisation-aware gradients (stealth through straight-through estimators) and usually a warm-up from higher precision. The router quantised to 1.58 bits is the aggressive part: routing is a decision, and ternary logits compress the decision tables that must sit near the compute.',
    'The scaling logic: MoE quality scales with *total* expert knowledge; per-expert precision contributes diminishing returns once experts are large enough. The bet: ternary experts are slightly worse individually but 10× more numerous, and count wins. The risk: quantisation error compounds across the depth of expert stacks, and router precision affects load quality.',
  ],
  claims:
    'The sheet attributes weight-efficient routing via 1.58-bit experts. Unconfirmed title; the direction is anchored by BitNet b1.58 and ternary-weight inference results, plus MoE quantisation work.',
  limitations: [
    'Quantisation-aware training complexity; ternary from scratch vs post-training quantisation have different cost/benefit profiles.',
    'Router quantisation may degrade load balancing subtly (ternary scores have poor resolution for near-ties).',
    'Hardware support: add-only kernels are efficient on some targets, awkward on others.',
  ],
  program:
    'Hardware-minded compactness is the sheet\'s explicit prototype constraint; ternary experts are the most aggressive point on the precision/size frontier. The lab\'s ternary toggle shows the memory/quality trade.',
  keyIdea:
    'Quantise expert weights and routing to ternary — multiplication-free compute — and spend the saved memory on more experts instead of more precision.',
  lab: 'moe-routing',
  diagram: 'moe-route',
  category: 'sparse-compute',
  prereqs: ['deepseekmoe-towards-ultimate-expert-specialization-in-mixture-of-experts-language-models'],
  followUps: ['hyperspherical-expert-routing-with-auxiliary-loss-free-load-balancing'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('hyperspherical-expert-routing-with-auxiliary-loss-free-load-balancing', {
  tldr:
    'Balance MoE loads without auxiliary losses: keep the routing objective clean and adjust expert *bias terms* in a feedback loop (under-loaded experts get raised selection bias, over-loaded lowered — the DeepSeek-V3 strategy), with expert representations normalised onto a hypersphere so routing is angular similarity and experts occupy distinct directions. The exact title is unconfirmed; the mechanism family is published.',
  context:
    'Auxiliary losses tax every batch to fix a condition that only some batches have; control-loop balancing taxes none. Combined with a geometric structure on expert embeddings (hyperspherical normalisation), routing becomes a similarity computation on a well-conditioned space.',
  mechanism: [
    'Bias control: after each step (or batch), update per-expert biases b_i ← b_i + γ·(target_load − actual_load_i) and route on logits + b_i. The biases live outside the gradient — the loss sees only the clean routing objective; balance is achieved by a controller, exactly like integral control in engineering. Sign flip: γ > 0 pushes loads toward uniform; the time constant of the controller is a genuine hyperparameter (too fast oscillates, too slow lags).',
    'Hyperspherical structure: normalise expert keys to the unit sphere; routing score is cosine similarity (or a temperature-scaled dot product). On the sphere, "expert distinctiveness" is angular separation; load balancing becomes a quantisation problem (Voronoi cells on the sphere with equal mass) — the same geometry that product quantisation and spherical k-means use. The claimed benefit: routing decisions are well-conditioned (no norm-driven score dominance) and expert specialisation is visible as angular spread, diagnosable directly.',
  ],
  claims:
    'The sheet attributes auxiliary-loss-free balancing via hyperspherical routing. Unconfirmed title; the bias-control half is published in DeepSeek-V3 and the hyperspherical-routing half in quantisation/routing literature.',
  limitations: [
    'Feedback control reacts to past loads — it cannot anticipate bursts within a batch, so instantaneous imbalance persists.',
    'Hyperspherical normalisation constrains expert capacity (norm information is discarded); some architectures rely on expert-scale differences.',
    'Controller tuning (γ, update frequency) is a new hyperparameter class with no established defaults.',
  ],
  program:
    'Deployment-friendly balancing: the primary objective\'s gradient is untouched — the property a decision module\'s training wants when routing is part of its action space. The lab\'s bias-control mode demonstrates the feedback loop.',
  keyIdea:
    'Balance expert load with an out-of-gradient feedback loop (bias adjustment) and place experts on a hypersphere so routing is angular similarity — no auxiliary loss.',
  lab: 'moe-routing',
  labFraming: 'Run the bias-control balancing mode; watch balance converge while the loss objective stays untouched.',
  diagram: 'moe-route',
  category: 'sparse-compute',
  prereqs: ['expert-collapse-in-fine-grained-mixture-of-experts-causes-and-remedies', 'sinkhorn-routing-doubly-stochastic-load-balancing-for-fine-grained-mixture-of-experts'],
  followUps: ['deepseek-v3-technical-report'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('gradient-tempering-for-stable-mixture-of-experts-pretraining-at-trillion-parameter-scale', {
  tldr:
    'A large-scale optimisation paper for MoE: router gradients spike when loads shift abruptly, and per-expert gradients are noisier (fewer tokens each). "Gradient tempering" adaptively modulates gradient magnitude where instability is detected — between global gradient clipping (crude) and optimiser replacement (slow) — as statistics-driven cooling. The exact title is unconfirmed.',
  context:
    'At trillion-parameter scale, the failure budget is brutal: one instability pattern that costs 5% of a run costs enormous compute. This slot holds the MoE-specific stabilisation mechanism — targeted modulation of gradient flow where instability is measured.',
  mechanism: [
    'The mechanism sketch: maintain running statistics of gradient norms per component (per expert, per router, per layer). When a component\'s gradient statistic exceeds a threshold relative to its history (a spike detector), damp its update — scale the gradient by a tempering factor that decays back as statistics normalise. Unlike global clipping (which truncates all spikes equally), tempering is targeted and history-relative: a component that is always noisy is treated differently from one that suddenly spikes.',
    'The MoE-specific targets: router logits\' gradients (load-shift transients), dead/revived experts (their first gradients after a reset are large and unreliable), and low-traffic experts (high-variance small-sample gradients). The metallurgy metaphor in the name: controlled cooling — not eliminating the heat (gradient energy) but controlling its release so the structure solidifies soundly.',
  ],
  claims:
    'The sheet attributes stable trillion-parameter MoE pretraining via gradient tempering. Unconfirmed title; the direction is consistent with published gradient-statistics monitoring and clipping variants at frontier scale.',
  limitations: [
    'Statistics-driven modulation adds state and hyperparameters; mis-calibrated damping can mask real learning signals.',
    'Interaction with optimiser state (Adam\'s moments) is subtle — tempering the gradient but not the moments creates inconsistencies.',
    'No reviewed evidence for this exact mechanism.',
  ],
  program:
    'Gradient stability determines whether planned training runs survive — the operational precondition for every compute plan in the scaling lab. The lab\'s spike panel shows the detection-damping loop.',
  keyIdea:
    'Detect unstable gradient components by their statistics and temper their magnitude adaptively — targeted cooling rather than global clipping.',
  lab: 'optimizer',
  diagram: 'loss-spike',
  category: 'optimisation',
  prereqs: ['on-the-origin-of-loss-spikes-in-large-scale-pretraining-an-embedding-norm-perspective'],
  followUps: ['on-the-origin-of-loss-spikes-in-large-scale-pretraining-an-embedding-norm-perspective'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('deepseek-v2-a-strong-economical-and-efficient-mixture-of-experts-language-model', {
  tldr:
    'DeepSeek-V2 introduced Multi-head Latent Attention (MLA): keys and values compressed into a low-rank *latent* per token, from which heads are materialised on demand — an order-of-magnitude KV-cache reduction that matters enormously at inference. Combined with fine-grained MoE with shared experts and device-limited routing, it delivered frontier-class quality at a fraction of dense-model cost.',
  context:
    'By 2024 the KV cache was the dominant inference cost of long-context serving (each token carries K and V for every head). Multi-Query/Grouped-Query Attention reduced heads; MLA went further — a learned low-rank bottleneck on the K/V representation itself, trained from scratch so the compression is native rather than post-hoc.',
  mechanism: [
    'MLA: instead of caching per-head K and V, cache a single latent c_KV per token (dimension ~d_latent ≪ h·d_head). At attention time, K and V for each head are materialised by small up-projections from the latent (with RoPE handled via a decoupled key component, since rotary position information cannot pass through the shared low-rank bottleneck losslessly). The cache per token drops from 2·h·d_head numbers to d_latent + small — roughly 10× at DeepSeek\'s configuration.',
    'The trade: the up-projections add FLOPs per attention (recomputed per token per head), and the low-rank bottleneck is a genuine information constraint — quality depends on the latent being large enough for the model\'s attentional needs. The MoE half of the system (fine-grained experts, device-limited routing that caps per-device expert traffic for pipeline efficiency) is the complementary compute-side compactness.',
  ],
  claims:
    'DeepSeek-V2 matched or exceeded much larger dense and MoE peers on benchmarks at ~40% of typical serving cost; MLA became a standard component in the open-weight ecosystem (DeepSeek-V3, Kimi K2, MiniMax). Sheet status: transcribed, public report.',
  limitations: [
    'The latent bottleneck loses information; some workloads (needle-dense recall at long context) are more sensitive than average quality metrics show.',
    'MLA is not drop-in: position-encoding interaction requires the decoupled-key design, complicating adoption.',
    'Recomputation adds latency per token; the win is memory-bound serving, not compute-bound decoding.',
  ],
  program:
    'MLA is one of the cleanest learned-state-compression designs in the atlas: attention memory becomes a latent bottleneck — exactly the world-model state-compression move, deployed at frontier scale. The lab\'s memory panel compares MHA vs latent-compressed cache.',
  keyIdea:
    'Compress keys and values into a learned low-rank latent per token so the KV cache — attention\'s memory — shrinks by an order of magnitude.',
  lab: 'attention',
  diagram: 'kv-cache',
  category: 'foundations',
  prereqs: ['attention-is-all-you-need', 'flashattention-fast-and-memory-efficient-exact-attention-with-io-awareness'],
  followUps: ['deepseek-v3-technical-report', 'kv-cache-eviction-as-implicit-retrieval'],
})

registerNote('deepseek-v3-technical-report', {
  tldr:
    'DeepSeek-V3: 671B parameters (37B active) trained for ~5.6m H800 GPU-hours — roughly an order of magnitude cheaper than comparable frontier models — combining latent attention, auxiliary-loss-free MoE balancing (bias-adjustment routing), multi-token prediction, and FP8 training at unprecedented scale. The report is as much an engineering document as a modelling one: DualPipe overlap scheduling, careful memory management, and the demonstration that compute-optimal MoE training is achievable outside the frontier labs.',
  context:
    'V3 (Dec 2024) reframed the field\'s compute assumptions: the capability-per-dollar frontier moved, and "you need frontier-scale capital" stopped being literally true. Every component had a prior in the DeepSeek line (MLA from V2, fine-grained MoE from DeepSeekMoE, aux-free balancing proposed in the V3 paper); the contribution is the composition at scale with published numbers.',
  mechanism: [
    'The component stack: MLA (order-of-magnitude KV compression); MoE with 256 routed + 1 shared experts, top-8 routing, and the *auxiliary-loss-free* balancing — after each step, expert biases adjust toward target loads outside the gradient, keeping the primary loss clean; multi-token prediction — auxiliary heads predicting tokens +1..+k, densifying training signal and (the reported observation) improving planning-like behaviour, reminiscent of speculative-decoding training symbiosis; FP8 mixed precision with fine-grained scaling to keep the reduced range stable across long training.',
    'The systems half: DualPipe overlaps forward/backward and inter-device communication so bubble time shrinks; the memory design keeps activation checkpoints minimal. The training ran stably without loss spikes requiring restarts — the operational result that validates the stabilisation stack (the loss-spike and gradient-control notes in this atlas).',
  ],
  claims:
    'Frontier-class benchmark performance (comparable to GPT-4o/Claude-3.5 class on many evaluations) at ~2.8m H800-hours pretraining cost; successful FP8 training at 671B scale; stable long-run training. Sheet status: transcribed, public report.',
  limitations: [
    'FP8 stability is hardware- and recipe-dependent; porting requires re-derivation.',
    'Multi-token prediction\'s benefits are documented empirically; its mechanism (planning-like vs regularisation-like) is not settled.',
    'The report omits data-composition details that affect replication fidelity.',
  ],
  program:
    'The existence proof for the sheet\'s prototype: every component is a compactness technique a small decision/world stack can borrow — latent attention, sparse experts, multi-token heads, FP8. The atlas\'s attention and MoE labs each demonstrate one component.',
  keyIdea:
    'Combine latent attention, aux-free MoE balancing, multi-token prediction and FP8 to reach frontier quality at an order of magnitude less compute.',
  lab: 'none',
  diagram: 'program-loop',
  category: 'foundations',
  prereqs: ['deepseek-v2-a-strong-economical-and-efficient-mixture-of-experts-language-model', 'deepseekmoe-towards-ultimate-expert-specialization-in-mixture-of-experts-language-models'],
  followUps: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
})

registerNote('qwen3-technical-report', {
  tldr:
    'Qwen3\'s relevant contribution for this program is unified thinking-mode control: one model operating in a deliberate reasoning mode (extended CoT before answering) or a fast non-thinking mode, selectable per request, built by staged pre/post-training; plus strong open-source RLVR-style post-training, multilingual coverage, and small-model distillation from large reasoning teachers. Its role in the sheet: the starting compact LM backbone for decision-head prototypes.',
  context:
    'By 2025 the open-weight frontier was competitive and the design question shifted to *controllable reasoning depth* — serving both cheap fast answers and expensive deliberate ones from one set of weights. Qwen3\'s staged pipeline (long-CoT cold start → reasoning RL → thinking-mode fusion → general RL → strong-to-weak distillation) is the published template.',
  mechanism: [
    'The mode-union problem: training a model for two behaviours risks interference (deliberate verbosity leaking into fast mode). Qwen3\'s solution is staged: build the reasoning behaviour first (long-CoT SFT + RLVR), then *fusion training* — mixing thinking and non-thinking data so the mode is steerable by chat-template flags, then a final general RL stage that restores instruction following in both modes. Strong-to-weak distillation transfers the reasoning behaviour to 0.6B-8B models using the large model as teacher over curated traces — the small-model pathway this program\'s prototypes need.',
    'The evaluation discipline: thinking budgets (limit CoT length at inference and measure degradation curves) — an early version of the compute-optimal-inference analysis the overthinking slot formalises.',
  ],
  claims:
    'Qwen3 models are competitive with much larger prior open models; thinking-mode control works without mode contamination; distilled small models retain most reasoning gains. Sheet status: transcribed, public report.',
  limitations: [
    'Mode control is template-driven — a prompt-engineering surface, not an architectural guarantee.',
    'Thinking budgets degrade non-uniformly across task types.',
    'Distillation caps the small model at teacher behaviour; the RL-from-scratch pathway for small models remains weaker.',
  ],
  program:
    'A compact backbone with controllable thinking depth is the natural host for the decision/world heads this program attaches — the sheet names it the starting backbone, and the lab\'s compute controls mirror its thinking/non-thinking split.',
  keyIdea:
    'One model, two operating modes — deliberate reasoning and fast answering — trained in a staged pipeline and selectable per request.',
  lab: 'none',
  diagram: 'adaptive-route',
  category: 'foundations',
  prereqs: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['overthinking-tokens-measuring-wasted-compute-in-reasoning-models'],
})

registerNote('the-llama-3-herd-of-models', {
  tldr:
    'Llama 3 documents Meta\'s open-weight family to 405B dense: 15T-token pretraining with scaling-law-guided budgets, progressive context extension to 128K, grouped-query attention, and a large-scale post-training pipeline (SFT, rejection sampling, DPO with branching). Its value as a document is the recipe-level detail — what a well-run dense frontier recipe looks like, the contrast point for MoE efficiency.',
  context:
    'Llama 3 (2024) is the reference for *dense* frontier engineering: where DeepSeek-V3 is the MoE-efficiency reference, Llama 3 is the careful-data-and-post-training reference. Its published scaling-law methodology (predicting optimal compute allocation from small-model loss curves, then verifying) is the practical version of the atlas\'s compute-planning exercise.',
  mechanism: [
    'The pretraining recipe: 15T tokens of heavily deduplicated and filtered data, mixture scheduling across domains, 8K context initially extended to 128K in stages with progressive RoPE base-frequency increases (the interpolation-family method at scale), grouped-query attention for KV economy, and mid-training data annealing (high-quality data up-weighted in the final phase — the curriculum-annealing effect). Scaling-law runs on small models predicted the loss/compute frontier and validated the allocation before committing the big run — the published workflow this program\'s compute-planning phase should copy.',
    'The post-training pipeline: SFT on high-quality prompts, rejection sampling to filter, then DPO — with the notable detail of preference data built with a *branching* structure (multiple continuations from shared prefixes) so comparisons isolate the decision point rather than confounding whole-response quality. This is a data-design insight general preference pipelines miss.',
  ],
  claims:
    'Llama-3-405B competitive with frontier models of the time across knowledge, coding and reasoning evaluations; the recipe documentation (data, scaling-law usage, context extension) is unusually complete. Sheet status: transcribed, public report.',
  limitations: [
    'Dense 405B serving cost is high; the MoE alternative (V3-class) wins the efficiency comparison.',
    'Post-training data details are partially withheld, limiting replication fidelity.',
    'The scaling-law extrapolation required internal infrastructure most teams lack.',
  ],
  program:
    'The report\'s scaling-law-guided compute planning is exactly the Compute Planning Lab\'s exercise; its branching-preference data design is a directly actionable idea for the preference pillar.',
  keyIdea:
    'A fully documented dense frontier recipe: scaling-law-guided budgets, progressive context extension, branching-structured preference data for DPO.',
  lab: 'none',
  diagram: 'scaling-curve',
  category: 'foundations',
  prereqs: ['language-models-are-few-shot-learners', 'direct-preference-optimization-your-language-model-is-secretly-a-reward-model'],
  followUps: ['scaling-laws-for-neural-language-models', 'curriculum-annealing-data-ordering-effects-at-the-end-of-pretraining'],
})

registerNote('gpt-4-technical-report', {
  tldr:
    'The GPT-4 report is deliberately thin on method but historically decisive: it documented frontier multimodal capability, professional-exam-level performance — and, most influentially, *predictable scaling*: internal ablation models\' code-generation loss was used to extrapolate the final model\'s performance on held-out benchmarks, reducing expensive frontier evaluation to calibration on cheap proxy runs. Its omissions equally shaped the field, making open documentation a competitive value.',
  context:
    'March 2023: the first model with exam-level general capability, and the first public statement that scaling predictions can be made *reliable enough to plan against* — the operational scaling hypothesis. The withheld details (architecture, data, compute) pushed the open community toward the Llama/Qwen/DeepSeek documentation culture.',
  mechanism: [
    'The predictable-scaling methodology: choose a downstream metric correlated with the target capability; fit its relationship to an internal (cheaply measurable) loss on small ablation models; extrapolate to the target scale; run the real eval only for calibration. The published example predicted the HumanEval pass rate within a small margin from a 1e20-FLOP ablation — the practical form of "fit on small models, project to the one you cannot afford".',
    'The report\'s restraint is itself a finding: the marginal value of publishing architecture/data details was judged lower than the competitive cost — and the field\'s response (open-weight documentation wars) became a structural force. For this program, the methodological takeaway stands independent of the withheld details: capability prediction from cheap proxies is a first-class tool, and the atlas\'s Compute Planning Lab is its toy version.',
  ],
  claims:
    'Frontier exam performance (top-10% on bar exam); strong multimodal question answering; the predictable-scaling demonstration on code benchmarks. Sheet status: transcribed, public report.',
  limitations: [
    'The proxy-metric choice is unprincipled — a metric whose relationship to the target breaks at scale invalidates the extrapolation silently.',
    'Emergent discontinuities in downstream metrics resist loss-based interpolation in general.',
    'Method withholding means the community cannot audit the claims.',
  ],
  program:
    'The predictable-scaling workflow is the practical version of the Compute Planning Lab: fit on small models, project to the one you cannot afford — the planning instrument for every phase of this program.',
  keyIdea:
    'Frontier capability can be predicted from cheap proxy-model runs via scaling extrapolation — turning evaluation into a plannable, budgetable activity.',
  lab: 'none',
  diagram: 'scaling-curve',
  category: 'foundations',
  prereqs: ['scaling-laws-for-neural-language-models'],
  followUps: ['scaling-laws-for-neural-language-models', 'the-llama-3-herd-of-models'],
})

registerNote('language-models-are-few-shot-learners', {
  tldr:
    'GPT-3 (175B, ~300B tokens) showed that scale alone turns a language model into a few-shot learner: examples in the prompt specify the task, and this in-context learning improves with scale while zero-shot gains come disproportionately. The paper mapped the phenomenon across dozens of benchmarks and made "adaptation at inference time without weight updates" a first-class mechanism.',
  context:
    'GPT-2\'s zero-shot tasks became GPT-3\'s in-context learning: the model performs tasks it was never fine-tuned on, conditioned on examples. The conceptual legacy is the separation of two adaptation regimes — weights learned in training, context learned at inference — which organises everything from prompt engineering to in-context RL and the memory papers of this atlas.',
  mechanism: [
    'In-context learning as an inference-time algorithm: the context window is a scratchpad where the task is specified and worked out, with no gradient step. The mechanistic account (later, via induction heads) identified the circuitry: induction circuits that find previous occurrences of the current token and copy what followed, composably implementing pattern-completion learning. The scaling behaviour is the empirical heart: few-shot performance improves with model size much faster than zero-shot on many tasks — the capability is *created* by scale, not merely exposed.',
    'For this atlas\'s framing: the prompt is cheap external memory and the context window is the model\'s working state. The design pressure the paper created — how much working state does in-context adaptation consume, and can it be compressed — is exactly what the memory papers (Mamba, MLA, eviction) answer.',
  ],
  claims:
    'Few-shot performance scales with model size across translation, QA, cloze and arithmetic tasks; GPT-3 matches fine-tuned baselines on some tasks with zero task-specific training; the paper documented both the power and the brittleness (sensitivity to prompt format, retrieval-style failure modes). Reviewed-adjacent classic.',
  limitations: [
    'In-context learning is stateless between sessions and bounded by the window.',
    'Prompt sensitivity: format and ordering materially move results.',
    'No persistent learning: the same demonstration must be re-paid every session — the limitation that fine-tuning and memory systems address.',
  ],
  program:
    'In-context adaptation is the zero-training decision mechanism: goals and demonstrations live in state (context) rather than weights. The memory labs measure exactly what that working state costs — the design tension between the two adaptation regimes.',
  keyIdea:
    'Scale alone produces in-context learning: examples in the prompt act as task specification, making adaptation an inference-time phenomenon.',
  lab: 'none',
  diagram: 'cot-compute',
  category: 'foundations',
  prereqs: [],
  followUps: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models', 'attention-is-all-you-need'],
})

registerNote('imagenet-classification-with-deep-convolutional-neural-networks', {
  tldr:
    'AlexNet (2012) launched deep learning\'s modern era: an 8-layer CNN with ReLU, dropout, augmentation and — decisively — GPU training, winning ILSVRC-2012 by ~10 points over hand-engineered features. It proved that learned representations at scale beat expert feature design, and every design element became a default that persists across architectures.',
  context:
    'The 2012 moment: computer vision\'s feature-engineering paradigm (SIFT, HOG + SVM) lost to end-to-end learning in one competition cycle. The lesson generalised far beyond vision — learned representation at compute scale as the default research strategy — and is the intellectual ancestor of the scaling hypothesis.',
  mechanism: [
    'The component stack, each now standard: ReLU non-linearities (unsaturated gradients → much faster training than tanh/sigmoid); dropout (~0.5 in the FC layers) as the primary regulariser; heavy data augmentation (crops, flips, colour jitter); local response normalisation (later dropped); two-GPU data parallelism (novel then); overlapping pooling. The training regime — mini-batch SGD with momentum, LR schedule — is recognisably modern.',
    'For this atlas, AlexNet is the *observation-encoder archetype*: the ancestor of every visual encoder an embodied agent uses. Its lesson for the decision/world program is methodological: representation quality, trained at scale, is the binding constraint — which is exactly the reasoning behind the frozen-encoder prototype (spend the representation budget, attach cheap decision heads).',
  ],
  claims:
    'ILSVRC-2012: top-5 error 15.3% vs 26.2% runner-up; the architecture and tricks became the community default within two years. Reviewed-adjacent classic.',
  limitations: [
    'Architectural specifics (LRN, deep FC heads) were superseded; the durable part is the training regime and the lesson.',
    'GPU dependence made the result initially hard to replicate at scale outside well-funded labs — an accessibility lesson repeated in every scaling era.',
  ],
  program:
    'The world-model pillar needs an observation encoder; AlexNet is the ancestor of all of them. The alignment lab shows how visual representations became language-aligned (CLIP) and compressed (DeepSeek-OCR).',
  keyIdea:
    'Deep CNNs trained end-to-end on GPUs with ReLU and dropout crush hand-engineered features — the proof that learned representations win.',
  lab: 'contrastive-alignment',
  diagram: 'contrastive-towers',
  category: 'multimodal',
  prereqs: [],
  followUps: ['an-image-is-worth-16x16-words-transformers-for-image-recognition-at-scale', 'learning-transferable-visual-models-from-natural-language-supervision'],
})

registerNote('an-image-is-worth-16x16-words-transformers-for-image-recognition-at-scale', {
  tldr:
    'ViT removed convolution entirely: split the image into 16×16 patches, embed each as a token, feed the sequence to a standard transformer. With insufficient data it underperformed CNNs (convolution\'s inductive bias matters at small scale); at JFT-300M scale it matched or exceeded them — one of the clearest demonstrations that scale substitutes for architectural bias, and the move that unified vision and language into one architecture.',
  context:
    'The 2020 question was whether transformers\' data hunger would ever pay off in vision. ViT answered yes with a scaling curve: below ~10k images CNNs win; above ~100M (JFT-300M pretraining) ViT wins — the inductive-bias-vs-data trade made quantitative. Patch tokens then became the standard observation representation for everything downstream, including world models.',
  mechanism: [
    'The mechanism is minimal: N = (H/16)·(W/16) patches, linear projection to d dims, learnable position embeddings, standard transformer encoder, a class token or GAP head. The interesting science is the *learned representation analysis*: ViT\'s attention learns locality-like filters in early layers (data teaches what convolution hard-codes), distance-aware attention in mid layers, and global integration late — inductive bias re-emerging from data at sufficient scale.',
    'The unified-token consequence for this program: images and text become the same data type (token sequences), so a single backbone can serve as observation encoder and policy network — the architectural precondition for the multimodal agent stack (k1.5\'s multimodal RL, V-JEPA\'s video latents, DeepSeek-OCR\'s compressed observations).',
  ],
  claims:
    'ViT-H/14 at JFT-300M pretraining exceeded the best CNNs on ImageNet and transfer tasks; the data-scale crossover was demonstrated cleanly; patch-token processing became the vision standard. Reviewed-adjacent classic.',
  limitations: [
    'Data-hungry at small scale — the inductive-bias-free design is a liability below the crossover.',
    'Quadratic patch count: high-resolution images are expensive (later addressed by pyramid/hierarchical ViTs).',
    'Position embeddings for variable resolutions require interpolation machinery.',
  ],
  program:
    'Patch tokens are the standard observation representation for world models on video/camera input — the state format of the visual world-model entries. The lab trains the two-tower alignment over patch-derived embeddings.',
  keyIdea:
    'Images are token sequences: at sufficient pretraining scale, learned attention replaces convolution\'s inductive bias — and vision joins language in one architecture.',
  lab: 'contrastive-alignment',
  diagram: 'contrastive-towers',
  category: 'multimodal',
  prereqs: ['attention-is-all-you-need', 'deep-residual-learning-for-image-recognition'],
  followUps: ['learning-transferable-visual-models-from-natural-language-supervision', 'deepseek-ocr-contexts-optical-compression'],
})

registerNote('learning-transferable-visual-models-from-natural-language-supervision', {
  tldr:
    'CLIP learned vision from natural-language supervision at internet scale: 400M image-text pairs under a symmetric contrastive objective (image embedding close to its caption\'s embedding, far from other captions in batch). The payoff: zero-shot classification — write class names as prompts and classify by cosine similarity — plus strong distribution-shift robustness. The contrastive recipe is the template this atlas\'s value-pretraining reuses.',
  context:
    'Before CLIP, vision models were trained on fixed label sets (ImageNet\'s 1000 classes) — brittle and narrow. Radford et al. (2021) replaced labels with free-form captions, making the supervision space open-ended: any concept nameable in language becomes a class. The zero-shot transfer and robustness results made CLIP the standard vision-language connector of the decade.',
  mechanism: [
    'The objective: symmetric InfoNCE over the batch — for each image, its caption should score highest among the batch\'s captions (and symmetrically for captions among images). Temperature is a learnable parameter; the prompt-engineering dimension (class names as prompt templates like "a photo of a {class}") measurably affects zero-shot accuracy. The learned space is metric — cosine similarity is the interface, which is why CLIP embeddings became the universal retrieval/scoring substrate.',
    'The results worth internalising: zero-shot ImageNet accuracy (76%) within a few points of a fully-supervised ResNet-50 — trained *without seeing ImageNet labels*; and the robustness finding: models trained on web-scale natural data degrade far more gracefully under distribution shift than ImageNet-fitted models — task learning from narrow label sets overfits the benchmark\'s biases in a way broad supervision avoids.',
    'The program relevance: this is the same objective the sheet\'s top decision paper (contrastive value pretraining) uses for states and goals — align (state, goal/outcome) pairs in embedding space so that scoring actions becomes similarity lookup. CLIP is the representation-level proof of concept.',
  ],
  claims:
    'Zero-shot ImageNet 76.2% (ViT-L/14 at scale higher); strong robustness across 7 transfer datasets; foundation of text-to-image generation (as the text side of diffusion conditioning). Reviewed source.',
  limitations: [
    'Web captions are noisy and socially biased — CLIP inherits and encodes them; the paper documents the behaviour on fairness-relevant probes.',
    'Zero-shot accuracy still trails supervised fine-tuning substantially per-compute; CLIP is a representation substrate, not a classifier.',
    'Contrastive learning can miss fine-grained distinctions (binding problems, counting) — documented blind spots.',
  ],
  program:
    'Contrastive alignment is how a compact encoder learns a shared state/goal space — the representation-level template for the sheet\'s top decision paper. The lab trains the two-tower model on toy pairs and probes zero-shot transfer.',
  keyIdea:
    'Contrastive alignment of paired image-text embeddings at massive scale yields representations that classify unseen categories zero-shot from their names.',
  lab: 'contrastive-alignment',
  labFraming: 'Train the two-tower contrastive model on toy pairs and probe zero-shot classification of unseen samples.',
  diagram: 'contrastive-towers',
  category: 'multimodal',
  prereqs: ['an-image-is-worth-16x16-words-transformers-for-image-recognition-at-scale'],
  followUps: ['contrastive-value-pretraining-for-sample-efficient-reinforcement-learning', 'deepseek-ocr-contexts-optical-compression'],
})

registerNote('implicit-curriculum-learning-emerges-in-large-batch-pretraining', {
  tldr:
    'A data-and-schedule paper: curriculum emerges *implicitly* in large-batch regimes — as batch size grows, gradient noise falls and the optimisation dynamics themselves sequence data by difficulty, without any externally imposed ordering. The exact title is unconfirmed; the slot holds the batch-size/curriculum interaction.',
  context:
    'Explicit curricula (easy→hard ordering) have a mixed record in LLM pretraining — often no gain over shuffled training. This slot offers the explanation: the optimisation regime already implements a curriculum, so explicit ordering is redundant or interfering.',
  mechanism: [
    'The mechanism: SGD with noise performs implicit regularization and implicit gradient-ordering — examples whose gradients are large and consistent (learnable, structured) move parameters early; ambiguous/rare examples wait until the representation supports them. Batch size controls noise: small batches = high noise = strong implicit ordering (and slow convergence); large batches = low noise = weak ordering (and fast parallel progress). At the large-batch end, the implicit curriculum fades — so the claimed "emergence in large-batch pretraining" points to the residual, loss-landscape-driven ordering (examples sorted by their gradient\'s alignment with the current parameter state), which survives even at low noise.',
    'The practical upshot for the program: batch size and data ordering are not independent knobs. When training a compact decision module on a small budget, part of what batch size buys is sequencing — and an explicit curriculum should be evaluated *against* the implicit one it may duplicate or disrupt.',
  ],
  claims:
    'The sheet attributes implicit curriculum emergence in large-batch training. Unconfirmed title; the direction connects the curriculum-learning literature with the large-batch scaling results (critical batch size, gradient noise scale).',
  limitations: [
    'The claim is regime-dependent: where exactly implicit ordering dominates vs fades is not cleanly mapped.',
    'LLM pretraining\'s multi-epoch, mixture-based data complicates any single "ordering" notion.',
    'No reviewed primary source for this exact title.',
  ],
  program:
    'Understanding what the optimisation regime already sequences prevents redundant explicit curricula when training decision modules. The optimisation lab\'s schedule view makes the sequencing visible.',
  keyIdea:
    'Large-batch optimisation implicitly sequences training data by difficulty — curriculum is partly an emergent property of the optimisation regime.',
  lab: 'optimizer',
  diagram: 'lr-schedule',
  category: 'optimisation',
  prereqs: ['scaling-laws-for-neural-language-models'],
  followUps: ['curriculum-annealing-data-ordering-effects-at-the-end-of-pretraining', 'gradient-noise-scale-predicts-emergent-capabilities'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('curriculum-annealing-data-ordering-effects-at-the-end-of-pretraining', {
  tldr:
    'The final phase of pretraining — the LR-annealing window — disproportionately shapes what the model retains: data seen during annealing is learned last and remembered best. The slot attributes a measurement of end-of-training data-ordering effects (upweighting target domains during annealing improves them with minimal pre-annealing change) and the memorisation risk of the window. The exact title is unconfirmed.',
  context:
    'The WSD schedule made the stable→decay split a deliberate design surface: the stable phase can be extended arbitrarily, and the decay phase is where the final data mixture gets stamped in. This slot is the data-side analysis of that window.',
  mechanism: [
    'The mechanism: examples seen in the final low-LR phase receive their last significant gradient near a converged representation — they are integrated into the final weights with little subsequent disruption, while earlier data has been partially overwritten by the passage of subsequent updates. The result is a recency gradient in retention, which the mixture can exploit: upweight the domains you care about (or the target deployment distribution) in the annealing window; downweight the ones you are willing to fade.',
    'The risk side: the window also stamps *memorisation* — recent sequences are the ones the model can regurgitate, which matters for contamination detection (the perplexity-asymmetry note) and for privacy. The measurement agenda: retention curves (performance on domain subsets) as a function of when in training each domain appeared, and memorisation rates likewise.',
  ],
  claims:
    'The sheet attributes end-of-pretraining data-ordering effects. Unconfirmed title; the direction is documented in practice (mid-training annealing in Llama 3, domain-upweighting in final phases across frontier reports).',
  limitations: [
    'The effect size depends on schedule shape (cosine\'s long tail vs WSD\'s sharp decay).',
    'Single-run evidence: the annealing window is confounded with LR magnitude — is it recency or low-LR plasticity?',
    'Deliberate domain-stamping risks overfitting the final distribution.',
  ],
  program:
    'When training a compact decision module, the annealing window is where final value/verification behaviours are stamped — the last lever on the training budget. The optimisation lab\'s schedule view makes the window visible.',
  keyIdea:
    'The data seen during the LR-annealing window is learned last and remembered best — end-of-training data ordering is a high-leverage design surface.',
  lab: 'optimizer',
  diagram: 'curriculum',
  category: 'data-tokenisation',
  prereqs: ['warmup-stable-decay-schedules-implicitly-regularize-sharpness'],
  followUps: ['benchmark-contamination-detection-via-perplexity-asymmetry'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('do-androids-laugh-at-electric-sheep-humor-understanding-benchmarks-from-the-new-yorker-caption-contest', {
  tldr:
    'A narrow-capability benchmark built from New Yorker caption-contest materials, testing humour understanding — a domain requiring pragmatic, cultural and visual-context reasoning that broad benchmarks miss. The sheet scores it 1/1: an existence-proof of narrow probing, and simultaneously a caution about narrowness. The exact title is unconfirmed.',
  context:
    'Humour evaluation is a hard-to-fake probe: captions require pragmatic inference, cultural knowledge and image understanding, and (unlike math) cannot be gamed by memorised procedures — at the cost of noisy, subjective labels. The slot\'s value in the iceberg is as the boundary marker of what "evaluation" means.',
  mechanism: [
    'The benchmark structure implied by the caption-contest domain: given a cartoon and candidate captions (real finalists plus distractors), rank or choose — the task is multiple-choice-ish, which keeps evaluation clean, while the required inference is deeply multimodal and pragmatic. The known finding shape from this literature: frontier models outperform crowd-worker averages on explanation-based judging but still trail human experts; the gap is pragmatic/world-knowledge, not formal skill.',
    'For this atlas, the benchmark\'s role is the contrast case: the program\'s evaluation plan (regret, calibration, transition error, counterfactual ranking) is designed to avoid narrow-domain gaming — and this note marks the extreme of the narrowness axis the plan reacts against.',
  ],
  claims:
    'Sheet contribution: narrow language evaluation. Unconfirmed title; the caption-contest benchmark literature (Hessel et al.) documents the model-vs-human gaps described.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Subjective labels make replication and comparison noisy.',
    'Narrow-domain scores generalise poorly — the caution the sheet itself records.',
  ],
  program:
    'A caution anchor: the atlas\'s evaluation metrics are chosen deliberately against this kind of narrowness — the note explains why the program\'s metrics look the way they do.',
  keyIdea:
    'Narrow, hard-to-fake domains probe capabilities broad benchmarks miss — and simultaneously demonstrate the limits of narrow evaluation.',
  lab: 'none',
  diagram: 'contamination',
  category: 'evaluation',
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})
