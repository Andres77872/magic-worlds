import type { AssistantCardDocument, AssistantCardType } from '@/shared/types/assistant.types'
import type { AssistantAdapter } from './assistantModel'
import { stripCardBodyOrganization } from '@/infrastructure/api/workspaceContract'
import { suggestionFromMessage } from '@/features/charaStudio/studioModel'

const withoutPlaceType = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(withoutPlaceType)
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
            .filter(([key]) => key !== 'place_type' && key !== 'placeType')
            .map(([key, child]) => [key, withoutPlaceType(child)]),
    )
}

/**
 * The card on the author's screen as the model reads it. Organization is
 * server-owned read metadata, so what is sent is content only. What the form
 * left out (`undefined`) goes as absent.
 */
export function openCardDocument(card: Record<string, unknown>): Record<string, unknown> {
    const document = stripCardBodyOrganization(withoutPlaceType(card) as Record<string, unknown>) as Record<string, unknown>
    return Object.fromEntries(Object.entries(document).filter(([, value]) => value !== undefined))
}

/** Current-card input is optional, but when present the backend requires a saved id. */
function normalizedCurrentCard(
    card: Record<string, unknown>,
    cardId: string | null,
    cardType: AssistantCardType,
    savedCard: AssistantCardDocument | null,
): Record<string, unknown> | null {
    if (!cardId) return null
    const result: Record<string, unknown> = { ...openCardDocument(card), id: cardId }
    if (cardType === 'adventure_template') {
        // The form leaves out what is not chosen; the server reads the scene as a whole,
        // so an adventure without a protagonist, cast or world says so explicitly.
        result.persona ??= null
        result.characters ??= []
        result.world ??= null
        result.category ??= null
    }
    // Form payloads contain authored fields only. Revision markers must come from
    // the server's editable snapshot, never invented defaults or old form data.
    const revisionKeys = [
        'latest_version_id', 'latest_version_number', 'has_draft',
        'draft_updated_at', 'draft_based_on_version_number',
    ]
    if (!savedCard || savedCard.id !== cardId || revisionKeys.some((key) => savedCard[key] === undefined)) {
        throw new Error('Missing card assistant revision metadata')
    }
    for (const key of revisionKeys) result[key] = savedCard[key]
    // The strict DTO forbids even is_draft:false on the published fallback.
    delete result.is_draft
    delete result.based_on_version_number
    if (savedCard.has_draft === true) {
        result.is_draft = savedCard.is_draft
        result.based_on_version_number = savedCard.based_on_version_number
    }
    return result
}

/**
 * The card creators' copilot. In an editor each turn proposes: it sends the form as
 * it is on screen, saved or not, and the reply comes back for that form. Chara
 * Studio keeps the turns that save: a draft talks to an unbound conversation
 * (`current: null`) and a saved card sends its live form. Whenever the
 * conversation is bound, the saved revision goes along, so the server refuses a
 * turn over a card that was changed elsewhere meanwhile.
 */
export const cardAssistantAdapter: AssistantAdapter<'card'> = {
    kind: 'card',
    lifecycle: 'panel',
    scope: (binding) => ({ kind: 'card', card_type: binding.cardType, ...(binding.targetId ? { card_id: binding.targetId } : {}) }),
    title: (binding) => binding.title,
    turnBody: (binding, message, bound, ask) => {
        const visual = binding.cardType === 'character' && (binding.visualStudio || suggestionFromMessage(message))
            ? { visual_studio: true as const } : {}
        if (binding.propose) return {
            kind: 'card', message, card_type: binding.cardType, apply: 'propose',
            current: openCardDocument(binding.current),
            ...visual,
            ...(ask ? { ask } : {}),
            ...(binding.sources?.length ? { sources: binding.sources } : {}),
            ...(bound ? { expected_revision: bound.cas.revision, expected_content_hash: bound.cas.content_hash } : {}),
        }
        return bound ? {
            kind: 'card',
            message,
            card_type: binding.cardType,
            ...visual,
            current: binding.savedOnly ? null : normalizedCurrentCard(binding.current, binding.targetId, binding.cardType, bound.target),
            expected_revision: bound.cas.revision,
            expected_content_hash: bound.cas.content_hash,
        } : {
            kind: 'card', message, card_type: binding.cardType, current: null,
            ...visual,
            ...(binding.cardType === 'character' && binding.current.role === 'persona' ? { creation_role: 'persona' as const } : {}),
        }
    },
}
