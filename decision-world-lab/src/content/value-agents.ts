import { registerNote } from '../data/papers'

// Value/credit and agent-loop notes that complete the 112-paper coverage.

registerNote('contrastive-value-pretraining-for-sample-efficient-reinforcement-learning', {
  tldr:
    'The sheet\'s single highest-priority build target (decision 10, world 8): pretrain a value representation with a contrastive objective before any critic training — states, or state-goal pairs, embedded so that states leading to similar futures, or satisfying the same goal, land close together. The value head then sits on geometry that already encodes "which futures does this state lead to", and sample efficiency follows: the critic converges in a fraction of the interactions a from-scratch critic needs.',
  context:
    'TD-learning learns value and representation simultaneously from sparse, biased bootstrap targets — slow and unstable. The alternative lineage: shape the representation first from outcome structure (successor-feature, contrastive, and goal-conditioned-prediction methods), then attach a cheap head. The confirmed sibling of this slot is Mazoure et al.\'s Contrastive Value Learning (in the Critical Missing sheet); the sheet records this exact title as unconfirmed.',
  mechanism: [
    'The objective: InfoNCE-style contrasts where the positive pair for a state s is its actual future (the next state, the k-step future state, the goal it eventually satisfies, or the reward-bearing transition it initiates), negatives are other states\' futures from the batch. After training, the embedding space has the successor structure: cos(z(s), z(s′)) approximates how likely s′ is to follow s; goal-conditioning enters by treating the goal as another embedding whose vicinity defines "states that achieve this goal". Value estimation becomes a similarity readout: V(s, g) ≈ sim(z(s), z(g))-family, refined by a small regression head.',
    'Why sample efficiency follows: the critic\'s job decomposes into (a) representing outcome structure — done once by pretraining, transferably across goals — and (b) calibrating scalar values — a low-dimensional regression the critic head solves with few samples. The frozen-encoder economics is the same as BERT/LoRA: pay once for representation, cheaply for each task. The failure mode is the classic contrastive one: negative sampling determines the geometry, and degenerate negatives produce geometry that looks organized but is not decision-relevant.',
  ],
  claims:
    'The sheet attributes goal-conditioned value representation learning with major sample-efficiency gains. Unconfirmed exact title; the confirmed sibling (Mazoure et al. 2023) demonstrates the implicit-dynamics variant on offline RL benchmarks.',
  limitations: [
    'No reviewed primary source for this exact title — the sibling paper is the citable anchor.',
    'Contrastive geometry is sensitive to negative sampling and to the choice of future-target (1-step vs k-step vs return).',
    'Non-stationary environments require representation refresh; frozen geometry decays as dynamics shift.',
  ],
  program:
    'The sheet\'s Read Me names this the first thing to build: a frozen compact encoder whose embedding space directly supports goal-conditioned action scoring. The Value & Uncertainty Lab\'s contrastive toggle demonstrates the geometry-first critic and the sample-efficiency gap.',
  keyIdea:
    'Learn the representation first from what states lead to — contrastive alignment of states with futures and goals — so the value head sits on geometry that already knows about outcomes.',
  lab: 'value-distribution',
  labFraming: 'Enable contrastive pretraining to shape the state embedding before critic training begins; compare episodes-to-competence.',
  diagram: 'value-pretrain',
  category: 'value-credit',
  prereqs: ['learning-transferable-visual-models-from-natural-language-supervision'],
  followUps: ['contrastive-value-learning-mazoure', 'distributional-value-heads-for-language-model-critics', 'pretrain-value-not-reward'],
  caveat:
    'The evaluation sheet could not confirm this exact title in targeted searches. The established reference with a reviewed source is Mazoure et al. 2023, "Contrastive Value Learning: Implicit Models for Simple Offline RL" (PMLR v229), listed in the Critical Missing sheet.',
})

registerNote('distributional-value-heads-for-language-model-critics', {
  tldr:
    'A scalar critic regresses the expected return and destroys everything else about the return distribution. A distributional value head predicts the distribution itself — quantile heads, categorical return atoms — preserving risk and uncertainty: the critic can say "90% of outcomes land between 1 and 4, 10% tail at 0" instead of one number. The sheet flags the exact title as unconfirmed; the mechanism is the distributional-RL lineage applied to LM critics.',
  context:
    'Distributional RL (Bellemare et al.\'s C51, QR-DQN, IQN) is established classical results — learning the return distribution is not just more informative but can also *stabilise* optimisation (the distributional perspective hypothesis). This slot transfers the machinery to the critics that score LLM options and reasoning steps.',
  mechanism: [
    'The parameterisations: quantile regression (predict the τ-quantiles of the return distribution with pinball loss — IQN-style, sample quantiles on demand), categorical (fix K atoms over a return range, predict a softmax over atoms — C51), or expectile variants. Each gives calibrated uncertainty for free: the spread of predicted quantiles is an uncertainty estimate; the lower quantiles are risk-sensitive decision statistics.',
    'Why language-model critics need this: the downstream consumer is a selection process — choosing among candidate options, ranking reasoning steps, gating rollout budgets. Scalar critics produce lottery-ticket selection (highest expected value wins, regardless of variance); distributional critics support lower-quantile selection, uncertainty flags for verification routing, and calibration measurement (ECE, Brier) directly from the predicted distribution — the exact metric set the sheet\'s evaluation plan lists.',
  ],
  claims:
    'The sheet attributes critic uncertainty and return distributions. Unconfirmed exact title; the supporting literature is the distributional-RL canon plus recent LLM-critic uncertainty work.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Distributional heads cost more output units and more careful loss balancing inside an LM stack.',
    'Calibration claims require evaluation against ground-truth return distributions that sparse-reward settings rarely provide.',
  ],
  program:
    'A decision module that ranks candidate options under uncertainty needs distributional value estimates to avoid systematically picking lottery tickets. The lab\'s scalar-vs-quantile comparison shows the selection-regret and calibration gap directly.',
  keyIdea:
    'Predict the return distribution, not the return expectation — quantile or categorical heads preserve the risk and uncertainty a scalar critic destroys.',
  lab: 'value-distribution',
  labFraming: 'Toggle the distributional critic and sweep the risk quantile; watch selection regret and calibration move.',
  diagram: 'value-distribution',
  category: 'value-credit',
  prereqs: ['contrastive-value-pretraining-for-sample-efficient-reinforcement-learning'],
  followUps: ['varl-variance-aware-reinforcement-learning-for-long-horizon-reasoning', 'latent-reward-diffusion-denoising-value-estimates-in-sparse-reward-language-agents'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('hierarchical-credit-assignment-for-multi-turn-agentic-reinforcement-learning', {
  tldr:
    'Agentic tasks span many turns, and flat token-level credit drowns the outcome signal. Hierarchical credit assignment factors the problem: a high level learns value over sub-goals or options (temporally extended actions), a low level over primitive tokens within an option, and each level\'s advantage reflects only the consequences it controls. The sheet flags the exact title as unconfirmed; the mechanism is the options/feudal lineage applied to LLM agents.',
  context:
    'Multi-turn agent RL (tool calls, sub-goals, environment responses) is the deployment target of the compact decision module — and the setting where credit assignment is hardest: a wrong final answer may be caused by a bad plan, a bad tool call inside a good plan, or a typo inside a good tool call. One flat advantage cannot distinguish these.',
  mechanism: [
    'The factorisation: define options o (sub-goal completions: "search for X", "write the file", "verify the result"). The high level\'s advantage: how did choosing option o from state s change the return — estimable with an option-level critic or by comparing option choices. The low level\'s advantage: given the option, how did token t change the option\'s success — estimable within-option by step scores (a process reward over the option\'s tokens). Each gradient then carries a distinguishable meaning: "this sub-plan was bad" vs "this argument was malformed". The variance argument is the practical payoff: option-level aggregation reduces the effective horizon each level faces, cutting gradient variance superlinearly.',
    'The design questions: where do option boundaries come from (delimiters in the trace, learned segmentation, tool-call structure — the natural boundary), and how the two levels\' critics are trained without interfering. Tool-call structure is the LLM-agent gift: options are typed by the environment interface, making the hierarchy semi-explicit rather than fully learned.',
  ],
  claims:
    'The sheet attributes multi-step action attribution for agentic RL. Unconfirmed exact title; the supporting lineage is options frameworks, feudal RL, and hierarchical RLHF-style decomposition work.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Option-boundary errors poison both levels\' credit; boundary quality is a hidden dependency.',
    'Two critics double the estimation burden; poorly-trained option critics mislead the high level.',
  ],
  program:
    'Multi-turn agents are the primary deployment of the decision module; hierarchical credit is the structural remedy for their credit pathology. The lab\'s two-level advantage view separates sub-goal credit from token credit.',
  keyIdea:
    'Factor credit assignment into levels — options above, primitive tokens below — so each level\'s advantage reflects only the consequences it controls.',
  lab: 'value-distribution',
  labFraming: 'Enable hierarchical credit on the multi-step task; watch option-level vs token-level signals separate.',
  diagram: 'credit-hierarchy',
  category: 'value-credit',
  prereqs: ['token-level-advantage-shaping-for-reinforcement-learning-with-verifiable-rewards', 'policy-lensing-token-level-credit-assignment-through-counterfactual-logit-attribution'],
  followUps: ['kimi-k1-5-scaling-reinforcement-learning-with-llms', 'recursive-reward-distillation-for-open-ended-agents'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('implicit-tree-search-in-autoregressive-decoding', {
  tldr:
    'A search-and-planning paper-slot (world score 9): autoregressive decoding already performs an implicit single-pass approximation of tree search. Each token choice is a node expansion; the residual stream carries accumulated search state (constraints tried, dead ends noticed); attention to earlier reasoning implements backtracking references — without materialising multiple branches. The exact title is unconfirmed.',
  context:
    'Explicit test-time search (best-of-N, MCTS over reasoning) is effective but expensive; the question this slot poses is what the *implicit* search inside one forward sequence is already doing, and whether characterising it lets us shape planning without sampling alternatives.',
  mechanism: [
    'The correspondence, made precise: at step t the model chooses the next token — an expansion; the probability mass it assigns encodes a value-ish estimate of continuation quality (a trained policy\'s logits are calibrated against outcomes under RLVR — cf. the sharpening results in the R1-Zero analysis); attention to earlier parts of the trace reads the "search state": constraints established, branches abandoned. A model that writes "wait, that contradicts..." and backtracks is performing beam-repair without a beam.',
    'The measurement agenda: correlate decoding statistics (token entropy trajectories, revision events, self-consistency of intermediate statements) with explicit-search statistics (branching factor, pruning depth, value back-up) on the same problems, and identify which internal signals carry the search state — the probeable structure that shaping (via prompting, decoding constraints, or latent injection) could exploit to get tree-search behaviour at one-branch cost.',
  ],
  claims:
    'The sheet attributes an implicit-search account of autoregressive decoding. Unconfirmed exact title; the direction is anchored by the reasoning-dynamics and test-time-search literature.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Implicit search is myopic: without materialised alternatives, committed mistakes cannot be reverted except by in-trace revision.',
    'The correspondence risks being metaphorical unless operationalised into measurable, manipulable signals.',
  ],
  program:
    'This is the bridge between the pillars: planning (world pillar) performed inside a language model\'s forward pass (decision pillar). The lab\'s explicit tree search is the counterpart that implicit search approximates.',
  keyIdea:
    'Autoregressive decoding is an implicit beam/tree search whose state lives in the residual stream and whose backtracking lives in attention — characterise it and you can shape planning without sampling branches.',
  lab: 'world-model',
  diagram: 'planning-tree',
  category: 'world-models',
  prereqs: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models', 'muzero'],
  followUps: ['overthinking-tokens-measuring-wasted-compute-in-reasoning-models', 'muzero'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('overthinking-tokens-measuring-wasted-compute-in-reasoning-models', {
  tldr:
    'Reasoning models trained with outcome rewards develop systematic overthinking: thousands of tokens re-deriving, second-guessing or restating on problems already effectively solved — and wasted compute scales with capability. The slot attributes a measurement framework: decompose generated tokens into answer-relevant and answer-irrelevant compute, across task difficulty, with a large fraction found answer-irrelevant. The exact title is unconfirmed.',
  context:
    'Test-time compute became the third scaling axis; its efficiency question is the marginal value of the next token. Overthinking is the measured negative answer for most tokens — and the inference-side twin of entropic rollout pruning (same signal, training side).',
  mechanism: [
    'The measurement: for a generated trace, estimate the marginal effect of each suffix on the answer distribution — truncate at length k and compare the answer distribution to the full trace\'s (or to sampled continuations from the prefix). Tokens after the point where the distribution stabilises are answer-irrelevant; the "stabilisation length" distribution across tasks gives the waste profile. Alternative probes: re-ranking agreement (does shortening change the final answer?), and counterfactual continuation value (cf. Policy Lensing\'s interventions).',
    'The design implication: a stopping policy — answer-confidence thresholding, trace-consistency checks, or a learned value head predicting marginal gain — converts the waste into latency/compute savings. The k1.5 and DAPO lines\' length penalties are the training-side lever; the stopping policy is the inference-side lever; both key on the same stabilisation signal.',
  ],
  claims:
    'The sheet attributes wasted-compute measurement in reasoning models. Unconfirmed exact title; the direction is anchored by test-time-compute analyses (o1-style budget curves, thinking-budget studies in Qwen3, conciseness-RL work).',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Stabilisation is task-dependent; traces that look stabilised can still revise under new pressure.',
    'Measuring marginal token value requires sampling or interventions — itself an inference cost.',
  ],
  program:
    'Test-time compute is the decision module\'s controllable budget; knowing the marginal value of the next token makes stopping principled. The Adaptive Compute Lab\'s overthinking panel shows the stabilisation-vs-waste split.',
  keyIdea:
    'Decompose generated reasoning into answer-relevant and answer-irrelevant compute, and measure how much of a reasoning model\'s inference budget is waste.',
  lab: 'adaptive-compute',
  labFraming: 'Set the thinking budget and watch the wasted-token fraction against the stabilisation point.',
  diagram: 'overthinking',
  category: 'sparse-compute',
  prereqs: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models', 'kimi-k1-5-scaling-reinforcement-learning-with-llms'],
  followUps: ['early-exit-speculation-self-drafting-with-shallow-decoder-heads', 'entropic-rollout-pruning-for-efficient-group-policy-optimization'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})

registerNote('recursive-reward-distillation-for-open-ended-agents', {
  tldr:
    'A long-run training-loop paper-slot: across self-improvement generations, distill the accumulated *reward/value structure* rather than the policy — the critic is the compact, persistent carrier of competence, refreshed each generation from verified experience, with the policy re-derived on demand. The exact title is unconfirmed.',
  context:
    'Self-improvement loops typically distill policies (behavioural cloning of filtered self-outputs). This slot inverts it: distill the *evaluator* — the value/reward substrate — because the policy is cheap to re-derive from a good critic, while a good critic is the asset that transfers across tasks and generations.',
  mechanism: [
    'The loop: generation G_n\'s agent solves tasks; verified outcomes (and rollouts) update the shared value substrate — contrastively-pretrained, distributional, goal-conditioned; generation G_{n+1}\'s policy trains against the refreshed substrate. The asymmetry that makes this the right design: policies overfit their generation\'s task distribution; value structure (which state features predict success for which goals) is more invariant — the same invariance that makes pretrained encoders reusable. The critic as carrier also matches the sheet\'s prototype: the shared goal-conditioned critic is the persistent asset.',
    'The stability conditions mirror recursive self-distillation: the reward signal must be verified or grounded (experience, not self-judgment), and coverage must be managed (the critic\'s validity region grows only over experienced state space — exploration policy is the growth policy). The counterfactual signal for value refresh comes from the world-model pillar: imagined rollouts scored by verifiers extend the critic\'s coverage without environment cost.',
  ],
  claims:
    'The sheet attributes long-run decision distillation via reward/value transfer. Unconfirmed exact title; the direction follows critic-pretraining (Pretrain Value Not Reward) and self-improvement-loop results.',
  limitations: [
    'No reviewed primary source for this exact title.',
    'Critic staleness across generations: value structure shifts as capability grows; the substrate needs scheduled refresh.',
    'Value coverage growth depends on exploration, which the loop does not itself solve.',
  ],
  program:
    'This is the training-loop sketch for the whole program: value pretraining refreshed recursively by verified experience, the world model supplying counterfactual signal in between. The Preference Lab\'s filtered rounds demonstrate the stability condition.',
  keyIdea:
    'Across self-improvement generations, distill the accumulated reward/value structure rather than the policy — the critic is the compact, persistent carrier of competence.',
  lab: 'preference',
  labFraming: 'Run preference/value training rounds with verification filtering; watch which asset (ranking vs policy) stays stable.',
  diagram: 'distill-loop',
  category: 'value-credit',
  prereqs: ['pretrain-value-not-reward', 'recursive-self-distillation-improves-reasoning-in-large-language-models'],
  followUps: ['pretrain-value-not-reward', 'hierarchical-credit-assignment-for-multi-turn-agentic-reinforcement-learning'],
  caveat: 'The evaluation sheet could not confirm this exact title in targeted searches; see the evidence-status tag.',
})
