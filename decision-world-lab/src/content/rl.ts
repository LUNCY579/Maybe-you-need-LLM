import { registerNote } from '../data/papers'

// Category: Policy Optimisation & RLVR — full research notes.

registerNote('proximal-policy-optimization-algorithms', {
  tldr:
    'PPO turned policy gradient methods into a reliable industrial tool by replacing the raw policy-gradient step with a clipped surrogate on the probability ratio between old and new policies. The clip makes the objective flat wherever an update would move the policy too far from the data-collecting policy, which is what allows several epochs of reuse per batch without collapse. Paired with a value critic, entropy bonus and generalised advantage estimation, it became the default optimiser for RLHF and the reference point every LLM-RL system defines itself against.',
  context:
    'By 2017 the policy-gradient family had a reliability problem: vanilla REINFORCE is high-variance, TRPO\'s trust-region second-order machinery is heavy to implement, and off-policy methods (DDPG, ACER) are brittle. Schulman et al. asked for the simplest algorithm that keeps TRPO\'s stability guarantee in spirit: first-order, one clipped term, no KL penalty needed in most configurations (the clipped objective alone suffices empirically). PPO answered that, and its simplicity is precisely why it spread: it is the policy optimiser that a small team can implement correctly.',
  mechanism: [
    'The core object is the ratio r(θ) = π_θ(a|s) / π_θ_old(a|s) between the current and the behaviour policy on the taken action. The surrogate L^CLIP = E[min(r·A, clip(r, 1−ε, 1+ε)·A)] is maximised, where A is the advantage estimate (usually GAE: an exponentially-weighted combination of TD residuals that trades bias against variance with one parameter λ). When the advantage is positive, the objective stops improving once r exceeds 1+ε; when negative, once r drops below 1−ε. The gradient literally vanishes at the boundary — the update is self-limiting.',
    'Around that core sit the standard companions: a value-function critic trained by squared error on λ-returns (optionally with clipping on the value target too, from the RLHF practice), an entropy bonus S[π_θ] to prevent premature determinism, advantage normalisation per minibatch, and K epochs of reuse over the same batch. The paper\'s ablations showed clipping alone captures most of TRPO\'s benefit; the KL-penalised variant L^KLPI is a fallback when clipping interacts badly with value clipping.',
    'The subtle part worth internalising is why clipping approximates a trust region without ever computing one: the flat regions of the surrogate mean the effective step size adapts to the data — small ratios (safe directions) update fully, large ratios (aggressive directions) freeze. It is a pessimistic bound in the same spirit as lower bounds in conservative policy iteration, arrived at by construction rather than proof.',
  ],
  claims:
    'On Atari and continuous-control benchmarks PPO matched or exceeded optimised baselines (A2C, TRPO, cross-entropy method) with far less implementation effort, and ablations showed the clipped surrogate (not the KL penalty or value clipping) carries the stability. The evaluation sheet records it as reviewed-adjacent classic literature with a 9/7 decision/world split.',
  limitations: [
    'The ε trust region is in probability space, not parameter space — hyperparameter sensitivity re-enters through value-function quality and λ, and PPO is notoriously sample-hungry relative to off-policy methods on low-dimensional control.',
    'For LLM-RL, the critic that PPO requires is itself a large model whose estimation error over long horizons is a primary source of instability — the pressure that produced GRPO, DAPO and the whole critic-free line.',
    'Clipping only bounds per-token ratio drift; it does nothing about reward-model error, which is where alignment-pathology papers pick up.',
  ],
  program:
    'PPO is the reference decision-module optimiser: a policy head over a state encoding, a critic estimating return, and a self-limiting update rule. In this atlas it is the baseline mode of the Policy Optimisation Lab — every RLVR paper here either tunes PPO\'s knobs (DAPO), removes its critic (GRPO), or replaces the preference reward behind it (DPO). Its clipped-surrogate picture is also the cleanest visual explanation of why RLHF training is stable at all.',
  keyIdea:
    'Maximise min(r·A, clip(r, 1−ε, 1+ε)·A): make the objective itself refuse improvement beyond a probability-ratio trust region, so reused batches cannot destabilise the policy.',
  lab: 'policy-gradient',
  labFraming:
    'Select "PPO (clipped ratio)" mode: the lab implements the clip on the taken action\'s probability ratio; toggle clip-higher to see DAPO\'s entropy-preserving widening of the upper bound.',
  diagram: 'ppo-clip',
  category: 'rlvr',
  prereqs: [],
  followUps: ['deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale', 'deep-reinforcement-learning-from-human-preferences'],
})

registerNote('dapo-an-open-source-llm-reinforcement-learning-system-at-scale', {
  tldr:
    'DAPO is the open engineering answer to "why does PPO-style RLVR quietly underperform at scale". It fixes four failure modes that each look minor in isolation and compound in practice: entropy collapse (fixed by decoupling the upper clip bound), zero-advantage groups that waste compute and add gradient noise (fixed by dynamic resampling), per-sample loss normalisation that under-trains long correct chains (fixed by token-level normalisation over the whole batch), and truncation rewards that poison batches with garbage continuations (fixed by soft overlong shaping). The released recipe trained a 32B model to state-of-the-art AIME performance with about a third of the rollout tokens of the R1-style baseline.',
  context:
    'After DeepSeek-R1 showed that pure RLVR works, replication attempts mostly underperformed the published numbers, and the community lacked a documented map of which knobs mattered. DAPO (from ByteDance/Tsinghua collaborators, building on verl) is that map: an ablation-first paper where each fix is introduced and measured, and the final system is the composition. It is the most-copied engineering baseline for open RLVR stacks in 2025.',
  mechanism: [
    'Clip-higher: standard PPO clips the ratio to [1−ε, 1+ε] with the same ε on both sides. For low-probability tokens (the ones exploration must eventually pick), the upper bound saturates their probability growth almost immediately — a few updates push p(a) past (1+ε)·p_old and the gradient dies, so entropy collapses and the policy locks in. Decoupling the bounds — clipping at 1−ε_low below but 1+ε_high above, with ε_high > ε_low — lets rare tokens keep growing. Empirically entropy stays flat instead of decaying to a degenerate distribution.',
    'Dynamic sampling: in group-relative training, if all G rollouts of a prompt receive reward 0 or all receive reward 1, every advantage is exactly zero and the group contributes nothing except noise and compute. DAPO over-samples: keep training until a batch contains only prompts whose groups have non-zero standard deviation, discarding the degenerate ones. This also acts as an implicit curriculum — effective gradient concentrates on prompts of intermediate difficulty.',
    'Token-level policy-gradient loss: PPO implementations typically average the loss within each sample (sequence), then across samples, which gives every response equal weight regardless of length. A 600-token correct solution then contributes the same gradient mass as a 20-token one; long chains of reasoning — exactly what RLVR is supposed to strengthen — are systematically down-weighted. DAPO normalises by the total number of tokens in the batch instead, so tokens of long correct responses carry proportionate weight.',
    'Overlong reward shaping: responses truncated at the context limit receive a negative reward that also pollutes the truncated region\'s tokens with "punishment" gradients for text that may be perfectly fine. DAPO applies a soft penalty that ramps up only over a buffer region before the limit and masks the loss on truncated tokens.',
  ],
  claims:
    'On AIME 2024 with DeepSeek-R1-Distill-Qwen-32B, the composed system (dubbed DAPO) reached ~50 points average accuracy, outperforming the R1 recipe baseline by ~11 points while using ~33% fewer rollout tokens. Each fix is individually ablated; clip-higher and dynamic sampling carry the largest single effects. The sheet scores it 8/6 and notes the recipe is open.',
  limitations: [
    'All four fixes are empirical regularisations of a known family — none addresses the underlying credit-assignment problem; long-horizon variance (the VARL/reward-folding concerns) remains.',
    'Dynamic sampling makes the effective batch composition non-stationary across training (it favours medium-difficulty prompts), which interacts with curriculum design in ways the paper documents only partially.',
    'Verified-reward domains only: the recipe assumes programmatic checkers; transferring to fuzzy domains reintroduces the reward-model pathologies DAPO avoided.',
  ],
  program:
    'This is the operating manual for the atlas\'s central experiment — training a verified decision module. In the lab, each fix is a toggle: watch entropy survive clip-higher, gradient variance fall under dynamic sampling, and long-chain credit appear under token-level normalisation.',
  keyIdea:
    'At scale, RLVR fails through four small compounding leaks — entropy collapse, zero-advantage groups, per-sample normalisation, truncation rewards — and each has a cheap, targeted fix.',
  lab: 'policy-gradient',
  labFraming: 'Toggle the four DAPO fixes on the toy RLVR task and watch which one rescues training.',
  diagram: 'grpo-group',
  category: 'rlvr',
  prereqs: ['proximal-policy-optimization-algorithms', 'deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['entropic-rollout-pruning-for-efficient-group-policy-optimization', 'rethinking-group-baselines-in-critic-free-policy-optimization', 'kimi-k1-5-scaling-reinforcement-learning-with-llms'],
})

registerNote('token-level-advantage-shaping-for-reinforcement-learning-with-verifiable-rewards', {
  tldr:
    'A credit-assignment paper for RLVR: the flat broadcast of one outcome advantage across every token of a response is replaced by a shaped, per-token advantage — weighting tokens by their estimated contribution to the verified outcome. Pivotal reasoning steps receive most of the gradient; boilerplate receives little. The sheet flags the exact title as unconfirmed; the description reflects the contribution the sheet attributes to it, and the mechanism is the token-level analogue of classical per-step advantage shaping.',
  context:
    'Group-relative RLVR (GRPO family) inherits a coarse credit assignment from REINFORCE: reward at the end, broadcast to all tokens. Classical RL solved this decades ago with baselines, GAE and per-step critics; the LLM analogue is hard because a "step" is a token inside an autoregressive distribution and the environment (the verifier) only speaks at the end. This paper-slot occupies the position of that fix in the iceberg.',
  mechanism: [
    'Formally, the update is Σ_t A_t·∇log π(a_t|s_<t) instead of Σ_t A·∇log π(a_t|s_<t) with a single A. The shaping function chooses A_t from any signal correlated with token importance: counterfactual probability change (the Policy-Lensing view), a critic\'s per-token value estimate, entropy or information-gain measures, or attention-based attribution. The design constraints are known from classical work: shaping must not change the optimal policy (potential-based shaping is the safe class), and per-token weights add variance that must themselves be controlled.',
    'The connection to variance: a broadcast advantage applied over T tokens has gradient variance growing with T; a shaped advantage that concentrates mass on k≪T pivotal tokens reduces effective variance roughly k/T-fold, at the price of bias if the shaping is mis-attributed. That trade is exactly the one the variance-aware entry makes explicit.',
  ],
  claims:
    'The sheet\'s attributed claim: faster learning and lower gradient variance than flat broadcast, with gains growing in trajectory length. No reviewed primary source exists for this exact title; the established literature implementing this idea includes process-reward-weighted updates and counterfactual-token attribution methods.',
  limitations: [
    'Bad attribution actively teaches wrong credit — a mis-shaped signal is worse than a flat one because it is confidently wrong per token.',
    'Shaping functions that use the policy\'s own statistics can create feedback loops (the tokens the policy favours get more credit), a self-reinforcement pathology.',
    'Potential-based shaping theory does not transfer cleanly to autoregressive sequence models; the safe-shaping conditions are an open problem.',
  ],
  program:
    'Credit assignment is the decision pillar\'s core question — which action caused the outcome — posed at token resolution. This note sits between the coarse broadcast (GRPO) and the finest attribution (Policy Lensing), and its lab toggle in the Policy Optimisation Lab makes the speed/variance trade visible directly.',
  keyIdea:
    'Replace the single broadcast advantage with a per-token shaped advantage so gradient mass concentrates on the tokens that caused the verified outcome.',
  lab: 'policy-gradient',
  labFraming: 'Enable "Per-step advantage shaping" and compare learning speed and entropy against flat broadcast.',
  diagram: 'credit-hierarchy',
  category: 'rlvr',
  prereqs: ['deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models'],
  followUps: ['policy-lensing-token-level-credit-assignment-through-counterfactual-logit-attribution', 'hierarchical-credit-assignment-for-multi-turn-agentic-reinforcement-learning', 'varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning'],
  caveat:
    'The evaluation sheet could not confirm this exact title in targeted searches. The note describes the mechanism the sheet attributes to the title; the idea is represented in published counterfactual and process-weighted credit-assignment work.',
})

registerNote('varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning', {
  tldr:
    'A variance-treatment paper for long-horizon RLVR: treat the variance of the return signal as a first-class quantity, estimate it per state/token/group, and let it modulate updates — down-weighting noisy signals, amplifying trustworthy ones. The sheet flags the exact title as unconfirmed; the note describes the attributed mechanism.',
  context:
    'Outcome rewards over long reasoning chains make gradient variance scale brutally: the same ±1 signal is diffused over thousands of tokens, group baselines are estimated from few correlated samples, and the effective signal-to-noise of the update falls with horizon. Variance reduction is the oldest tool in RL (baselines, control variates, trust regions); this slot asks for it to be *estimated and used*, not merely mitigated implicitly.',
  mechanism: [
    'The estimable object is Var[G | s, a] — the variance of returns conditional on a state-action. Sources: multiple rollouts per state (expensive but unbiased), the critic\'s residual statistics (cheap, biased), or a learned variance head (distributional critics give this for free — the quantile spread is a variance estimate). Once estimated, three uses exist: normalisation (divide advantages by a per-state σ estimate — a localised version of advantage whitening), weighting (multiply the learning rate per sample by inverse variance — precision weighting, as in Kalman filtering), and scheduling (expand the trust region where variance is low, shrink where high).',
    'The information-theoretic framing: an update\'s value is E[gain]/sqrt(Var) — the same ratio that defines signal-to-noise. Variance-aware RL makes that ratio the explicit quantity being optimised by the *update policy*, on top of the environment objective.',
  ],
  claims:
    'The sheet attributes stabilised long-horizon training and better sample efficiency. Unconfirmed title; classical variance-reduction results (GAE, baselines, SVRG-style control variates) support the direction but the specific LLM-RLVA claims await a reviewed source.',
  limitations: [
    'Variance estimates from few rollouts are themselves high-variance — the estimator needs more data than the mean, so the technique pays an exploration tax.',
    'Precision weighting can systematically down-weight hard-but-important states (they are high-variance precisely because they are uncertain), creating a self-avoiding curriculum that dodges difficulty.',
    'Interaction with entropy bonuses is subtle: entropy inflation raises variance, so naive joint tuning fights itself.',
  ],
  program:
    'Uncertainty-aware value estimation is a pillar requirement: a decision module should know how sure its advantage signal is before committing compute. The lab\'s variance-aware toggle demonstrates the precision-weighting principle on a toy task.',
  keyIdea:
    'Estimate the variance of the return signal and let it modulate every update — noisy signals are discounted, reliable ones amplified.',
  lab: 'policy-gradient',
  diagram: 'value-distribution',
  category: 'rlvr',
  prereqs: ['distributional-value-heads-for-language-model-critics'],
  followUps: ['reward-folding-stabilizing-long-horizon-rlvr-via-entropic-advantage-compression', 'distributional-value-heads-for-language-model-critics'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('entropic-rollout-pruning-for-efficient-group-policy-optimization', {
  tldr:
    'An adaptive-compute paper applied to the rollout stage of training: use the policy\'s entropy as the signal for how many rollouts a prompt deserves. High entropy (genuine uncertainty) earns a full group; low entropy earns a trimmed one, because confident rollouts are nearly duplicates that add no information. The sheet flags the title as unconfirmed.',
  context:
    'Group-relative training made the critic free but made sampling the cost centre: G rollouts per prompt, most statistically redundant when the policy is confident. This slot mirrors what adaptive-compute methods did for inference (mixture-of-depths, early exit) — allocate compute by uncertainty — moved back into the training loop.',
  mechanism: [
    'The information-theoretic justification: rollouts estimate E[r | x] for the baseline. When the policy is nearly deterministic, rollouts are i.i.d. copies and the estimator\'s value saturates — the marginal information of the k-th rollout falls with the policy\'s confidence. Entropy H(π(·|x)) is a computable proxy for that marginal value. The schedule: sample n_min rollouts, estimate H; if H > θ_high expand to n_max; if H < θ_low stop at n_min. Budget saved on confident prompts funds expanded groups on uncertain ones — the same total compute, better allocated.',
    'The subtlety: entropy of the token distribution is not the entropy of the trajectory distribution; a model can be token-confident yet trajectory-uncertain (committing early to one of several long plans). Trajectory-level proxies (disagreement between rollouts\' answers) are the safer signal, and the paper-slot\'s "entropic" framing is best read as that disagreement measure.',
  ],
  claims:
    'The sheet attributes cheaper rollouts at equal learning quality. Unconfirmed title; the mechanism is consistent with adaptive-sampling results in RL and with the dynamic-sampling ablation in DAPO (which shows degenerate groups are common enough to matter).',
  limitations: [
    'Entropy-pruned groups shrink the baseline\'s sample size exactly where prompts are borderline — the estimates most in need of precision.',
    'Entropy is gameable by the policy: degenerate confidence is a known RLVR pathology, and pruning by entropy rewards early confidence unless paired with an anti-collapse term.',
    'Variable group sizes complicate advantage normalisation across the batch.',
  ],
  program:
    'A decision module that knows its own entropy can allocate test-time compute rationally; this note applies the same principle to training rollouts. The Policy Optimisation Lab\'s group-size control approximates the budget reallocation.',
  keyIdea:
    'Spend rollout compute where the policy is uncertain: entropy (or rollout disagreement) prices the marginal information of the next sample.',
  lab: 'policy-gradient',
  diagram: 'overthinking',
  category: 'rlvr',
  prereqs: ['deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale'],
  followUps: ['overthinking-tokens-measuring-wasted-compute-in-reasoning-models', 'sparse-mixture-of-depths-transformers-for-long-context-reasoning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('rethinking-group-baselines-in-critic-free-policy-optimization', {
  tldr:
    'A baseline-estimator paper for critic-free RLVR: the group mean is not sacred. It is a Monte-Carlo estimate of value whose bias/variance profile depends on the statistic chosen (mean, median, best-of-N, variance-shrunk, EMA-across-prompts) and on rollout correlation. The sheet flags the title as unconfirmed; the note treats the estimator choice as the design surface.',
  context:
    'GRPO replaced PPO\'s critic with the group mean and won on memory and simplicity; DAPO then showed the groups themselves need curation. The remaining free choice is the statistic — and each choice embodies a different assumption about the reward distribution\'s shape (symmetric? heavy-tailed? bimodal-correct/incorrect?).',
  mechanism: [
    'The mean is optimal for squared-error loss but is dragged by outliers and is zero-information for all-success/all-fail groups. The median is robust to heavy tails and to reward-hacking outliers (one hacked rollout of reward 10 drags a 5-rollout mean by 2.0 but the median not at all). Best-of-N as baseline converts the update into "beat your group\'s best" — a relative-improvement signal that is aggressive early and starving late. A variance-shrunk estimate (shrink the group mean toward a running cross-prompt prior with weight n/(n+κ)) injects the missing data for small groups. An EMA across prompts sharing a skill gives a skill-level baseline — halfway back to a critic, but structured.',
    'Each choice also changes the *effective objective*: mean-baseline optimises expected reward; median-baseline optimises a quantile-like functional; best-of-N optimises the max — the same menu of functionals as distributional value heads, viewed from the baseline side. The unifying view: the baseline is the critic\'s stand-in, so critic-free is really critic-*implicit*, and the estimator is the model.',
  ],
  claims:
    'The sheet attributes better RLVR baseline estimation. Unconfirmed title; the supporting literature includes GRPO variant analyses (Dr. GRPO\'s length-bias correction, DAPO\'s dynamic sampling) which document exactly these estimator effects.',
  limitations: [
    'Robust statistics trade bias for variance — the median discards information that the mean would use when the distribution is well-behaved.',
    'Cross-prompt EMA baselines introduce non-stationarity (the prior moves as training proceeds) which can mask or mimic real learning.',
    'No estimator fixes correlated rollouts: samples from one policy are dependent, and the effective sample size is far below G.',
  ],
  program:
    'The baseline is the critic\'s stand-in in every compact decision module; this note is the menu of estimators the lab exposes — each switchable on identical rollouts to compare learning curves directly.',
  keyIdea:
    'Critic-free is critic-implicit: the group baseline is a Monte-Carlo value estimator, and choosing its statistic is choosing your critic.',
  lab: 'policy-gradient',
  labFraming: 'Switch baseline estimators (group mean / median / best-of-N) on the same rollout stream.',
  diagram: 'grpo-group',
  category: 'rlvr',
  prereqs: ['deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models'],
  followUps: ['dapo-an-open-source-llm-reinforcement-learning-system-at-scale', 'varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('reward-folding-stabilizing-long-horizon-rlvr-via-entropic-advantage-compression', {
  tldr:
    'A long-horizon stability paper: as trajectories grow, per-token advantage signals accumulate noise and drift; "reward folding" compresses the long advantage sequence into a few sufficient statistics (entropy-compressed aggregates) before the gradient ever sees it, keeping updates stable as horizons scale. The sheet flags the title as unconfirmed.',
  context:
    'Two forces destabilise long-horizon RLVR: the variance scaling discussed in VARL, and a subtler signal-processing one — per-token advantages are a high-dimensional signal whose low-frequency content (the trajectory-level credit) is what matters, while its high-frequency content (token-level noise) is what destabilises. Folding is a compression-before-gradient design, analogous to pooling in signal processing.',
  mechanism: [
    'Formally: replace Σ_t w_t·A_t·∇log π with Σ_j φ_j(A_1..T)·∇log π(S_j) where S_j are folded segments and φ_j are sufficient statistics (segment means, entropy-weighted sums, quantiles). The sufficient-statistic requirement is the safety condition — a statistic that preserves the information the gradient needs (total credit per segment) discards only noise. Entropy enters as the compression criterion: segments whose token-level advantage distribution is high-entropy (uninformative) fold harder; low-entropy pivotal segments stay unfolded.',
    'The connection to the rest of the atlas: this is the training-loop version of KV-cache eviction — both are policies for what detail a bounded-gradient (bounded-memory) system retains about a long past. Both are judged by downstream quality, not compression ratio.',
  ],
  claims:
    'The sheet attributes stable long-horizon RLVR training. Unconfirmed title; the supporting direction includes advantage normalisation practice, segment-level returns in hierarchical RL, and gradient-norm control results.',
  limitations: [
    'Folding granularity is a new hyperparameter with a bias/variance character: too coarse loses token-level credit (back to broadcast), too fine keeps the noise.',
    'Entropy-based compression is adversarially gameable in the same way as entropy rollout pruning — the policy can shape its token-entropy distribution.',
    'No published evidence yet ties the specific mechanism to long-horizon stability at scale.',
  ],
  program:
    'Long-horizon stability is the shared failure mode of every decision module trained on extended trajectories; folding is the signal-level remedy, complementing VARL\'s estimation-level and DAPO\'s optimiser-level fixes. The lab\'s horizon and shaping controls illustrate the trade.',
  keyIdea:
    'Compress a long, noisy advantage sequence into sufficient per-segment statistics before it touches the gradient — denoise the signal, not the policy.',
  lab: 'policy-gradient',
  diagram: 'credit-hierarchy',
  category: 'rlvr',
  prereqs: ['varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning', 'token-level-advantage-shaping-for-reinforcement-learning-with-verifiable-rewards'],
  followUps: ['kimi-k1-5-scaling-reinforcement-learning-with-llms'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('contrastive-reinforcement-pretraining-next-token-prediction-as-implicit-policy-optimization', {
  tldr:
    'A framing paper: next-token prediction is a degenerate policy-gradient objective — imitation of the data policy on expert states — and reading it that way makes the pretraining/RL gap a standard distribution-shift problem. The sheet flags the title as unconfirmed; the note develops the equivalence and its consequences.',
  context:
    'The RL community has long known behaviour cloning is imitation under a log-likelihood objective; the LLM community rarely uses that lens when discussing pretraining. This slot sits at the junction: what exactly does the cross-entropy objective optimise as a *policy* objective, and what does that imply about what RL must add?',
  mechanism: [
    'Two equivalences carry the argument. First, maximum-likelihood on expert trajectories is policy gradient with advantage A = 1 on visited (s,a) pairs and no off-policy correction — it optimises the data distribution match, not return. Second, the RL fine-tuning stage changes the *state distribution*: pretraining trains on states the teacher visited; inference visits states the student itself creates. Compounding error (the imitation-learning gap) is then the same covariate shift known from Dagger analyses — and outcome-RL\'s real contribution is partly restoring on-policy-ness, partly injecting return sensitivity.',
    'The contrastive qualifier in the title suggests the sharpened view: cross-entropy is a contrastive objective between the observed token and the full vocabulary — an implicit "chosen vs rejected" structure at every position. Read that way, pretraining already performs DPO-like contrastive updates at the token level; the RL stage\'s novelty is the *outcome* conditioning of that contrast, not the contrastive machinery itself.',
  ],
  claims:
    'The sheet attributes an implicit-RL reading of the pretraining objective. Unconfirmed title; the equivalence is folklore-supported by behaviour-cloning theory, DPO\'s log-ratio view, and analyses of the pretraining/RL gap in reasoning models (e.g. the R1-Zero ablations).',
  limitations: [
    'The equivalence is exact only for the likelihood part; token-level "advantages" of 1 carry no return information, so the analogy must not be over-read as "pretraining already does RL".',
    'Multi-epoch training on the same data breaks the on-policy imitation story (the model sees states it could not have generated).',
    'The framing suggests but does not construct objectives that mix next-token and outcome signals — that construction is the open problem.',
  ],
  program:
    'The program\'s decision pillar starts from a pretrained "policy"; this note defines what that starting point is and is not, which determines what the RL stage must add. The lab\'s imitation-vs-outcome weighting toggle is the practical version.',
  keyIdea:
    'Next-token prediction is imitation-as-policy-gradient; the pretraining/RL gap is covariate shift plus missing return signal — nothing more mysterious.',
  lab: 'policy-gradient',
  diagram: 'cot-compute',
  category: 'rlvr',
  prereqs: ['language-models-are-few-shot-learners'],
  followUps: ['understanding-r1-zero-like-training-a-critical-perspective', 'direct-preference-optimization-your-language-model-is-secretly-a-reward-model'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning', {
  tldr:
    'DeepSeek-R1 is the demonstration that large-scale reasoning behaviour can be elicited by pure reinforcement learning on programmatically verifiable rewards — no preference model in the core loop. R1-Zero trains the base model directly with GRPO against rule-checked correctness (math answers, unit tests) plus format rewards; over training, response length grows, self-verification and reflection appear, and performance on competition math rises continuously. The released R1 adds a readable chain-of-thought and light alignment via a cold-start SFT stage before RL.',
  context:
    'The field\'s 2023–24 assumption was that reasoning quality needed dense supervision or distillation from stronger teachers. R1-Zero is the controlled counterexample: the same base model, no SFT, only outcome verifiers — and reasoning behaviours emerge. The Nature publication (2025) documents the recipe and the pathologies (language mixing, readability collapse) that motivate the cold-start stage of the final R1.',
  mechanism: [
    'The reward design is the whole trick: rule-based verifiers give a binary outcome signal that is (a) exactly aligned with the target capability, (b) impossible to hack in the reward-model sense (the checker is the objective), and (c) sparse enough to require genuine search. Format rewards (a well-formed <think> block) are the only dense component. GRPO supplies the optimiser: per prompt, a group of rollouts, group-normalised advantages, no critic, KL toward the reference for stability.',
    'The emergent dynamics are worth understanding as an evolutionary process over response distributions: variants that check their own work and backtrack survive the verifier more often; the policy gradient reinforces those variants; response length grows because longer chains win more often — until the growth itself becomes a pathology (overthinking) requiring later length penalties (as in DAPO/k1.5). The "aha moment" the report describes is this feedback loop becoming visible in the training curves.',
    'The two-stage release recipe: (1) cold-start SFT on a small set of high-quality long-CoT examples to fix readability and language mixing; (2) reasoning-oriented RLVR; (3) rejection-sampled SFT on the RL model\'s own best outputs across all task types; (4) a final RL stage mixing verifiable rewards with human-preference rewards for helpfulness/harmlessness. Each stage exists to patch a specific observed failure — the pipeline is a sequence of patches, not a unified theory.',
  ],
  claims:
    'R1 matches OpenAI-o1 on math/code benchmarks among open models; R1-Zero demonstrates pure-RL emergence of reflection and verification behaviours; distillation of R1 into small dense models outperforms direct small-model RL at equal scale. Reviewed source (Nature 2025).',
  limitations: [
    'Verifiable domains only — the core loop cannot define "good writing" programmatically, which is why the final stage re-imports preference rewards with all their pathologies.',
    'Overthinking and language-mixing pathologies are managed, not solved; length behaviour requires external penalties.',
    'Emergence claims are base-model-dependent: the R1-Zero analysis line shows much of the "emergent" behaviour is amplification of base-model priors, not creation.',
  ],
  program:
    'The flagship of the verified-decision pillar and the atlas\'s reference point: an agent whose action quality is scored by a programmatic verifier, optimised by a critic-free policy method. Its reward-design lesson (verifier-as-objective) is the program\'s central engineering principle.',
  keyIdea:
    'Programmatic outcome verifiers + group-relative policy optimisation are sufficient to grow extended reasoning from a base model — the verifier is the objective, not a proxy.',
  lab: 'policy-gradient',
  labFraming: 'Switch the reward source to "verified outcome" mode: the checker scores rollouts, group-relative advantages drive updates.',
  diagram: 'grpo-group',
  category: 'rlvr',
  prereqs: ['deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models', 'chain-of-thought-prompting-elicits-reasoning-in-large-language-models'],
  followUps: ['understanding-r1-zero-like-training-a-critical-perspective', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale', 'lets-verify-step-by-step'],
})

registerNote('deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models', {
  tldr:
    'DeepSeekMath contributed two things to this atlas: GRPO — the critic-free group-baseline policy optimiser that became RLVR\'s standard — and evidence that large-scale targeted math pretraining (120B curated tokens from Common Crawl, selected by a fastText classifier trained on a small seed set) lets a 7B model reach competition-level reasoning. GRPO halves PPO\'s memory by deleting the critic and uses the group mean reward as the baseline.',
  context:
    'Pre-2024, the standard answer to "how do you RL-train a 7B model on math" was a PPO stack with a 7B critic — doubling memory and introducing the critic\'s estimation error over long solution traces. GRPO is the simplification that made group-based RLVR the default: sample G responses per prompt, score them (by reward model here, later by verifiers), baseline with the group mean.',
  mechanism: [
    'GRPO\'s objective per prompt: A_i = (r_i − mean(r)) / std(r) for each response i in the group of G, then the PPO-style clipped update on those advantages. Three properties matter: (1) the baseline is computed from data you already paid for — no value network, no GAE; (2) the normalisation makes the objective prompt-local — a hard prompt and an easy one contribute comparable gradient scales; (3) it inherits PPO\'s trust-region behaviour via the same clip. The cost: G× more inference per update, and a baseline that is zero-information on degenerate groups (DAPO\'s target).',
    'The pretraining pipeline is the other half: iterative classification-based curation of Common Crawl (train fastText on seeds → classify web scale → retrain on classified data), producing a math corpus 7× larger than prior open efforts; then SFT and RL on top. The iteration loop is the general recipe for domain-targeted pretraining at small-team scale.',
  ],
  claims:
    'DeepSeekMath-7B exceeds much larger open models on GSM8K/MATH and is competitive on competition-level benchmarks; GRPO is shown to match PPO\'s reward-model-based gains with roughly half the compute. Reviewed source.',
  limitations: [
    'The group baseline is biased when G is small or rollouts are correlated; degenerate groups carry zero information (later fixed by dynamic sampling).',
    'The reward model in the original GRPO is still a learned proxy — R1 later replaces it with verifiers in the domains where that is possible.',
    'Math-specific pretraining gains do not automatically transfer to other reasoning domains.',
  ],
  program:
    'GRPO is the atlas\'s critic-free optimiser of record — the "group mean" mode of the Policy Optimisation Lab — and the paper is the bridge between classical PPO and the RLVR line. Its pretraining pipeline is the data-side template for building a domain decision module on a small budget.',
  keyIdea:
    'Replace the learned critic with the mean reward of a sampled group — a free, prompt-local Monte-Carlo baseline that made LLM-RL practical.',
  lab: 'policy-gradient',
  labFraming: 'Select the "group mean (GRPO)" baseline mode; compare against REINFORCE and PPO modes on identical rollouts.',
  diagram: 'grpo-group',
  category: 'rlvr',
  prereqs: ['proximal-policy-optimization-algorithms'],
  followUps: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale', 'rethinking-group-baselines-in-critic-free-policy-optimization'],
})

registerNote('kimi-k1-5-scaling-reinforcement-learning-with-llms', {
  tldr:
    'Kimi k1.5 is the scaling recipe for RL with LLMs, with one central idea: treat the *context horizon* of RL training as a curriculum variable. Long-context RL — rollouts up to tens of thousands of tokens, drawn through a short-to-long curriculum with partial-rollout continuation from checkpointed states — trains the policy to plan and backtrack over long horizons rather than only to answer short questions. The system pairs this with policy-optimisation simplifications (no critic, an online-mirror update) and length penalties against reward hacking through verbosity.',
  context:
    'After R1 established RLVR, two scaling directions existed: more prompts (data scaling) and longer reasoning (horizon scaling). k1.5 is the cleanest published statement of the second direction, with the engineering that makes 100k-token rollouts trainable: off-policy partial rollouts reused across steps, mirror-descent-style updates that avoid a separate value model, and careful length control so the long-horizon advantage does not become a length exploit.',
  mechanism: [
    'Long-context RL\'s core difficulty is credit assignment over a huge token axis; k1.5 attacks it from the data side: a curriculum grows the horizon as competence grows, and *partial rollouts* — sampling continuations from intermediate states of previous solutions — provide dense supervision along the trajectory without full re-sampling. This is the LLM analogue of replay from mid-episode checkpoints, and it addresses exactly the variance problem the folding/VARL slots treat from the signal side.',
    'The policy optimisation drops the value model in favour of a variant of online mirror descent with a non-degenerate KL term; the reported observation is that plain RL with long context outperforms heavy inference-time engineering (self-consistency, re-ranking, long CoT prompting) at matched or lower inference cost — an argument that training-time horizon scaling converts into test-time efficiency.',
    'Multimodal extension: the same RL recipe over text+vision inputs transfers the reasoning gains, evidence that the learned behaviours are substantially modality-independent — relevant to the atlas\'s observation-encoder plans.',
  ],
  claims:
    'k1.5 matches or exceeds o1-class performance on math/code/vision benchmarks among open-weight models at the time; long-context RL is shown to beat inference-time baselines; distillation from the RL-trained model transfers capability to smaller models efficiently. Sheet status: title transcribed, source not reviewed (the k1.5 report is public).',
  limitations: [
    'Horizon curriculum interacts with reward hacking through length — the paper needs explicit length penalties, an admission that longer is not automatically better.',
    'The compute bill for long-context RL is large; the efficiency claim is relative to inference-time alternatives, not to standard-context RL.',
    'Partial-rollout reuse is off-policy and inherits the usual off-policy staleness risks, managed but not eliminated.',
  ],
  program:
    'k1.5 makes the horizon of the decision problem a trainable curriculum — the data-side complement to the signal-side stability work, and a direct recipe input for the atlas\'s planning-loop phase.',
  keyIdea:
    'Scale the RL horizon itself, with a length curriculum and checkpointed partial rollouts, so managing long chains of reasoning becomes a learned skill.',
  lab: 'policy-gradient',
  labFraming: 'Increase the task horizon with the curriculum enabled and watch long-horizon learning vs direct long-horizon training.',
  diagram: 'credit-hierarchy',
  category: 'rlvr',
  prereqs: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['reward-folding-stabilizing-long-horizon-rlvr-via-entropic-advantage-compression', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale'],
})

registerNote('understanding-r1-zero-like-training-a-critical-perspective', {
  tldr:
    'The calibration paper for the R1-Zero wave: ablate the recipe (rule rewards, KL penalty, group size, prompt difficulty) and separate what RL *installs* from what the base model *already had*. The attributed finding: most celebrated emergent behaviours are amplified base-model priors; the KL term trades reasoning accuracy for readability; difficulty scheduling matters as much as the optimiser.',
  context:
    'After R1-Zero, a wave of small-scale replications claimed emergent reasoning from RLVR on base models of questionable competence. This slot is the field\'s immune response — a component-wise ablation study that turns emergence claims into measurable attributions.',
  mechanism: [
    'The ablation logic: hold the base model fixed and toggle one ingredient at a time. Removing the KL penalty → accuracy can rise while text degrades (the KL was doing formatting work, not capability work). Changing reward granularity from outcome to per-step → different credit dynamics, different final behaviours. Varying prompt difficulty composition → the largest single effect on final performance, because RLVR is a curriculum even when nobody designs one. The comparison against base-model pass@k rates quantifies the "amplification vs creation" split: if the base model solves the problem once in k samples, RLVR\'s job is concentration, not invention.',
    'The measurement discipline matters as much as the findings: pass@k curves of base vs RL models are the instrument that separates distribution-sharpening (RL makes the model output its best-of-k behaviour more often) from capability-creation (the model solves problems no sample ever solved). The attributed result: most visible gains are sharpening; true creation exists but is smaller than headlines suggested.',
  ],
  claims:
    'The sheet attributes a critical ablation account of R1-Zero-style training; the published literature in this slot (R1-Zero reproduction and analysis papers) broadly supports the sharpening-vs-creation decomposition.',
  limitations: [
    'Ablation results are model- and scale-dependent; conclusions from small models may not transfer to frontier scale.',
    'The sharpening/creation boundary is fuzzy — sharpening a best-of-k distribution can itself enable longer chains that create new solutions indirectly.',
    'The paper cannot settle what base models "know" without resolving the base model\'s own latent-capability measurement problem (cf. self-consistency literature).',
  ],
  program:
    'A program built on verified-RL decision modules needs to know where final competence comes from — optimiser or prior — because the two call for different investments (better RL vs better pretraining). This note is the measurement instrument for that allocation question.',
  keyIdea:
    'Ablate the RLVR recipe ingredient by ingredient: most claimed emergence is the base model\'s best-of-k behaviour being sharpened, not created.',
  lab: 'policy-gradient',
  labFraming: 'Toggle the KL-to-reference penalty and reward shaping; compare final accuracy against the pass@k ceiling of the initial policy.',
  diagram: 'grpo-group',
  category: 'rlvr',
  prereqs: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['grokking-generalization-beyond-overfitting-on-small-algorithmic-datasets', 'dapo-an-open-source-llm-reinforcement-learning-system-at-scale'],
})
