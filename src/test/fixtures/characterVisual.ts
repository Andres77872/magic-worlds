import { apiService } from '@/infrastructure/api'
import type { VisualSelection } from '@/shared'
import type { MediaQuote } from '@/shared/types/credits.types'
import { fixtureContext } from '@/features/credits/credit.fixtures'
import portrait from '@/assets/marketing/showcase/mira.webp'
import other from '@/assets/marketing/showcase/lyra.webp'

export const chatVisual: VisualSelection = {
    revision: 1,
    references: [{ card_id: 'mara', name: 'Mara', role: 'character', asset_id: 'portrait-mara' }],
}

export function referenceQuote(credits = 0): MediaQuote {
    const { balance } = fixtureContext
    return {
        operation: 'image_generation', request_id: 'preview', preview_only: true, mode: 'active',
        max_credits: credits, payer: credits ? 'platform' : 'user_byok', eligible: true, requires_confirmation: false,
        policy_hash: balance.policy_hash, activation_revision: balance.activation_revision,
        account_sequence: balance.account_sequence, policy_revision: balance.policy_revision,
        expires_at: 1_900_000_000, reason_code: null,
        funding_options: credits
            ? [{ source: 'included', max_credits: credits, remaining_after: balance.included_available - credits, requires_confirmation: false }]
            : [{ source: 'user_byok', max_credits: 0, requires_confirmation: false }],
    }
}

/** Local illustrations for Storybook. Never request private data or save an upload. */
export function fixturePortraits() {
    const original = apiService.fetchProtectedMediaBlob
    const fixture: typeof original = async url => {
        const asset = url.endsWith('/images/assets/portrait-mara') ? portrait
            : url.endsWith('/images/assets/portrait-other') ? other : null
        if (!asset) throw new Error('Unavailable preview')
        return (await fetch(asset)).blob()
    }
    apiService.fetchProtectedMediaBlob = fixture
    return () => {
        if (apiService.fetchProtectedMediaBlob === fixture) apiService.fetchProtectedMediaBlob = original
    }
}
