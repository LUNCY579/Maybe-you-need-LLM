import { registerNote } from '../data/papers'

// The Critical Missing sheet: 12 papers the evaluation identifies as essential
// to the decision/world-model program but absent from the 100-paper image.

registerNote('muzero', {
  tldr:
    'MuZero is the purest expression of the decision-aware world model: it learns only what planning needs — a latent dynamics function, a prediction function (policy and value from the latent), and a reward function — *without ever reconstructing observations*. Acting is Monte-Carlo tree search over latent transitions, guided and backed-up by the learned value and policy; learning is a self-consistency loop where search improves the targets and improved targets improve the search. It matches model-free agents on Atari and surpasses them on Go, chess and shogi from one algorithm.',
  context:
    'AlphaGo/AlphaZero required a perfect simulator; MuZero (Schrittwieser et al., Nature 2020) removed that requirement by learning the model — and, decisively, learning *only the planning-relevant part* of it. The prior state of the art (Value Prediction Networks, SimPLe) had tried pieces of this; MuZero\'s search-integrated training loop made it work at superhuman scale. EfficientZero later matched sample-efficiency records with the same architecture; Stochastic MuZero extended it to stochastic environments.',
  mechanism: [
    'The three-headed latent: from an observation, a representation function h produces latent s₀; the dynamics function g(s, a) predicts next latent s′ and reward r; the prediction function f(s) produces policy p and value v from any latent. No decoder exists — the latent is shaped entirely by the planning objective. Search: MCTS where PUCT selection uses the learned policy prior, leaf evaluation uses the learned value, and expansion uses the learned dynamics. The search output (improved policy, improved value) becomes the training target for f and h — the self-consistency loop that makes search and learning improve each other within one iteration.',
    'Why this is the compactness thesis made real: a generative world model spends capacity on reconstructing what an agent will never need; MuZero spends it on transitions, values and rewards — the statistics of the decision problem. The empirical demonstration is the model\'s superhuman play in domains where the "observation" is a board state (perfect information) and its parity with model-free agents on Atari (where reconstruction would be the easy but wasteful path).',
    'The practical lessons for this program: (1) the latent must be *trained with the search in the loop* — a world model trained purely by prediction quality is not automatically a good planning substrate; (2) value/policy priors are what make shallow search strong; (3) consistency targets (search-improved) are the self-supervision that keeps the latent honest.',
  ],
  claims:
    'Superhuman Go/chess/shogi from scratch (surpassing AlphaZero in Elo per compute); Atari performance exceeding prior model-based and matching model-free SOTA; one algorithm, no game-specific knowledge. Reviewed source (Nature). The sheet gives it the only 10/10 in the workbook.',
  limitations: [
    'MCTS at decision time is expensive — EfficientZero/SoftTreeMax-style reductions address it but planning cost remains the deployment bottleneck.',
    'Deterministic-environment assumption in the base algorithm (Stochastic MuZero needed for real stochasticity).',
    'Training complexity: the search-in-the-loop self-consistency is intricate to implement and tune.',
  ],
  program:
    'The archetype of the compact decision module — dynamics + policy + value + search in latent space, no reconstruction overhead. The lab\'s planner is a miniature of exactly this loop, with the transition model learned from a limited interaction budget.',
  keyIdea:
    'Learn only what planning needs — latent transitions, values, policies, rewards — and search in that latent space without ever decoding observations.',
  lab: 'world-model',
  labFraming: 'The lab\'s tree search runs over the learned latent transitions — watch how the interaction budget (model quality) bounds the planning quality.',
  diagram: 'planning-tree',
  category: 'world-models',
  prereqs: [],
  followUps: ['td-mpc2', 'dreamerv3', 'world-models-ha-schmidhuber'],
})

registerNote('dreamerv3', {
  tldr:
    'DreamerV3 (Hafner et al., Nature 2025) trains agents entirely inside a learned world model: a recurrent state-space model with discrete latents learns to predict observations and rewards; an actor and critic train on *imagined* latent rollouts seeded from replay states; the environment is touched only to refresh the model\'s data. First agent to collect Minecraft diamonds from scratch without human data, robust across 150+ tasks with fixed hyperparameters.',
  context:
    'The Dreamer line (2019-2025) is the "train in imagination" lineage — the alternative to MuZero\'s "search in imagination". DreamerV3 is the general-purpose consolidation: fixed hyperparameters across every domain tested, which is the rarest property in RL and the reason it anchors the sheet\'s recommendations.',
  mechanism: [
    'The RSSM: a deterministic recurrent path plus a discrete (categorical) stochastic latent per step — discrete latents avoid the variance instabilities of Gaussian states and enable straight-through gradient estimation. Training has three losses: reconstruction (observation prediction), prediction (reward, continuation), and KL regularisation with *free bits* (a floor on the KL term preventing latent collapse — the model cannot shut down its stochastic state to make prediction trivial). Symmetric log predictions handle the scale range of rewards and observations.',
    'The actor-critic in imagination: from a replayed state, roll the world model forward H steps under the current policy; the actor maximises imagined returns (with straight-through gradients through the discrete latents); the critic regresses λ-returns of imagined trajectories, with EMA-target stabilisation and two-hot reward encoding. Because gradients flow through the imagined rollouts, learning is dense and safe — no environment risk during policy improvement. Real interaction happens in the data-collection phase only.',
    'The scale recipe: world-model size, horizon, and batch are the only knobs; the reported robustness (150+ tasks, 8 domains, one config) is the empirical claim that this loop, done carefully, does not need per-domain tuning — the strongest evidence available that the compact latent world-model loop is a general agent substrate.',
  ],
  claims:
    'Minecraft diamonds from scratch (first); positive results across all benchmark domains with fixed hyperparameters; strong data-efficiency on CS:GO-scale tasks. Reviewed source (Nature). Sheet score 10/10.',
  limitations: [
    'World-model error compounds over imagination horizons; the horizon-length choice is a trust decision the paper manages empirically.',
    'Discrete latent + reconstruction remains more compute than reconstruction-free alternatives (TD-MPC2) at equal performance on some continuous-control tasks.',
    'Exploration is not solved — DreamerV3 relies on task rewards; open-ended variants need exploration machinery.',
  ],
  program:
    'The sheet\'s second 10/10 and the fully-realised loop of the world pillar: predictive latent dynamics plus policy training inside imagination. The lab\'s imagined-rollout control demonstrates how much real interaction the policy needs when trained on dreams.',
  keyIdea:
    'Train the actor and critic on imagined latent rollouts of a learned recurrent world model — the environment is touched only to refresh the model\'s data.',
  lab: 'world-model',
  labFraming: 'Watch how much real interaction the policy needs when its gradients come from imagined rollouts.',
  diagram: 'world-loop',
  category: 'world-models',
  prereqs: ['planet', 'world-models-ha-schmidhuber'],
  followUps: ['td-mpc2', 'muzero'],
})

registerNote('contrastive-value-learning-mazoure', {
  tldr:
    'Mazoure et al. (ICML 2023) learn implicit multistep dynamics that directly score actions for offline RL: train representations with a contrastive objective that pulls (state, action) embeddings toward the embeddings of resulting future states and returns — so value becomes a similarity computation in the learned space, and multi-step value is encoded by the contrastive geometry rather than by bootstrapping through an explicit dynamics model.',
  context:
    'Offline RL\'s core difficulty is distribution shift: bootstrapped value learning amplifies errors on unvisited actions. Contrastive/geometric approaches sidestep the dynamics model — value lives in the embedding geometry, learned directly from the offline data\'s transition structure. This paper is the confirmed source behind the sheet\'s #1 decision paper (Contrastive Value Pretraining).',
  mechanism: [
    'The objective: InfoNCE-style contrasts where the positive pair is ((s, a), future outcome) — future state, discounted return, or reward-bearing transition — and negatives are mismatched pairs sampled in batch. The resulting embedding space has the property that "what happens next" is a direction: states leading to similar futures cluster, and action-scoring becomes proximity lookup. Multi-step value is implicit because the contrast target already encodes accumulated outcome — no TD bootstrapping through a learned transition function is needed, which removes the error-compounding channel entirely.',
    'The policy layer: score candidate actions by their embedding\'s proximity to the goal-conditioned target; extraction can be a simple head or CEM-style search over action embeddings. The compactness payoff is the sheet\'s headline: the world model exists *only as geometry* — no transition network, no rollout machinery.',
  ],
  claims:
    'Strong offline-RL results on standard benchmarks (D4RL-class) with a fraction of the machinery; the implicit-dynamics framing validated by ablations against explicit-model variants. Reviewed source (PMLR v229).',
  limitations: [
    'Contrastive geometry is only as good as the negative sampling — degenerate negatives distort the space.',
    'Implicit value is harder to inspect or correct than an explicit transition model.',
    'Transfer across reward functions requires re-anchoring the geometry.',
  ],
  program:
    'This is the confirmed anchor of the sheet\'s top decision recommendation: the value head and the world model collapse into a single embedding space — the most compact architecture the program envisages. The lab\'s contrastive-pretraining toggle demonstrates the geometry-first critic.',
  keyIdea:
    'Encode value directly in contrastive geometry: align (state, action) embeddings with future outcomes so scoring actions is a similarity lookup.',
  lab: 'value-distribution',
  labFraming: 'Enable contrastive pretraining to shape the state embedding before critic training; compare sample efficiency against learning from scratch.',
  diagram: 'value-pretrain',
  category: 'value-credit',
  prereqs: [],
  followUps: ['contrastive-value-pretraining-for-sample-efficient-reinforcement-learning', 'pretrain-value-not-reward'],
})

registerNote('td-mpc2', {
  tldr:
    'TD-MPC2 (Hansen et al., ICLR 2024) is the scalable, task-conditioned latent world model for continuous control: one encoder + latent dynamics + reward head + task-conditioned value head trained across many tasks, with model-predictive control by shallow tree search *in latent space* at decision time. The crucial shaping choice: the latent model is trained with TD-learning on value (hence TD-MPC) — consistent with the critic, not with observation reconstruction.',
  context:
    'TD-MPC (2022) established the recipe single-task; TD-MPC2 scaled it: 300M parameters, 100+ continuous-control tasks in one agent, multi-task and lifelong behaviour — the continuous-control counterpart to MuZero\'s discrete dominance, and the existence proof that task-centric latent world models scale.',
  mechanism: [
    'The shaping insight: a latent dynamics model trained to reconstruct observations optimises the wrong objective for planning — perceptual fidelity, not decision relevance. TD-MPC2 trains the latent with a TD objective (the value-consistency loss across imagined transitions) plus reward prediction, so the latent encodes decision-relevant structure; observations enter only through the encoder. Planning at decision time: sample action sequences, roll the latent dynamics, back up value estimates along the tree (a shallow, cheap MCTS analogue suited to continuous actions).',
    'The multi-task layer: task conditioning enters the value head and reward head (task embeddings), while the encoder and dynamics stay shared — the compactness thesis at the multi-task level: one transition model, many value/reward heads. Lifelong learning follows from the same structure (add a task head, fine-tune it).',
  ],
  claims:
    'A single 300M-parameter agent across 100+ continuous-control tasks with strong multi-task and lifelong performance, exceeding per-task specialists in aggregate; consistent gains from the TD-shaping ablation. Reviewed source (ICLR 2024).',
  limitations: [
    'Continuous-control focus; discrete/token-action domains need the MuZero-style variant.',
    'Planning cost per step, though shallow, remains above model-free inference.',
    'Task-embedding design for open-ended task spaces is unresolved.',
  ],
  program:
    'The continuous-control half of the program\'s target architecture — the world model built around the critic rather than the pixels. The lab\'s planner with a value-shaped critic is a direct miniature.',
  keyIdea:
    'One task-conditioned latent dynamics model shaped by TD learning, with model-predictive tree search in latent space — a world model built around the critic, not the pixels.',
  lab: 'world-model',
  diagram: 'planning-tree',
  category: 'world-models',
  prereqs: ['muzero'],
  followUps: ['muzero', 'dreamerv3'],
})

registerNote('world-models-ha-schmidhuber', {
  tldr:
    'The 2018 "World Models" paper established the recipe in minimal form: a VAE compresses each observation to a small latent; an MDN-RNN predicts the next latent given latent and action; a tiny feedforward controller maps (latent, hidden state) to action — trained *inside the RNN\'s dream* rather than the real environment. The controller is small enough to train by evolution.',
  context:
    'Ha & Schmidhuber (2018) is the program\'s historical anchor: every latent world-model entry here is a scaling or correction of this design. Its two lasting contributions are conceptual — dream training, and the observation that a policy can *exploit* the world model\'s imperfections (overfit to the dream) — and its practical one: a tiny policy suffices on top of good compact models.',
  mechanism: [
    'The three components: VAE (compress observation to z, 32 dims in the car-racing demo), MDN-RNN (mixture-density network RNN predicting the distribution over next z — stochasticity modelled explicitly), controller (a small linear map from [z, RNN hidden] to action, trained by CMA-ES evolution — no gradients, which avoids the gradient-through-the-model instability of the era).',
    'Dream training: the controller trains entirely on rollouts generated by the RNN — the policy never touches the real environment during learning. The celebrated pathology: the policy discovers dynamics *errors* of the model and exploits them (the "cheating the dream" phenomenon in the Hallucinatory RL follow-up — e.g., exploiting a glitch that gives infinite reward in the dream). The lesson is structural: model error is adversarial when a policy optimises against the model; mitigation is model improvement, trust-region horizons, or real-environment regularisation.',
  ],
  claims:
    'Competitive scores on VizDoom and car-racing from inside the dream; the tiny-controller result (a few hundred parameters) demonstrated that most of the perceptual/cognitive work belongs to the learned model. Reviewed-adjacent classic.',
  limitations: [
    'Dream exploitation — policies optimise model errors (the central unresolved tension of model-based RL).',
    'Small scale: the demos are simple environments; scaling required the Dreamer line\'s machinery.',
    'Evolution-based controller training does not scale.',
  ],
  program:
    'The atlas\'s historical anchor for the world pillar. The lab\'s latent-planning loop is its direct descendant; the dream-exploitation lesson is why the lab measures prediction error alongside success.',
  keyIdea:
    'VAE + RNN + tiny controller: learn compact latent dynamics, then train the policy inside the dream — the original minimal world-model agent.',
  lab: 'world-model',
  diagram: 'world-loop',
  category: 'world-models',
  prereqs: [],
  followUps: ['planet', 'dreamerv3'],
})

registerNote('planet', {
  tldr:
    'PlaNet (Hafner et al., 2019) introduced learning latent dynamics directly from pixels with a recurrent state-space model (RSSM): a stochastic latent combined with a deterministic recurrent path, trained by variational inference with observation reconstruction, and acting by the cross-entropy method planning in latent space — online model-based RL from images with far better data efficiency than model-free baselines.',
  context:
    'PlaNet is the RSSM ancestor of Dreamer: the stochastic+deterministic latent design it introduced became the standard state representation of the Dreamer line and, broadly, of latent world models. Its online-training result (learning while acting, no offline model-fitting phase) was the practical unlock.',
  mechanism: [
    'The RSSM: h_t (deterministic GRU state) carries long-term information reliably; s_t (stochastic latent, sampled from a diagonal Gaussian conditioned on [h_t, encoded observation]) carries uncertainty about the current state. The variational training balances reconstruction (the model must retain what observations need) against KL (the prior from the recurrent path vs the posterior from the observation — the model must not encode more than it can predict). Planning: CEM over action sequences — sample candidate sequences, evaluate by rolling the learned model and summing predicted rewards plus value estimates, re-sample around the elites.',
    'Why the stochastic latent matters: in partially observed environments, the deterministic path alone overconfidently predicts; the stochastic latent maintains a distribution over plausible states, so plans hedge. This is the design answer to "how should latents represent uncertainty about the future" — the question the distributional-critic note answers for values and the RSSM answers for states.',
  ],
  claims:
    'Outperformed model-free baselines (A3C, DQN-family) in data efficiency on continuous-control from pixels; established the RSSM as the latent-world-model standard. Reviewed source (PMLR v97).',
  limitations: [
    'Reconstruction-based training costs compute and can waste capacity on task-irrelevant detail (the reconstruction-free line — TD-MPC2 — responds).',
    'CEM planning is sample-inefficient per step compared to learned policies.',
    'Short planning horizons in practice due to model error growth.',
  ],
  program:
    'The RSSM is the standard answer to uncertainty-carrying latent state; the lab\'s latent rollouts with stochastic slips illustrate the same mechanics.',
  keyIdea:
    'A stochastic-plus-deterministic recurrent latent trained from pixels by variational inference, with CEM planning in latent space — online model-based RL from images.',
  lab: 'world-model',
  diagram: 'latent-rollout',
  category: 'world-models',
  prereqs: ['world-models-ha-schmidhuber'],
  followUps: ['dreamerv3', 'td-mpc2'],
})

registerNote('decision-transformer', {
  tldr:
    'Decision Transformer recasts offline RL as sequence modelling: condition a transformer on (return-to-go, state, action) triples, train it autoregressively, and evaluate by specifying the desired return — the model emits actions that achieve it. No policy gradient, no Q-learning; "value" is an input token, and planning across a trajectory is next-token prediction. It matched established offline-RL baselines with dramatically simpler machinery.',
  context:
    'Chen et al. (2021) — with the contemporaneous Trajectory Transformer — posed the "LLM as policy" hypothesis in its purest form: decision-making as sequence prediction. It is the design point against which the verified-RL agenda (R1 and successors) defines itself: if sequence modelling suffices, the RL machinery is unnecessary; R1\'s results say it is necessary for *improvement beyond the data*, while DT captures the *within-data* behaviour.',
  mechanism: [
    'The conditioning trick: return-to-go (the remaining return target, decremented as the trajectory progresses) is prepended at each timestep; at evaluation, the desired return is set high and decremented as rewards arrive — the model then behaves like a goal-conditioned policy whose goal is a number. Training is standard causal transformer next-token prediction over the triple sequence. The mechanism\'s strength: no bootstrapping, no value estimation error — the "critic" is the training data\'s return statistics.',
    'The fundamental limit: DT can only reproduce (conditional versions of) the training distribution\'s behaviour — it interpolates, never exceeds the best trajectories in the data. Follow-up work (Q-learning DT variants, online DT) patches this partially; the clean statement of the boundary is the paper\'s own framing as offline RL.',
  ],
  claims:
    'Matched or exceeded model-free offline-RL baselines (CQL/TD3+BC-class) on Atari and D4RL at the time, with stable training (no RL optimisation pathologies). Reviewed-adjacent: heavily replicated.',
  limitations: [
    'Cannot exceed the data — no exploration, no improvement beyond demonstrated returns.',
    'Return-conditioning can be brittle: out-of-distribution return targets produce degenerate behaviour.',
    'Long-horizon credit is implicit in the sequence, which limits extrapolation to longer tasks.',
  ],
  program:
    'The "LLM as policy" baseline of the whole program: decision-making as sequence prediction. The lab\'s world-model planner is the RL counterpart; the contrast between the two defines what RL adds.',
  keyIdea:
    'Make reward a conditioning input: a sequence model trained on trajectories acts by autoregression toward a specified return-to-go.',
  lab: 'world-model',
  diagram: 'dt-sequence',
  category: 'world-models',
  prereqs: ['language-models-are-few-shot-learners'],
  followUps: ['deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning', 'contrastive-value-learning-mazoure'],
})

registerNote('pretrain-value-not-reward', {
  tldr:
    'A 2026 ICLR paper-slot (sheet-scored 10/6): pretrain a *value critic* decoupled from the action policy — the critic learns return prediction broadly (across behaviours, goals or tasks) while the policy trains against the pretrained critic, rather than actor and critic being trained jointly on the same data as in standard actor-critic. The claimed payoff: a stable, general-purpose value substrate that any policy head can exploit.',
  context:
    'Standard actor-critic couples the critic to the policy\'s own exploration — the critic learns values of the states *this policy* visits, and co-adaptation makes both brittle. Pretraining the critic decouples them: value as infrastructure, like the encoder in the sheet\'s prototype.',
  mechanism: [
    'The decoupling: the critic is trained on a broad distribution of behaviour (offline data, diverse policies, multiple goals) so its value estimates are valid off the current policy\'s trajectory — precisely the property that makes off-policy evaluation and reuse possible. The policy then trains against the frozen (or slowly-updated) critic, inheriting a value substrate whose errors are not correlated with the policy\'s own exploration path — the co-adaptation pathology that destabilises actor-critic is structurally removed.',
    'The connection to the program\'s prototype: pretrained encoder + pretrained value substrate + thin policy head = the most compact decision stack the sheet describes. The open questions the slot leaves: what distribution the value pretraining should cover (coverage determines the critic\'s validity region), and how the critic updates when the policy leaves its coverage (the OOD-value problem off-policy methods always face).',
  ],
  claims:
    'Sheet status: ICLR 2026 listing with a confirmed source URL — "Established" per the sheet, though recent; treat quantitative claims as preliminary until replicated.',
  limitations: [
    'Recent and unreplicated — the sheet\'s own evidence field should be read as provisional.',
    'Critic coverage is the binding constraint; value pretraining off-distribution inherits OOD-value errors.',
    'Decoupling removes the critic\'s adaptivity — on-policy precision is traded for off-policy validity.',
  ],
  program:
    'A pretrained value substrate is the natural companion of the pretrained encoder — the decision head becomes a thin layer over (encoder + critic). The Value & Uncertainty Lab\'s pretraining toggle demonstrates the substrate idea.',
  keyIdea:
    'Pretrain the critic as a decoupled, general-purpose return evaluator; train policies against it — value as infrastructure, not as a co-trained component.',
  lab: 'value-distribution',
  diagram: 'value-pretrain',
  category: 'value-credit',
  prereqs: ['contrastive-value-learning-mazoure'],
  followUps: ['distributional-value-heads-for-language-model-critics', 'recursive-reward-distillation-for-open-ended-agents'],
})

registerNote('v-jepa-2', {
  tldr:
    'V-JEPA 2 (Meta, 2025) scales joint-embedding predictive architecture to video: a ViT trained by *latent prediction* — predicting the representation of future frames in embedding space, never reconstructing pixels — on over a million hours of video; the action-conditioned variant (V-JEPA 2-AC) learns latent dynamics from unlabeled robot interaction, enabling planning that transfers zero-shot to new robots for pick-and-place-class manipulation.',
  context:
    'JEPA (LeCun\'s joint-embedding predictive architecture program) answers the "what should a world model predict" question with: representations, not pixels — prediction in embedding space avoids the compute waste and irrelevant detail of reconstruction, while still forcing the model to understand dynamics. V-JEPA 2 is the line\'s internet-scale, action-conditioned delivery.',
  mechanism: [
    'The pretraining: video encoder ViT; targets are future clip embeddings produced by an EMA-target encoder (the BYOL-style stabilisation); the predictor maps context-clip features to future-clip features in embedding space; loss is smooth-L1 in latent space. No decoder, no pixel loss — the model learns *what changes* between t and t+k without representing how it looks. The action-conditioned variant adds robot interaction data (Droid-class) with actions as conditioning, producing a latent dynamics model usable by MPC: sample action sequences, predict latent trajectories, score with a learned or handcrafted objective, act.',
    'The zero-shot transfer claim is the striking part: the model trained on web video plus unlabeled robot interaction plans successfully on *new* robots/environments without task-specific training — the "foundation world model" claim, at latent rather than generative scale (compare Genie 2: interactive generation at pixel level, vastly more compute).',
  ],
  claims:
    'Understanding/prediction benchmarks (probing, anticipation) at frontier level among self-supervised video models; zero-shot planning on out-of-distribution robots for manipulation; the latent-prediction-vs-reconstruction ablation supporting the JEPA design. Sheet status: Established with a Meta source page.',
  limitations: [
    'Planning objectives must be defined in latent space — scoring imagined trajectories needs a value/similarity head whose design is task-specific.',
    'Latent prediction is hard to introspect: what the model "understands" is measured indirectly.',
    'Manipulation-class tasks only so far; long-horizon, contact-rich and deformable-object domains remain open.',
  ],
  program:
    'The internet-scale, self-supervised route to the world pillar: latent dynamics learned without labels or rewards, directly usable for planning — the "world model from video" reference the program\'s observation-encoder plans build on.',
  keyIdea:
    'Predict future *representations*, not pixels: latent-space video prediction at internet scale yields action-conditioned models that plan robot manipulation zero-shot.',
  lab: 'world-model',
  diagram: 'latent-rollout',
  category: 'world-models',
  prereqs: ['an-image-is-worth-16x16-words-transformers-for-image-recognition-at-scale'],
  followUps: ['genie-2', 'la-jepa', 'td-mpc2'],
})

registerNote('genie-2', {
  tldr:
    'Genie 2 (DeepMind, 2024) is a large-scale foundation *generative* world model: an autoregressive transformer trained on video that generates interactive, playable 3D environments from a single image — with consistent environments, object permanence and keyboard/mouse action conditioning. It is the explicit high-compute, pixel-level pole of the world-model spectrum: trading compactness for fidelity and generality.',
  context:
    'Genie 2 follows Genie (2024, 2D platformer worlds) into full 3D interactive generation. Its role in this atlas is definitional: it marks the expensive, generative end against which the compact latent planners (MuZero, TD-MPC2, V-JEPA) are measured — the sheet gives it a decision score of 5 precisely because pixel generation is not what a compact decision loop needs, while its world score (10) reflects the fidelity of the learned dynamics.',
  mechanism: [
    'The architecture: a spatiotemporal video transformer with an autoregressive latent dynamics model over compressed video tokens; action conditioning injects the controller state (keyboard/mouse) into the dynamics; a factorised space/time attention design handles the token count; the decoder is diffusion-based (a video diffusion model conditioned on the latent dynamics) — the latent handles "what happens next", the diffusion handles "how it looks". Training is on large web video with automatic annotation of action labels from gameplay-like footage.',
    'The emergent properties worth noting: object permanence, memory of off-screen content, imagined-agent behaviours, and consistent environments over long horizons — the classical criteria of a world model, demonstrated at generation quality. The cost profile is the counterweight: this is a frontier-compute system, and its use as an *agent substrate* (planning by generation) would be inference-bound.',
  ],
  claims:
    'Interactive 3D world generation from single images at 720p, long-horizon consistency, diverse environment types; the DeepMind technical report documents the emergent physics/agent behaviours. Sheet status: Established with a DeepMind blog source.',
  limitations: [
    'Compute: training and inference are frontier-scale; planning-by-generation is impractical as a decision loop.',
    'Fidelity ≠ physics: generated dynamics are plausible, not necessarily consistent/causal at the level control tasks need.',
    'Action spaces are keyboard/mouse-shaped; robot-embodiment action conditioning is a different system.',
  ],
  program:
    'The generative pole of the world-model spectrum — the contrast that defines the compactness thesis. The atlas\'s latent-rollout diagram shows what the compact end looks like; Genie 2 is the other end.',
  keyIdea:
    'An internet-scale generative video model that is also interactive: actions steer the generated world — pixel-level world modelling as a foundation-model play.',
  lab: 'world-model',
  diagram: 'latent-rollout',
  category: 'world-models',
  prereqs: [],
  followUps: ['v-jepa-2', 'dreamerv3'],
})

registerNote('la-jepa', {
  tldr:
    'The sheet\'s most aggressive compactness claim (10/10, flagged as a new November 2026 preprint): La-JEPA trains compact robot policies with latent world modeling — the model learns to predict future features JEPA-style, but at inference it produces only actions; the future-feature prediction head is a training-time scaffold that shapes the policy representation and is then discarded. All of the world model\'s benefit, none of its inference cost.',
  context:
    'The JEPA line\'s logical endpoint for control: if the purpose of a world model is to make a better policy, then at deployment only the policy matters — train with the world-model head, serve without it. This preprint (arXiv 2611.08156) claims exactly that, with 10/10 sheet scores that the sheet itself flags as unreplicated.',
  mechanism: [
    'The training: a policy network shares its representation with a JEPA-style prediction head that predicts future-state features (EMA-target, latent-space loss as in V-JEPA); the policy head is trained for task performance on top of the same representation. The prediction loss acts as an auxiliary task that organises the representation around dynamics — states that matter for the future are encoded distinctly — and once the representation is shaped, the prediction head can be dropped: inference runs encoder → action head only.',
    'Why this could work: auxiliary-task learning shows that multi-task objectives shape representations in ways that improve the primary task even after the auxiliary head is removed (the "learning by auxiliary task" result). The world-model auxiliary specifically biases the representation toward *controllable, outcome-relevant* features — the features a decision head needs. The open question is whether the shaping benefit survives head removal at scale, or whether the policy quietly depends on the prediction head\'s computational pathway.',
  ],
  claims:
    'Sheet-recorded claim: compact robot policies trained with future-feature prediction but inferring only actions, at 10/10 decision/world scores. Explicitly flagged: new November 2026 preprint, claims unreplicated.',
  limitations: [
    'Unreplicated preprint — the sheet flags it, and this atlas echoes the flag: treat as an aspiration, not a result.',
    'The mechanism (auxiliary-head shaping surviving removal) is established only in small-scale multi-task literature.',
    'Benchmark details and comparisons are those of a single preprint.',
  ],
  program:
    'The maximal-compactness end of the program: all world-model benefit, zero world-model inference cost — if it replicates. The evidence tag is prominent in the UI for a reason.',
  keyIdea:
    'Train a world-prediction head, then throw it away: future-feature prediction shapes the policy representation during training; inference uses only the action head.',
  lab: 'world-model',
  diagram: 'latent-rollout',
  category: 'world-models',
  prereqs: ['v-jepa-2'],
  followUps: ['v-jepa-2', 'td-mpc2'],
  caveat:
    'New November 2026 preprint (arXiv 2611.08156); claims not yet replicated. The sheet flags it explicitly — treat with appropriate caution.',
})

registerNote('lets-verify-step-by-step', {
  tldr:
    'Lightman et al. (OpenAI, 2023): on MATH, *process supervision* — scoring every step of the reasoning chain with human labels — reliably outperforms outcome supervision (scoring only the final answer), both for best-of-N selection accuracy and for OOD generalisation. The released PRM800K dataset (800K step-level labels) seeded the process-reward-model research line that the label-free variants in this atlas build on.',
  context:
    'The dense-vs-sparse supervision question for reasoning: outcome supervision\'s credit assignment is all-or-nothing across a 1000-token chain; process supervision\'s is per-step. The result — process wins on both in-distribution selection and OOD robustness — established process reward models (PRMs) as the standard verification instrument, despite their label cost.',
  mechanism: [
    'The comparison design: same base model, same data budget structure, two supervision modes for the verifier (RM): outcome (score final answers) vs process (score each step, labels collected by human contractors step-by-step). Evaluation: best-of-N reranking (select the candidate with the highest verifier score) across N, plus OOD test sets (different problem sources). The findings: process supervision dominates at every N; the gap widens on OOD — dense supervision teaches what *correct reasoning looks like*, which transfers, while outcome supervision teaches what *correct answers look like*, which memorises.',
    'The active-learning footnote is operationally important: process supervision\'s advantage grows with model scale in the paper\'s analysis — stronger models need finer-grained verification because their errors are subtler. And the known subsequent complication: PRMs trained on model-generated traces are gameable by policies trained against them (the verifier-policy co-evolution problem), which the label-free variants inherit in amplified form.',
  ],
  claims:
    'Process supervision beats outcome supervision across best-of-N budgets and OOD sets; 78% solve rate on a MATH subset at large N with the process verifier; PRM800K released. Reviewed source.',
  limitations: [
    'Human step labels are expensive — the motivating constraint for the label-free line.',
    'PRM score aggregation (min, mean, last-step) matters and is somewhat arbitrary.',
    'Verifier-policy co-evolution: PRMs can be hacked by policies optimised against them.',
  ],
  program:
    'Process reward models are the verified-decision pillar\'s dense signal source — the component that makes token-level credit assignment and faithful-trace supervision possible. The Verifier Lab\'s PRM panel is this mechanism.',
  keyIdea:
    'Score every reasoning step, not just the final answer: dense process supervision trains verifiers that beat outcome supervision on selection and OOD generalisation.',
  lab: 'verifier',
  labFraming: 'Compare the PRM selection mode against the outcome-only mode across candidate budgets.',
  diagram: 'verifier-trace',
  category: 'value-credit',
  prereqs: ['chain-of-thought-prompting-elicits-reasoning-in-large-language-models'],
  followUps: ['process-supervision-at-scale-training-verifiers-without-human-labels', 'deepseek-r1-incentivizing-reasoning-capability-in-llms-via-reinforcement-learning'],
})
