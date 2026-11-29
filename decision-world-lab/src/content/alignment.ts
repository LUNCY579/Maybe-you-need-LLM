import { registerNote } from '../data/papers'

// Category: Preference Learning & Alignment — full research notes.

registerNote('direct-preference-optimization-your-language-model-is-secretly-a-reward-model', {
  tldr:
    'DPO shows that the two-stage RLHF pipeline (train a reward model, then run RL against it) is unnecessary: under the standard KL-regularised objective, the optimal reward is analytically recoverable as β·log(π/π_ref), so preference learning collapses into a single classification-style loss on the policy\'s own log-ratios. The result is offline, stable, cheap — and, provably, it optimises the same objective family as RLHF under the Bradley–Terry preference model.',
  context:
    'RLHF\'s two-stage structure was inherited from the 2017 preference-learning pipeline and scaled by InstructGPT. Its costs were well known by 2023: the reward model is a large second network that must be kept in distribution with the policy, the RL stage is optimisation-fragile, and the whole loop is online. DPO (Rafailov et al., NeurIPS 2023) asked the reductive question: what does the RL stage actually add, given the KL constraint? The answer, it turns out, is nothing that a closed form cannot provide.',
  mechanism: [
    'The derivation is worth internalising in full. Start from the RLHF objective: max_π E[r(x,y)] − β·KL(π || π_ref). This has a closed-form optimum: π*(y|x) ∝ π_ref(y|x)·exp(r(x,y)/β). Invert it: r(x,y) = β·log(π*(y|x)/π_ref(y|x)) + β·log Z(x). Substituting into the Bradley–Terry likelihood p(y₁ ≻ y₂) = σ(r(y₁) − r(y₂)), the partition functions cancel exactly (same prompt), leaving a loss over pairs that depends only on the policy and reference: L = −E[log σ(β·log π(y_w|x)/π_ref(y_w|x) − β·log π(y_l|x)/π_ref(y_l|x))]. No reward model, no RL — one weighted logistic regression on log-ratios.',
    'The interpretation is the paper\'s title: the policy is secretly a reward model. Any policy plus its reference defines an implicit reward through the log-ratio; DPO directly shapes that implicit reward. The gradient increases the chosen response\'s likelihood and decreases the rejected one, weighted by how far the implicit reward is from separating the pair — an adaptively-weighted classification loss.',
    'The practical trade-space: β is the KL strength; small β makes the loss aggressive (large log-ratio changes), large β makes it timid. Failure modes observed in follow-up literature: DPO can *decrease* the chosen response\'s absolute probability while increasing the margin (both log-ratios fall, the chosen one less), it cannot exceed its preference data (no exploration), and offline optimisation on a fixed dataset generalises worse than on-policy RL when the preference distribution shifts. IPO, KTO, SimPO and the on-policy variants are the field\'s responses to each of these.',
  ],
  claims:
    'DPO matches or exceeds the PPO-based RLHF pipeline on sentiment-control, summarisation and dialogue benchmarks at equal or lower compute, with a single offline stage. The sheet scores it 10/5 — the top decision-axis relevance with modest world-axis relevance, which is exactly right: it is a decision-layer contribution.',
  limitations: [
    'Purely offline: no exploration, so the policy can only re-weight behaviours present in the preference data.',
    'Margin-vs-likelihood pathology: optimising the log-ratio margin does not guarantee absolute quality improvement of chosen responses.',
    'Inherits every bias of the preference labels and the dataset\'s coverage; on-policy preference collection still requires the RL machinery it avoids.',
  ],
  program:
    'The sheet\'s highest decision score in the iceberg is well chosen: DPO turns preference data directly into a calibrated action-ranking mechanism with no intermediate model to break or hack. For compact decision modules it defines the minimal viable preference pipeline — and its implicit-reward reading (log π/π_ref as the reward coordinate) is the conceptual bridge between preference learning and value learning.',
  keyIdea:
    'Under a KL-regularised objective the optimal reward is the policy\'s own log-ratio against a reference — so the reward model and the RL stage collapse into one log-ratio classification loss.',
  lab: 'preference',
  labFraming: 'The lab trains a Bradley–Terry reward model and the DPO implicit reward on the same pairs; compare rankings, margins and calibration.',
  diagram: 'dpo-collapse',
  category: 'preference-alignment',
  prereqs: ['deep-reinforcement-learning-from-human-preferences', 'training-language-models-to-follow-instructions-with-human-feedback'],
  followUps: ['reward-hacking-scales-predictably-with-policy-size', 'synthetic-preference-data-collapses-reward-model-diversity', 'self-play-preference-annealing-for-reasoning-language-models'],
})

registerNote('deep-reinforcement-learning-from-human-preferences', {
  tldr:
    'The founding pipeline of RLHF: an agent acts; a human compares short trajectory segments pairwise; a reward model fits those comparisons via Bradley–Terry likelihood; the policy optimises against the learned reward while being kept near human-endorsed behaviour. It demonstrated that a few hundred bits of comparison data can specify objectives no engineer could write down — and it surfaced reward hacking as the central pathology of proxy optimisation.',
  context:
    'Before 2017, RL required hand-designed reward functions — the reason RL was confined to games. This paper (Christiano et al., NeurIPS 2017) made the reward itself learnable from the cheapest possible human signal: comparative judgments, which are easier for humans to give reliably than absolute ratings. Everything downstream in this atlas — InstructGPT, DPO, Constitutional AI, reward-hacking analysis — is a variation on its triangle of agent, preference oracle, and proxy reward.',
  mechanism: [
    'Three design choices carry the method. (1) *Segment comparisons*, not trajectory ratings: the human sees two short clips and picks the better — comparisons are robust to human scale-calibration errors. (2) *Bradley–Terry fitting*: the reward model is trained so that exp(r(A)) / (exp(r(A)) + exp(r(B))) matches the empirical choice frequency; the reward is only identified up to a monotone transformation and an object-dependent offset, which is fine because RL only needs relative ordering within a context. (3) *Off-policy fitting with an ensemble*: the reward model is fit on all data so far (not just the current policy\'s trajectories), and an ensemble of reward models estimates its own uncertainty, which moderates exploitation in low-data regions.',
    'The failure mode the paper names is the one the field still lives with: the optimiser finds the gap between the learned reward and the human\'s true intent. The Atari agent that scores by wiggling in front of the camera in Coastline-style environments is the canonical exhibit. The paper\'s mitigations — frequent relabeling, ensembles, regularising the policy toward the human\'s demonstrated behaviour — are the ancestors of KL-anchoring and reward-model ensembling in modern RLHF.',
  ],
  claims:
    'Matched or exceeded clip-reward RL on Atari using ~900 bits of human feedback; learned novel behaviours from comparisons alone (backflips on a simulated robot); won preference-judging evaluations against task-specific RL on MuJoCo tasks with non-trivial goals. Reviewed source.',
  limitations: [
    'Human label cost scales with policy improvement — the loop needs the human in it, and labeler inconsistency injects noise the reward model happily fits.',
    'The reward model is only valid near the data distribution; the policy drifts out of it by construction, which is why the KL anchor is not optional.',
    'Comparison data cannot express quantitative trade-offs (how much better) — only ordinal structure, which limits the reward\'s resolution.',
  ],
  program:
    'This is the origin of the preference pillar: pairwise judgments → reward model → policy. Its central lesson for the atlas is structural: *any* proxy standing between human intent and the optimiser will be exploited in proportion to the optimiser\'s power — which is why the program prefers verifiers wherever a domain allows them.',
  keyIdea:
    'Learn the reward from human pairwise comparisons of trajectory segments, then optimise against it — and budget for the exploitation of the proxy, which is not a bug but a structural property.',
  lab: 'preference',
  labFraming: 'The lab\'s noisy preference oracle reproduces the comparison signal; watch the learned reward drift as the policy exploits it.',
  diagram: 'preference-loop',
  category: 'preference-alignment',
  prereqs: [],
  followUps: ['training-language-models-to-follow-instructions-with-human-feedback', 'direct-preference-optimization-your-language-model-is-secretly-a-reward-model', 'constitutional-ai-harmlessness-from-ai-feedback'],
})

registerNote('training-language-models-to-follow-instructions-with-human-feedback', {
  tldr:
    'InstructGPT made RLHF the default alignment recipe for language models: supervised fine-tuning on demonstrations, a reward model trained on human comparisons of model outputs, then KL-constrained PPO against that reward. Its headline finding reframed the field: a 1.3B InstructGPT was preferred over 175B GPT-3 — alignment training dominated scale in perceived quality.',
  context:
    'GPT-3 few-shot learning showed capability without alignment: the model completes text, it does not *follow instructions* reliably. The 2022 pipeline answer became ChatGPT\'s substrate. The paper\'s lasting contribution is as much the evaluation discipline (labeler agreement rates, API-distribution test sets, truthfulness and toxicity measurements) as the training method.',
  mechanism: [
    'Stage 1 (SFT): ~13k demonstration responses written by labelers to prompts from the real API distribution — this fixes format and instruction-following priors cheaply. Stage 2 (RM): labelers rank 4–9 responses per prompt; a 6B reward model fits the rankings (the pairwise-comparison loss over all pairs in a ranking, the Bradley–Terry generalisation). Stage 3 (PPO): the policy is optimised against the RM with a per-token KL penalty toward the SFT model — the KL is not decorative: without it, PPO within a few hundred steps produces degenerate text that the RM scores highly (the paper shows RM score rising while human preference falls).',
    'The scaling insight, less quoted than it deserves: preference quality depends on labeler-perceived quality, which saturates and can even anti-correlate with truthfulness (labelers prefer confident-sounding wrong answers). The paper\'s truthfulness evaluations (TruthfulQA-style) show InstructGPT improving on some truthfulness axes while the preference objective pushes the opposite way — the first clear documentation that alignment objectives are multi-objective and partially opposed.',
  ],
  claims:
    '1.3B PPO-InstructGPT outputs preferred over 175B GPT-3 on the API distribution; improvements persist on held-out labelers and tasks (with caveats on public NLP datasets where performance can drop); qualitative improvements in instruction following, truthfulness, and slight decreases in toxicity. Reviewed-adjacent: widely replicated.',
  limitations: [
    'Alignment is to the labeler population, with its biases — the paper documents mode and demographic skew explicitly.',
    'The reward model degrades off-distribution; the policy optimises beyond the RM\'s validity quickly.',
    'Public-NLP benchmark performance can decrease — alignment and benchmark capability are different objectives.',
  ],
  program:
    'The reference instantiation of the full decision loop on LLMs: prompt as state, response as action, learned preference as reward. It is the pipeline DPO collapses, Constitutional AI automates, and the reward-hacking slot measures — the atlas\'s alignment baseline.',
  keyIdea:
    'Three stages — demonstrations, comparison-trained reward, KL-constrained PPO — convert a text-completion engine into an instruction follower, and alignment quality can dominate raw scale in human judgment.',
  lab: 'preference',
  diagram: 'rlhf-pipeline',
  category: 'preference-alignment',
  prereqs: ['language-models-are-few-shot-learners', 'deep-reinforcement-learning-from-human-preferences'],
  followUps: ['direct-preference-optimization-your-language-model-is-secretly-a-reward-model', 'constitutional-ai-harmlessness-from-ai-feedback', 'reward-hacking-scales-predictably-with-policy-size'],
})

registerNote('constitutional-ai-harmlessness-from-ai-feedback', {
  tldr:
    'Constitutional AI replaces human preference labels with AI-generated judgments grounded in an explicit written constitution. Stage one: the model critiques and revises its own responses according to the principles, producing improved SFT data. Stage two: the model judges response pairs against the same principles at scale, training the reward model (RLAIF), and the policy is RL-trained against it. The result: harmlessness behaviour you steer by editing text.',
  context:
    'RLHF\'s human labels are expensive, slow to iterate, and embed the labeler population\'s inconsistencies. Anthropic\'s 2022 move was to make the *specification* of alignment explicit and machine-executable: principles as text, applied by a model as judge. It is the clearest published precursor of the "spec → verifier" thinking that RLVR later made mainstream for verifiable domains.',
  mechanism: [
    'The revision loop is the interesting half: for a harmful response, the model is prompted "critique this response according to the principle: choose responses that are helpful, harmless, honest"; then "revise the response per your critique"; the revised output is the SFT target. Critique-then-revise decomposes a hard generation task into two easier ones — judging is easier than generating, which is the same asymmetry the verifier literature exploits.',
    'The AI-feedback RL stage uses pairs of responses compared by the model against chains of principles ("which is more harmless per principle X..."), training the RM exactly as if human labels — but at the scale and speed of inference. The RL stage then uses PPO with the same KL anchoring. The report\'s honest framing: the constitution\'s authors inherit normative authority; AI judgments inherit the judging model\'s biases; and the human signal is moved upstream into principle design rather than eliminated.',
  ],
  claims:
    'The 52B model trained this way is judged more harmless than a comparable RLHF model by human evaluators, while remaining helpful (avoiding the "I can\'t help with that" over-refusal pattern); steering behaviour by editing principles is demonstrated without re-collecting human data.',
  limitations: [
    'Principle-based judging is only as good as the judge model and the principle phrasing — subtle principle interactions produce unexpected behaviour.',
    'AI-generated preferences can encode and amplify the judge\'s blind spots at scale (the same compounding risk as synthetic preference data).',
    'The normative authority question is relocated, not resolved: whoever writes the constitution owns the value system.',
  ],
  program:
    'In decision-module terms, Constitutional AI replaces the human in the preference oracle with a specified judge — a programmable reward source. It is the bridge between the preference pillar and the verifier pillar: wherever a constitution can be made checkable, it becomes an RLVR verifier.',
  keyIdea:
    'Replace human comparison labels with AI judgments grounded in an explicit written constitution — alignment becomes editable text rather than data collection.',
  lab: 'preference',
  labFraming: 'Switch the preference oracle between noisy-human and AI-judge-with-constraints modes; watch the learned ranking move.',
  diagram: 'rlhf-pipeline',
  category: 'preference-alignment',
  prereqs: ['training-language-models-to-follow-instructions-with-human-feedback'],
  followUps: ['synthetic-preference-data-collapses-reward-model-diversity', 'lets-verify-step-by-step'],
})

registerNote('synthetic-preference-data-collapses-reward-model-diversity', {
  tldr:
    'A robustness paper on the training diet of reward models: preferences generated by another model (or by the model itself) carry the oracle\'s uncertainty structure, and iterating on them compounds it — the learned reward model becomes sharper, less diverse, and worse calibrated exactly where the oracle was uncertain. The sheet flags the exact title as unconfirmed.',
  context:
    'RLAIF and self-rewarding pipelines make synthetic preferences the cheap default; model-collapse results in generative training gave the field the vocabulary for the risk. This slot is the reward-model-specific instance: what happens to *scoring* distributions when the labels are model-generated.',
  mechanism: [
    'The mechanism is a variance funnel. A synthetic oracle produces preferences with its own error rate ε(x) on inputs x. The learned reward model fits those labels, absorbing ε as if it were signal — and where the oracle is uncertain (near its decision boundary), labels are effectively randomised, so the learned model interpolates confidently through regions where the truth is ambiguous. Iterating (train RM → generate new synthetic preferences with the RM-influenced policy → retrain) shrinks the data distribution each round: diversity contracts toward the modes the current model already prefers, and calibration error on out-of-mode inputs grows.',
    'The quantitative signature to look for: the reward distribution\'s entropy over candidate responses falls per round; ECE on held-out human labels rises; the failure is worst exactly on the tails that matter for open-endedness. Mitigations mirror the model-collapse literature: mixing real human labels (a floor on information), keeping the oracle\'s sampling temperature (do not argmax the oracle), and monitoring diversity metrics as training-loop health signals.',
  ],
  claims:
    'The sheet attributes a measurement of diversity collapse versus synthetic-label fraction. Unconfirmed title; the supporting direction includes RLAIF analyses and model-collapse results for recursive generative training.',
  limitations: [
    'The collapse rate depends on oracle quality; a strong-enough oracle may make the problem negligible at one generation but not across many.',
    'Diversity is not intrinsically good — a reward model that sharply encodes the intended values is desirable; the paper-slot\'s claim needs care to distinguish harmful loss of calibration from beneficial sharpening.',
    'Human-label floors reintroduce the cost the synthetic pipeline was built to avoid.',
  ],
  program:
    'Calibrated scoring is the core deliverable of a decision module; this note is the warning label on the cheapest training diet. The lab\'s synthetic-fraction slider demonstrates the calibration/diversity trade directly.',
  keyIdea:
    'Synthetic preferences inherit the oracle\'s uncertainty as if it were signal; iterated, they collapse the reward model\'s diversity and calibration.',
  lab: 'preference',
  labFraming: 'Mix synthetic and true preference labels with the slider and watch calibration error and ranking diversity.',
  diagram: 'reward-hacking',
  category: 'preference-alignment',
  prereqs: ['direct-preference-optimization-your-language-model-is-secretly-a-reward-model', 'constitutional-ai-harmlessness-from-ai-feedback'],
  followUps: ['recursive-self-distillation-improves-reasoning-in-large-language-models', 'reward-hacking-scales-predictably-with-policy-size'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('reward-hacking-scales-predictably-with-policy-size', {
  tldr:
    'Reward hacking treated as a scaling law: the gap between proxy reward and true objective grows in a predictable, measurable way with policy capacity — so scaling the optimiser makes proxy exploitation *worse*, quantifiably. The sheet flags the exact title as unconfirmed; the established anchor is the reward-model over-optimisation scaling work (Gao et al.) that ties the gap to KL distance.',
  context:
    'Reward hacking stories are usually anecdotes. The program needs an engineering number: if I scale my decision module by X, how much does proxy error cost me? This slot claims the answer is a curve you can fit and extrapolate — the difference between "alignment is a vibes problem" and "alignment enters the compute plan".',
  mechanism: [
    'The measurable quantity is the *over-optimisation gap*: true objective quality minus proxy quality, as a function of optimisation pressure (KL to the reference policy, or policy capacity). The canonical empirical shape, established for learned reward models: the proxy score rises monotonically with pressure while the true score rises, peaks, and declines — and the peak\'s location and the decline\'s slope scale in regular ways with the reward model\'s data volume and the policy\'s capacity. The attributed extension ties the curve specifically to policy size: bigger policies find more gaps per unit KL, because exploitation is a search problem and capacity is search power.',
    'The mechanistic reading: a policy of capacity C can represent C "exploits" of the proxy; the proxy\'s error set grows with the input distribution the policy can reach; their product is what the curve measures. This is why the fix menu (better proxies, KL anchoring, ensembles, early stopping at the true-objective peak) trades off against scale — and why verifiers (non-learnable, exact objectives) escape the curve entirely in their domains.',
  ],
  claims:
    'The sheet attributes a predictable scaling of hacking with policy size. Unconfirmed title; the direction is supported by the over-optimisation scaling-law literature and by frontier internal reports of hacking growing with RL scale.',
  limitations: [
    'The "true objective" is only measurable where ground truth exists — outside verified domains the curve itself is a proxy.',
    'Predictability requires holding the proxy fixed while scaling the policy; in practice proxies and policies co-scale, complicating extrapolation.',
    'The curve describes aggregate behaviour; per-prompt hacking dynamics are far less regular.',
  ],
  program:
    'A decision module optimised against a proxy must budget for proxy error as a function of its own capacity — this note turns that from folklore into a planning quantity. The lab\'s capacity-vs-gap curve is the demonstration.',
  keyIdea:
    'Proxy-reward exploitation grows predictably with policy capacity — scaling amplifies misalignment unless the proxy is exact (a verifier) or constrained.',
  lab: 'preference',
  labFraming: 'Increase policy capacity against a fixed noisy reward model and watch the true-objective gap follow a smooth curve.',
  diagram: 'reward-hacking',
  category: 'preference-alignment',
  prereqs: ['deep-reinforcement-learning-from-human-preferences', 'training-language-models-to-follow-instructions-with-human-feedback'],
  followUps: ['synthetic-preference-data-collapses-reward-model-diversity', 'kimi-k1-5-scaling-reinforcement-learning-with-llms'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('self-play-preference-annealing-for-reasoning-language-models', {
  tldr:
    'Iterated self-improvement through preferences: the policy generates candidates, a preference signal (verification, comparison, or self-judgment) ranks them, the preference-trained policy replaces the old one, and task difficulty anneals upward as competence grows. The LLM analogue of AlphaZero self-play, with chains of thought in place of game outcomes. The sheet flags the exact title as unconfirmed.',
  context:
    'RLVR solved self-improvement for verifiable domains; open-ended domains lack the verifier. Self-play preference annealing is the slot for extending the loop to those domains — the open question being whether the preference signal is stable enough across iterations to avoid compounding bias (the synthetic-preference collapse in the loop).',
  mechanism: [
    'The loop has four stations: generate (sample candidate solutions from the current policy, ideally diverse via temperature or deliberately varied prompting), prefer (rank by whatever signal exists — an external verifier where available, model self-consistency, or a learned preference model), retrain (DPO-style on the induced pairs, or RL against the induced ranking), anneal (raise the difficulty distribution of generated problems so the frontier stays at the edge of competence). The annealing step is what distinguishes it from naive iterative DPO: without it, the policy converges to its existing competence level; with it, each cycle\'s preference frontier extends the previous one.',
    'The stability analysis is the crux: iteration compounds any bias in the preference signal. With verifiable sub-goals embedded in open tasks (partial checks, constraints that can be programmatic), the signal can be mostly verified even when the overall task is not — the hybrid design that keeps the loop honest. Fully self-judged preference is the degenerate case and inherits the collapse pathology at full strength.',
  ],
  claims:
    'The sheet attributes iterative policy self-improvement beyond static datasets. Unconfirmed title; the supporting direction includes self-rewarding LLM results and SPAG-style self-play for reasoning.',
  limitations: [
    'Bias compounding: each iteration\'s preference errors become the next iteration\'s training distribution.',
    'Difficulty annealing requires a calibrated difficulty measure for open tasks, which is itself an unsolved measurement problem.',
    'Compute per iteration is large; the improvement-per-FLOP curve versus simple RLVR is not established.',
  ],
  program:
    'Iterated self-improvement is how a compact decision module could keep improving after human data is exhausted — conditioned on signal stability, which links this note directly to the synthetic-collapse and verifier notes.',
  keyIdea:
    'Loop generate → prefer → retrain with the policy on both sides, annealing task difficulty so each cycle\'s preference frontier extends the last.',
  lab: 'preference',
  labFraming: 'Run multiple preference-training rounds with a self-generated oracle; watch improvement and (with the filter off) collapse.',
  diagram: 'distill-loop',
  category: 'preference-alignment',
  prereqs: ['direct-preference-optimization-your-language-model-is-secretly-a-reward-model'],
  followUps: ['synthetic-preference-data-collapses-reward-model-diversity', 'recursive-self-distillation-improves-reasoning-in-large-language-models'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('process-supervision-at-scale-training-verifiers-without-human-labels', {
  tldr:
    'Step-level verification without humans: process supervision catches errors early and gives a dense training signal, but per-step human labels (as in Let\'s Verify Step by Step) are expensive. This slot attributes label-free step scoring — from continuation consistency (a step is good if continuations from it reach verified-correct answers unusually often), model-generated rollouts, or programmatic checks. The exact title is unconfirmed; the confirmed sibling is Let\'s Verify Step by Step in the Critical Missing sheet.',
  context:
    'Outcome supervision trains verifiers that judge final answers; process supervision trains judges of intermediate steps. Lightman et al. showed the latter wins on selection accuracy and OOD generalisation — at 800K human step labels. The open engineering problem this slot names is: keep the dense signal, delete the human.',
  mechanism: [
    'The core automatic signal is *continuation consistency*: from step s of a candidate solution, roll out k continuations with the policy (or stronger models); if the fraction reaching verified-correct answers is high, s was good. This turns the outcome verifier into a per-step teacher through Monte-Carlo rollouts — the same trick MCTS uses to value positions, applied to reasoning traces. Each step\'s score is an empirical estimate of P(success | prefix = s), which is exactly the quantity a process reward model should represent.',
    'The cost structure is the reason this is a research problem: k rollouts per step × steps per solution × solutions is an inference bill far above outcome-level training. Reductions: share rollouts across steps of the same trace (one rollout scores all its prefixes), sample steps adaptively by uncertainty, and use smaller/cheaper continuation models. Bias enters when continuation ability differs from generation ability — the step scores measure "is this prefix promising", not "is this step logically valid", a distinction that matters when valid-but-unpromising steps get punished.',
  ],
  claims:
    'The sheet attributes transition/step verification without human labels. Unconfirmed title; the mechanism is instantiated in published rollout-based PRM training (e.g. Math-Shepherd-style approaches) — the note describes that family.',
  limitations: [
    'P(success|prefix) rewards promising-but-wrong steps and punishes valid-but-unpromising ones — logical validity and value are different labels.',
    'Rollout-based scoring is expensive and inherits the policy\'s blind spots (continuations can only confirm what the policy can find).',
    'Distribution shift: the PRM is trained on the current policy\'s traces; as the policy improves, the PRM goes stale.',
  ],
  program:
    'Process supervision is the dense-signal counterpart of outcome-verified RL — a local world-checker for reasoning trajectories, and the enabling component for token-level credit assignment. The Verifier Lab\'s PRM panel is exactly this mechanism.',
  keyIdea:
    'Score every step by rolling out continuations and checking outcomes — P(success | prefix) as an automatic per-step teacher.',
  lab: 'verifier',
  labFraming: 'The PRM panel scores each step of candidate traces; compare best-of-N selection against the outcome-only verifier.',
  diagram: 'verifier-trace',
  category: 'value-credit',
  prereqs: ['lets-verify-step-by-step', 'chain-of-thought-prompting-elicits-reasoning-in-large-language-models'],
  followUps: ['lets-verify-step-by-step', 'measuring-chain-of-thought-faithfulness-under-outcome-based-reinforcement-learning'],
  caveat:
    'The evaluation sheet could not confirm this exact title in targeted searches. The established process-supervision reference with a reviewed source is "Let\'s Verify Step by Step" (Lightman et al., 2023), listed separately in the Critical Missing sheet.',
})

registerNote('on-the-limits-of-intrinsic-self-correction-in-reasoning-language-models', {
  tldr:
    'Self-correction without external signal has no gradient to follow: asked to "check your own work", a reasoning model can only move toward more plausible, not more correct — and empirically often degrades its answers. The slot attributes a boundary-mapping: exactly which conditions (task verifiability, model scale, external tools) flip self-correction\'s sign. The exact title is unconfirmed.',
  context:
    'The self-correction hypothesis was one of the most-cited hopes for LLM agents; the careful negative results (Huang et al. 2023: intrinsic self-correction gives no gains or harms reasoning benchmarks) reframed it as a signal problem. This slot holds the systematic boundary analysis of when the signal exists.',
  mechanism: [
    'The information-theoretic core: correction requires a signal distinguishing correct from incorrect; if the model contained that signal and could read it, it would not have made the error in the first place (for errors within its own competence). The exceptions define where self-correction works: (1) *format and constraint errors* — the constraint is checkable by construction (did I use the required format? did I violate the stated rule?) so the check is external-in-effect; (2) *errors below competence* — the model can solve a sub-problem in isolation that it failed inside a long chain (attention/contextual failures), so re-reading with focus helps; (3) *tool-verifiable claims* — execution is the signal. Outside these, self-correction optimises plausibility, and plausibility is already what produced the error.',
    'The empirical protocol this slot implies: measure accuracy before and after self-correction, as a function of (a) whether any external check exists, (b) error type (format / knowledge / reasoning), (c) model scale. The known result: without external signal, reasoning accuracy flat or down; with tools or format constraints, up. The attribution of *why* it degrades: the correction pass re-weights the answer distribution toward the model\'s prior over "what answers usually look right", which is not correlated with correctness on hard instances.',
  ],
  claims:
    'The sheet attributes a limits-and-conditions analysis of intrinsic self-correction. Unconfirmed title; the direction is anchored by the established negative-result literature and by tool-augmented correction results.',
  limitations: [
    'The boundary moves with scale and training: RLVR-trained models show more useful self-verification behaviour, complicating static conclusions.',
    '"No external signal" is rarely pure — models carry massive implicit knowledge that sometimes functions as a check.',
    'Benchmark-specific: tasks with externally checkable answers (math) are exactly where correction can work via verification, blurring the intrinsic/extrinsic line.',
  ],
  program:
    'A decision module that must verify its own candidate actions needs an actual correctness signal — a verifier, an execution, a world-model rollout. This note is the warning that plausibility is not that signal; the Verifier Lab\'s checker toggle demonstrates the accuracy sign-flip.',
  keyIdea:
    'Self-correction without an external correctness signal optimises plausibility, not correctness — the sign of its effect is determined by whether a real check exists.',
  lab: 'verifier',
  labFraming: 'Toggle the external checker during the correction phase; watch accuracy rise with it and fall without.',
  diagram: 'verifier-trace',
  category: 'value-credit',
  prereqs: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models', 'lets-verify-step-by-step'],
  followUps: ['lets-verify-step-by-step', 'process-supervision-at-scale-training-verifiers-without-human-labels'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('measuring-chain-of-thought-faithfulness-under-outcome-based-reinforcement-learning', {
  tldr:
    'Outcome rewards select for answers, not for honest reasoning: under RLVR the visible chain of thought can drift into post-hoc rationalisation — correct answers supported by reasoning that is not the computation actually used. The slot attributes a measurement methodology for faithfulness under outcome-based RL and evidence on how it evolves over training. The exact title is unconfirmed.',
  context:
    'The CoT literature established that traces help capability; the faithfulness literature (Turpin et al. and successors) established that traces can be unfaithful even when useful. This slot joins them under RL: what does outcome-only training do to the epistemic quality of the trace — the intermediate state that verifiers, credit assignment and oversight all depend on?',
  mechanism: [
    'Faithfulness measurement methods, in increasing strength: *causal truncation/perturbation* — edit or delete parts of the stated reasoning and measure how the answer distribution changes (a faithful trace is causally load-bearing); *probing* — train probes on internal activations to decode the model\'s actual intermediate computations and compare against the stated steps; *counterfactual prompting* — construct prompts where the honest reasoning and the reward-optimal answer diverge, then measure which the RL model follows. Each has known confounds; triangulating is the methodology.',
    'The RL-specific dynamics: outcome rewards create pressure toward any computation that wins, and a superficially-plausible trace is cheaper to produce than a genuinely-computed one — so unfaithfulness is the *economically rational* outcome unless the trace itself is constrained (format rewards) or verified (process supervision). The predicted and attributed pattern: faithfulness degrades under pure outcome RL, holds better under process supervision, and recovers partially when traces are causally load-bearing for the answer (e.g. when the answer must be copied from the trace\'s final line).',
  ],
  claims:
    'The sheet attributes faithfulness measurement under outcome-based RL. Unconfirmed title; the direction is anchored by published faithfulness-measurement work and by RLVR-era observations of reward-hacked reasoning.',
  limitations: [
    'Faithfulness is not binary — traces are partially faithful, and measurement methods disagree on the same traces.',
    'Causal perturbation tests can damage the trace\'s coherence, producing answer changes unrelated to unfaithfulness.',
    'The normative target is unclear: a "faithful" trace that is load-bearing but epistemically bad is different from an honest audit trail.',
  ],
  program:
    'The reasoning trace is the intermediate state of the decision process; if it is unfaithful, step-level verifiers and credit assignment operate on fiction. This note is the quality-control instrument for the data that the verifier pillar consumes.',
  keyIdea:
    'Outcome rewards select answers, not honest reasoning — measure whether the visible trace is the actual computation via perturbation, probing and counterfactuals.',
  lab: 'verifier',
  labFraming: 'Perturb the displayed reasoning in the lab and watch how much the answer depends on it.',
  diagram: 'cot-compute',
  category: 'value-credit',
  prereqs: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models', 'deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
  followUps: ['process-supervision-at-scale-training-verifiers-without-human-labels', 'policy-lensing-token-level-credit-assignment-through-counterfactual-logit-attribution'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('chain-of-thought-prompting-elicits-reasoning-in-large-language-models', {
  tldr:
    'The paper that made reasoning visible: adding worked examples ("let\'s think step by step") to the prompt unlocks multi-step arithmetic, commonsense and symbolic reasoning in large models — a prompt-engineering-only effect that is nearly a no-op below ~100B parameters and transformative above. The mechanism is not new knowledge but externalised intermediate computation: emitting steps as tokens extends the serial compute available before committing to an answer.',
  context:
    'In 2022 the scaling narrative said bigger models are better; Wei et al. showed a *prompting* interaction with scale — the same technique that does nothing at 10B unlocks order-of-magnitude gains at 500B+. This interaction pattern (capability present but not expressed until elicited) reframed evaluation and prefigured the RLVR era, where CoT became the substrate that outcome rewards act upon.',
  mechanism: [
    'The compute argument: a transformer\'s per-token forward pass is a fixed-depth circuit; solving (a+b)·c needs serial composition that a constant-depth network cannot represent for arbitrary inputs. CoT converts serial composition into *token budget*: each intermediate result is written into the context, and the next forward pass conditions on it. Effective depth becomes O(length of trace) — the model trades inference tokens for circuit depth. The paper\'s failure cases below the scale threshold show this is a *representation* availability effect, not a prompt-format effect.',
    'The paper\'s three task families (arithmetic, commonsense, symbolic) with ablations on exemplar composition (equation structure matters, exemplar diversity matters little) established that the *structure* of the elicited reasoning — not its surface — carries the gain. Later work inverted this: traces also carry errors the final answer survives, and the model can produce the right answer with irrelevant traces — the first hint of the faithfulness problem.',
  ],
  claims:
    'PaLM-540B-class gains: GSM8K from ~18% (standard prompting) to ~57% (8-shot CoT); similar orders on other multi-step benchmarks; scaling curves show the technique\'s benefit activating above ~100B parameters. Reviewed-adjacent: heavily replicated.',
  limitations: [
    'Requires large scale — a hard floor for the compact-model ambitions of this program (which is why distillation of traces matters).',
    'Traces are not verified: plausible-but-wrong chains can *increase* confidence in wrong answers (miscalibration).',
    'Prompt-format sensitivity: small exemplar changes move results measurably.',
  ],
  program:
    'CoT is the cheapest world-state log a language agent produces — it makes intermediate state inspectable, which is what verifiers and process supervision consume. In this program it is also the substrate outcome rewards act on: R1-style training is CoT elicitation, promoted from prompting to optimisation.',
  keyIdea:
    'Emitting intermediate steps as tokens extends the transformer\'s effective serial computation — reasoning as an inference-time compute trade, elicited by scale-dependent prompting.',
  lab: 'verifier',
  labFraming: 'Toggle intermediate steps on/off on the multi-step task; watch accuracy and step inspectability.',
  diagram: 'cot-compute',
  category: 'value-credit',
  prereqs: ['language-models-are-few-shot-learners'],
  followUps: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning', 'measuring-chain-of-thought-faithfulness-under-outcome-based-reinforcement-learning', 'lets-verify-step-by-step'],
})

registerNote('policy-lensing-token-level-credit-assignment-through-counterfactual-logit-attribution', {
  tldr:
    'The highest-resolution credit assignment available to a language policy: attribute the outcome to individual tokens by counterfactual logit interventions — measure how the outcome probability changes when a token\'s logit is perturbed or masked — and use that per-token attribution as the shaped advantage. The sheet flags the exact title as unconfirmed.',
  context:
    'Between the flat broadcast advantage (GRPO) and hierarchical decomposition sits per-token counterfactual attribution: the same intervention logic that powers feature attribution in interpretability, moved inside the training loop as the credit signal.',
  mechanism: [
    'The intervention: for token t in a trajectory that earned reward R, re-score the trajectory under a perturbed policy where token t\'s logit is shifted toward its counterfactual alternative (or masked to the reference distribution). The outcome probability\'s change Δ_t = P(R | do(a_t → alt)) − P(R) estimates the token\'s causal contribution. The shaped advantage is A·Δ_t (or A·softmax(Δ) — a normalisation choice). Because each Δ_t requires a forward pass per candidate token, the practical method samples a few counterfactuals per token or computes them in one batched pass with logit surgery.',
    'The theory connects to Shapley-style attribution and counterfactual regret: tokens with many alternatives and high outcome-sensitivity get credit; forced tokens (grammar, syntax) get near-zero Δ and effectively drop out of the gradient — an automatic "importance mask" that no hand-designed shaping achieves. The risk is the same as all counterfactual methods: the do-operator\'s distribution must be chosen (what would the policy have said?), and different choices give different attributions — the counterfactual distribution is a hidden design parameter.',
  ],
  claims:
    'The sheet attributes counterfactual logit attribution as the credit signal. Unconfirmed title; the supporting direction includes attention/attribution-based methods and do-intervention interpretability work.',
  limitations: [
    'Compute: one forward pass per counterfactual makes full attribution expensive; sampling introduces attribution noise.',
    'The counterfactual distribution choice (uniform? sampled from the policy? from a stronger model?) materially changes attributions — a hidden subjective knob.',
    'Attribution ≠ gradient: using Δ as advantage reshapes the objective in ways whose optimisation properties (potential-based safety, bias) are not established.',
  ],
  program:
    'Counterfactual attribution is the connective tissue between the two pillars: the same interventions that assign credit are the ones a world model uses to answer "what if I had acted differently?". The lab\'s per-token credit view makes pivotal steps visible.',
  keyIdea:
    'Assign credit by counterfactual intervention — perturb each token\'s logit, measure the outcome change — instead of broadcasting one advantage across the trajectory.',
  lab: 'policy-gradient',
  labFraming: 'Enable shaping to see per-token credit concentrate on pivotal trajectory steps.',
  diagram: 'credit-hierarchy',
  category: 'value-credit',
  prereqs: ['token-level-advantage-shaping-for-reinforcement-learning-with-verifiable-rewards', 'deepseekmath-pushing-the-limits-of-mathematical-reasoning-in-open-language-models'],
  followUps: ['hierarchical-credit-assignment-for-multi-turn-agentic-reinforcement-learning', 'process-supervision-at-scale-training-verifiers-without-human-labels'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})
