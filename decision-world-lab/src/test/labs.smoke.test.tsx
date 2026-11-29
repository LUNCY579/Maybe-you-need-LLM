import { describe, expect, it } from 'vitest'
import { render, fireEvent, waitFor, cleanup, within } from '@testing-library/react'
import { afterEach } from 'vitest'
import {
  PolicyGradientLab,
  VerifierLab,
  AdaptiveComputeLab,
} from '../labs/rl-labs'
import { PreferenceLab, ValueDistributionLab } from '../labs/preference-value'
import { WorldModelLab } from '../labs/world-model'
import {
  AttentionLab,
  SsmMemoryLab,
  HopfieldLab,
  PositionBiasLab,
} from '../labs/sequence-labs'
import {
  MoERoutingLab,
  ResidualStreamLab,
  ContrastiveAlignmentLab,
} from '../labs/arch-labs'
import {
  OptimizerLab,
  GrokkingLab,
  SaeLab,
  DistillationLab,
  ScalingLab,
  TokenizerLab,
} from '../labs/training-labs'
import { DiffusionLab, EnergyScoringLab } from '../labs/dynamics-labs'

const labs: [string, React.ComponentType][] = [
  ['diffusion', DiffusionLab],
  ['policy-gradient', PolicyGradientLab],
  ['verifier', VerifierLab],
  ['adaptive-compute', AdaptiveComputeLab],
  ['preference', PreferenceLab],
  ['value-distribution', ValueDistributionLab],
  ['world-model', WorldModelLab],
  ['attention', AttentionLab],
  ['ssm-memory', SsmMemoryLab],
  ['hopfield', HopfieldLab],
  ['position-bias', PositionBiasLab],
  ['moe-routing', MoERoutingLab],
  ['residual-stream', ResidualStreamLab],
  ['contrastive-alignment', ContrastiveAlignmentLab],
  ['optimizer', OptimizerLab],
  ['grokking', GrokkingLab],
  ['sae', SaeLab],
  ['distillation', DistillationLab],
  ['scaling', ScalingLab],
  ['tokenizer', TokenizerLab],
  ['energy-scoring', EnergyScoringLab],
]

afterEach(cleanup)

describe('labs smoke: every lab renders and runs', () => {
  for (const [name, Lab] of labs) {
    it(`${name} renders and survives a run`, async () => {
      const { container, unmount } = render(<Lab />)
      const run = within(container).getAllByRole('button', { name: /run/i })[0]
      expect(run).toBeTruthy()
      fireEvent.click(run)
      await waitFor(
        () => {
          // after a run some result content must appear (readouts, charts or canvases)
          const readout = container.querySelector('.readout, .legend, svg polyline, svg circle, .mono')
          expect(readout).toBeTruthy()
        },
        { timeout: 20000 },
      )
      unmount()
    })
  }
})
