import { describe, expect, it } from 'vitest'
import { CAPABILITIES_EL_FREE, CAPABILITIES_EL_PLUS, CAPABILITIES_EL_PRO } from '../fixtures'
import { defaultPreviewTier } from './TierToggle'

describe('defaultPreviewTier', () => {
    it('starts from the stored preference when the plan allows it', () => {
        expect(defaultPreviewTier(CAPABILITIES_EL_PRO)).toBe('expressive')
        expect(defaultPreviewTier(CAPABILITIES_EL_PLUS)).toBe('standard')
        expect(defaultPreviewTier({ ...CAPABILITIES_EL_FREE, narration_tier: 'expressive' })).toBe('standard')
        expect(defaultPreviewTier(null)).toBe('standard')
    })
})
