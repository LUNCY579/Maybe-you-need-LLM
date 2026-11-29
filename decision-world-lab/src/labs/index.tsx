import type { LabId } from '../data/papers'
import { PolicyGradientLab, VerifierLab, AdaptiveComputeLab } from './rl-labs'
import { PreferenceLab, ValueDistributionLab } from './preference-value'
import { WorldModelLab } from './world-model'
import { AttentionLab, SsmMemoryLab, HopfieldLab, PositionBiasLab } from './sequence-labs'
import { MoERoutingLab, ResidualStreamLab, ContrastiveAlignmentLab } from './arch-labs'
import { OptimizerLab, GrokkingLab, SaeLab, DistillationLab, ScalingLab, TokenizerLab } from './training-labs'
import { DiffusionLab, EnergyScoringLab } from './dynamics-labs'
import type { ComponentType } from 'react'

export const labComponents: Partial<Record<LabId, ComponentType>> = {
  'policy-gradient': PolicyGradientLab,
  preference: PreferenceLab,
  'value-distribution': ValueDistributionLab,
  'world-model': WorldModelLab,
  verifier: VerifierLab,
  attention: AttentionLab,
  'ssm-memory': SsmMemoryLab,
  hopfield: HopfieldLab,
  'moe-routing': MoERoutingLab,
  optimizer: OptimizerLab,
  grokking: GrokkingLab,
  sae: SaeLab,
  'residual-stream': ResidualStreamLab,
  diffusion: DiffusionLab,
  'energy-scoring': EnergyScoringLab,
  tokenizer: TokenizerLab,
  distillation: DistillationLab,
  scaling: ScalingLab,
  'position-bias': PositionBiasLab,
  'adaptive-compute': AdaptiveComputeLab,
  'contrastive-alignment': ContrastiveAlignmentLab,
}
