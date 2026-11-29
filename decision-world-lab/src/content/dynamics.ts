import { registerNote } from '../data/papers'

// Categories: World Models; Evaluation — full research notes for the
// diffusion/energy/decoding papers.

registerNote('denoising-diffusion-probabilistic-models', {
  tldr:
    'DDPM made generation an iterative denoising process: a fixed forward chain corrupts data with Gaussian noise over T steps until only noise remains; a network is trained to predict the noise at each step; sampling runs the chain in reverse. The training objective reduces to weighted noise-prediction MSE — which is why training is so stable — and the framework became the second paradigm of generative modelling alongside autoregression.',
  context:
    'Ho et al. (2020) unified score-based modelling and variational methods, and the follow-on (DDIM, classifier guidance, latent diffusion) made diffusion the dominant image paradigm. For this atlas the important generalisation is conceptual: iterative refinement of a latent toward a target distribution is a *dynamics model in action*, applicable far beyond images.',
  mechanism: [
    'The forward process is fixed and known: q(x_t | x_{t-1}) = N(√(1−β_t) x_{t-1}, β_t I) — closed-form marginal q(x_t | x_0) = N(√ᾱ_t x_0, (1−ᾱ_t) I) lets training sample any noise level directly. The reverse process p_θ(x_{t-1} | x_t) is parameterised as Gaussian whose mean is predicted from x_t; the training loss simplifies to E‖ε − ε_θ(x_t, t)‖² — predict the noise that was added. The simplicity of that objective (regression, not adversarial) is the stability story.',
    'The sampling side: run the reverse chain from pure noise, optionally with guidance (gradient of a classifier or of a score model toward a desired property). The number of steps trades quality against latency (DDIM showed deterministic fast samplers); the score-matching view (predict ∇log p_t(x)) connects diffusion to energy-based models — the same ∇log p that the energy-scoring note exploits from the classifier side.',
    'The generalisation that matters for this program: replace "data distribution" with any target distribution — value estimates under sparse rewards (the latent-reward-diffusion note), plans in latent space, trajectories. Diffusion is a mechanism for refining noisy estimates into calibrated distributions, not just an image prior.',
  ],
  claims:
    'High-fidelity unconditional generation (FIDs competitive with GANs at the time); stable training without adversarial machinery; the framework scaled to latent diffusion and beyond. Reviewed-adjacent classic.',
  limitations: [
    'Sampling cost: many sequential steps (mitigated by distillation/consistency models, which add their own complexity).',
    'Likelihoods are indirect (ELBO-based) — diffusion models are poor density estimators relative to autoregressive models.',
    'Mode coverage vs fidelity trade; guidance can sharpen into mode collapse.',
  ],
  program:
    'The sheet scores DDPM high on the world axis: iterative refinement of a latent is a dynamics model in action. The lab runs the forward/reverse chain with exact scores on a toy mixture — the mechanism with the network replaced by ground truth.',
  keyIdea:
    'Generate by learning to reverse a fixed noising process: predict the noise at each corruption level, then sample by iterative denoising.',
  lab: 'diffusion',
  diagram: 'diffusion-chain',
  category: 'world-models',
  prereqs: [],
  followUps: ['latent-reward-diffusion-denoising-value-estimates-in-sparse-reward-language-agents'],
})

registerNote('latent-reward-diffusion-denoising-value-estimates-in-sparse-reward-language-agents', {
  tldr:
    'A critic-design paper-slot: value estimates in sparse-reward settings are noisy — mostly zeros with rare signals. The attributed idea: treat the value estimate itself as the object of a diffusion process; train a denoiser that recovers the clean value distribution conditioned on state and trajectory features, so the critic outputs denoised, distributional value estimates rather than raw sparse regressions. The exact title is unconfirmed.',
  context:
    'Distributional value heads (quantiles, categorical atoms) preserve return distributions by regression; diffusion critics attack the same problem generatively — learn the *density* of returns by denoising, which handles multi-modality and sparse-support structure more naturally than quantile regression.',
  mechanism: [
    'The construction: define the target as samples of the return distribution G(s) (from rollouts — which is exactly where sparse rewards make the empirical distribution degenerate); train a conditional denoiser ε_θ(g_t, t, s, φ) on noised return samples; at evaluation, sample from noise conditioned on the state/trajectory features to obtain a draw from the learned return distribution — repeat for a distributional estimate. The critic\'s output is then a distribution, enabling risk-sensitive selection (lower-quantile decisions), calibrated uncertainty, and multi-modal return structure (a state with two distinct futures shows two modes, which a scalar critic averages away).',
    'The comparison with quantile critics: quantile regression fits fixed conditional quantiles by pinball loss — robust, cheap, but smooths multi-modality at moderate quantile counts; diffusion captures multi-modality at the cost of sampling steps per estimate and training complexity. Both serve the same program requirement: decisions should consume distributions, not expectations.',
  ],
  claims:
    'The sheet attributes distributional reward estimation via denoising. Unconfirmed title; the direction follows diffusion-for-regression and conditional-density-estimation results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Sampling cost per value query — awkward inside an inner training loop.',
    'Conditional density estimation in high dimensions is hard; the conditioning design determines whether the critic is better than quantile regression in practice.',
  ],
  program:
    'Calibrated value uncertainty under sparse rewards is a core decision-module requirement; this note is the generative-critic answer to the quantile-critic answer. The lab\'s value-denoising view shows noisy estimates collapsing to calibrated distributions.',
  keyIdea:
    'Denoise the value estimate itself: learn to reverse a noising process over return distributions conditioned on state — replacing sparse-reward regression with generative value modelling.',
  lab: 'diffusion',
  labFraming: 'Switch to the value view: watch noisy value estimates denoise into calibrated distributions.',
  diagram: 'diffusion-chain',
  category: 'value-credit',
  prereqs: ['denoising-diffusion-probabilistic-models', 'distributional-value-heads-for-language-model-critics'],
  followUps: ['distributional-value-heads-for-language-model-critics', 'varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('your-classifier-is-secretly-an-energy-based-model-and-you-should-treat-it-like-one', {
  tldr:
    'Any softmax classifier defines an energy-based model for free: E(x,y) = −logit_y(x) makes p(x,y) ∝ exp(−E) a valid joint density, whose marginal p(x) = Σ_y exp(logit_y(x)) is a valid unnormalised density over inputs — so a classifier already carries a calibrated energy landscape usable for out-of-distribution detection, sampling and joint density modelling (JEM trains both with one network).',
  context:
    'Grathwohl et al. (ICML 2020) connected the two largest families of classification and generative modelling. The practical upshot spread through OOD-detection practice (energy scores beat softmax confidence) and the conceptual upshot reshaped how the field reads logits: not as class scores but as an energy landscape.',
  mechanism: [
    'The identity: softmax classification normalises over classes, treating the input as fixed; the energy view normalises over inputs, treating the class as fixed. p(x) ∝ Σ_y exp(logit_y(x)) = exp(−E(x)) with E(x) = −logsumexp(logits). The two views share parameters; softmax cross-entropy trains the conditional p(y|x), while the joint p(x,y) implies a marginal over inputs the classifier never explicitly optimises — and which empirically is *useful but miscalibrated*, which JEM\'s finetuning objective (adding the EBM loss for p(x) to the classification loss) repairs.',
    'The OOD result is the practical payload: E(x) — equivalently the logsumexp of logits — separates in- and out-of-distribution inputs better than max softmax probability, because softmax confidence is invariant to the *scale* of logits (temperature/normalisation artefacts) while energy is not. The JEM training result: the same network, finetuned with both objectives, becomes both a better classifier and a calibrated density model — no architectural change.',
    'The decision-module reading: any candidate-option scorer trained as classification carries a free energy signal — an uncertainty channel it was never asked to produce. Option scoring with calibrated uncertainty (the sheet\'s decision-pillar requirement) may be one finetuning objective away from every classifier in the stack.',
  ],
  claims:
    'Energy scores outperform softmax confidence for OOD detection across vision benchmarks; JEM achieves competitive classification plus calibrated density (improving calibration metrics substantially); sampling from the joint is feasible with short MCMC. Reviewed source.',
  limitations: [
    'JEM training is less stable than plain classification (sharpness-aware objectives, SVD issues on some architectures).',
    'The energy landscape reflects the training distribution — OOD detection degrades under far shifts, like all density methods.',
    'Sampling quality is modest; the EBM is not a competitive generative model without further machinery.',
  ],
  program:
    'Option scoring with calibrated uncertainty is the decision pillar\'s core deliverable; the energy view turns any candidate-scoring network into an uncertainty-aware scorer for free. The lab compares energy vs confidence for OOD and option ranking.',
  keyIdea:
    'A softmax classifier is secretly an EBM: logits define an energy, their logsumexp defines an input density, and both can be trained jointly with no architectural change.',
  lab: 'energy-scoring',
  diagram: 'energy-landscape',
  category: 'value-credit',
  prereqs: [],
  followUps: ['benchmark-contamination-detection-via-perplexity-asymmetry', 'self-contrastive-decoding-via-early-layer-logit-subtraction'],
})

registerNote('benchmark-contamination-detection-via-perplexity-asymmetry', {
  tldr:
    'A contamination-detector design: memorised test items are *order-sensitive* (perplexity collapses on the exact training form, much less on permuted or perturbed variants) while genuine language competence is not — the asymmetry between exact and perturbed perplexity flags contaminated items post-hoc on frozen models. The exact title is unconfirmed.',
  context:
    'Training-data contamination invalidates benchmark results, and membership-inference methods are noisy. This slot\'s signal is attractive because it needs only forward passes and exploits a specific signature of memorisation rather than of general knowledge.',
  mechanism: [
    'The signal: for item x, compute perplexity under the exact sequence and under K perturbations (paraphrase, permutation of interchangeable elements, digit/name substitution). For a genuinely-known item, the model\'s competence produces similar likelihood across variants — language statistics generalise across surface form. For a memorised item, the exact form is dramatically better predicted than any variant: the model stored the sequence, not the content. The asymmetry Δ = PPL(perturbed) − PPL(exact), or the ratio, is the flag statistic; aggregate per-benchmark to estimate contamination rates.',
    'The confound control: high-frequency exact sequences (boilerplate, famous quotes) also show asymmetry without contamination — the detector needs frequency baselines and human review on flagged subsets. The method\'s value is triage: cheap, frozen-model, per-item flags that discount contaminated results in aggregate evaluation — exactly what the atlas\'s evaluation plan needs as a validity gate.',
  ],
  claims:
    'The sheet attributes contamination detection via perplexity asymmetry. Unconfirmed title; the direction is anchored by contamination-detection literature (n-gram overlap, perplexity-based methods) and the order-sensitivity of memorisation.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'High-frequency natural sequences produce false positives; baselines are essential.',
    'Detects exact-form memorisation; semantic contamination (the concept, reworded) is invisible to it.',
  ],
  program:
    'Evaluation validity gates every claim in this program; the sheet\'s evaluation line lists contamination detection among the metrics, and this note is its mechanism. The lab\'s perturbation panel demonstrates the asymmetry signal.',
  keyIdea:
    'Memorised test items are order-sensitive while competence is not — the exact-vs-perturbed perplexity asymmetry flags contamination on frozen models.',
  lab: 'energy-scoring',
  labFraming: 'Perturb items and watch the asymmetry signal separate memorised from genuinely-known content.',
  diagram: 'contamination',
  category: 'evaluation',
  prereqs: ['your-classifier-is-secretly-an-energy-based-model-and-you-should-treat-it-like-one'],
  followUps: ['curriculum-annealing-data-ordering-effects-at-the-end-of-pretraining'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('self-contrastive-decoding-via-early-layer-logit-subtraction', {
  tldr:
    'A decoding-time control: subtract early-layer logits from final-layer logits at each generation step — late-layer factual knowledge minus early-layer plausibility bias — amplifying the knowledge signal and suppressing the over-confident hallucination-prone component, at zero training cost. The exact title is unconfirmed; the mechanism family is the contrastive-decoding line (DoLa etc.).',
  context:
    'Contrastive decoding showed that contrasting logits from two models (expert vs amateur) improves generation; the internal variant contrasts *layers within one model*, using the observation that factual knowledge consolidates in late layers while early layers encode more generic plausibility.',
  mechanism: [
    'The mechanism: at each step compute logits from the final layer L and from an early layer E (dynamic selection of E keeps the "plausibility" role meaningful); decode from the contrasted distribution softmax(logit_L − α·logit_E) (with vocabulary-restricted variants). The interpretation: early layers capture the language-model prior over plausible continuations — the source of fluent-but-false output; late layers carry the context-grounded distribution; subtraction cancels the shared plausibility component, boosting relative weight on context-driven tokens.',
    'The design space: layer choice (static vs dynamic by KL divergence), α (contrast strength), and interaction with sampling temperature. The failure modes mirror all contrastive decoding: overly strong subtraction distorts the distribution (degenerate outputs), and the early/late functional split is an empirical regularity of specific models, not a law.',
  ],
  claims:
    'The sheet attributes improved decoding via early-layer logit subtraction. Unconfirmed title; the direction is anchored by DoLa-style internal-contrast decoding results (factuality benchmarks improving at zero training cost).',
  limitations: [
    'No reviewed primary source for this exact title.',
    'The early/late functional split varies across models and training recipes; hyperparameters do not transfer cleanly.',
    'Contrastive decoding can degrade tasks where plausibility *is* the signal (creative generation).',
  ],
  program:
    'Decoding-time controls are the cheapest decision-module interventions; logit arithmetic shows internal disagreement is a usable signal. The lab\'s subtraction-weight panel shows the distribution reshape live.',
  keyIdea:
    'Subtract early-layer logits from final-layer logits during decoding — late-layer factual knowledge minus early-layer plausibility, at zero training cost.',
  lab: 'energy-scoring',
  diagram: 'energy-landscape',
  category: 'value-credit',
  prereqs: ['your-classifier-is-secretly-an-energy-based-model-and-you-should-treat-it-like-one'],
  followUps: ['shallow-alignment-is-recoverable-from-base-model-logits'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('shallow-alignment-is-recoverable-from-base-model-logits', {
  tldr:
    'Alignment as a thin transform: instruction-tuned behaviour is largely recoverable from the base model\'s logits without retraining — by inferring the "alignment direction" from a small aligned model\'s output head (logit differencing: aligned minus base) and applying it to the base model at inference. If alignment lives in the output head, the backbone\'s capabilities were never changed — only their expression. The exact title is unconfirmed.',
  context:
    'The alignment-tax and logit-differencing literature (UDaL-style alignment-vector work) established that fine-tuning changes output geometry more than representations. This slot holds the systematic version: how much alignment is output-head-thin, and what follows if it is.',
  mechanism: [
    'The mechanism: compute per-token logits from a base model and a small aligned variant on a shared prompt distribution; the difference vector (per vocabulary position, or a low-rank summary of it) is the "alignment direction" — the transform that turns base behaviour into aligned behaviour. Apply it to the base model at inference (logit addition/subtraction) and measure alignment metrics: the attributed result is that a substantial fraction of aligned behaviour is recovered — the alignment is expressible as a logit-space transform, i.e., shallow.',
    'The two-sided implication: efficiency — alignment as a thin swappable layer (one base, many alignment deltas, hot-swapped per deployment — the same architecture as LoRA-for-behaviour); safety — alignment removal is cheap too: the same arithmetic that adds alignment can subtract it, and "refusal behaviour" becomes a removable direction unless protected structurally. Both consequences are documented in the jailbreak/abliteration literature from the negative side.',
  ],
  claims:
    'The sheet attributes recovery of shallow alignment from base logits. Unconfirmed title; the direction is anchored by logit-differencing and alignment-vector studies.',
  limitations: [
    'No reviewed primary source for this exact title.',
    '"Recoverable" is partial: deep behavioural changes (reasoning training, safety-critical refusals) resist logit-space repair.',
    'The alignment direction is distribution-dependent — a transform fitted on one prompt distribution degrades off it.',
  ],
  program:
    'If alignment is a logit-space delta, decision-module behaviour can be stored and swapped as a vector — the same arithmetic as the task-vector note, applied to behaviour. The lab\'s subtraction panel demonstrates behaviour flipping.',
  keyIdea:
    'Alignment is a thin transform of the output distribution, recoverable by logit arithmetic — the backbone was never changed, only its expression.',
  lab: 'energy-scoring',
  diagram: 'task-vector',
  category: 'value-credit',
  prereqs: ['self-contrastive-decoding-via-early-layer-logit-subtraction', 'weight-space-arithmetic-for-zero-shot-skill-composition'],
  followUps: ['constitutional-ai-harmlessness-from-ai-feedback'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})
