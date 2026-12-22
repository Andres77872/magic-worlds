/**
 * The saved cards and lorebooks an author asks a copilot to read. They go with
 * every request until the author takes them out, so what it writes agrees with
 * them, and the copilot never changes them.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useData } from '@/app/hooks'
import type { FocusKind, FocusRef } from '@/features/appAssistant/appKnowledge'
import type { FocusCandidate } from '@/features/appAssistant/components/AssistantFocusPicker'
import { documentCandidates } from '@/features/appAssistant/focusCandidates'
import { isAdventuresFeatureEnabled, isLorebooksFeatureEnabled } from '@/shared/featureFlags'
import type { AssistantCardType, AssistantDocumentReference } from '@/shared/types/assistant.types'

/** The server's limit (`MAX_SOURCES`): each one is a database read and its whole text goes into the prompt. */
export const SOURCE_LIMIT = 6

const CARD_TYPES: Partial<Record<FocusKind, AssistantCardType>> = {
    character: 'character', persona: 'character', world: 'world', item: 'item', adventure: 'adventure_template',
}

const same = (a: FocusRef, b: FocusRef) => a.kind === b.kind && a.id === b.id

const isRef = (value: unknown): value is FocusRef =>
    typeof value === 'object' && value !== null && typeof (value as FocusRef).kind === 'string' && typeof (value as FocusRef).id === 'string'

/** What the picker was opened for: to read along with what is asked next, or to start from it now. */
export type SourcePick = 'read' | 'start'

export interface CopilotSources {
    /** What every request reads, in the order it was chosen. */
    chosen: readonly FocusCandidate[]
    /** The same as a request names them; undefined when there is nothing to read. */
    references: AssistantDocumentReference[] | undefined
    /** What there is to choose from while the picker is open. */
    candidates: readonly FocusCandidate[]
    picking: SourcePick | null
    pick: (what: SourcePick | null) => void
    choose: (refs: readonly FocusRef[]) => void
    remove: (ref: FocusRef) => void
    // — the tab's own copy —
    memory: readonly FocusRef[]
    restore: (kept: unknown) => void
}

export interface CopilotSourcesOptions {
    /** The document the copilot writes in, which it reads anyway. */
    own: string | null
    /** Only what is in the same workspace can be read. */
    workspaceId: string | null | undefined
    isAuthenticated: boolean
}

export function useCopilotSources({ own, workspaceId, isAuthenticated }: CopilotSourcesOptions): CopilotSources {
    const { t } = useTranslation()
    const { characters = [], worlds = [], items = [], templateAdventures = [], lorebooks = [] } = useData()
    const [refs, setRefs] = useState<readonly FocusRef[]>([])
    const [picking, setPicking] = useState<SourcePick | null>(null)

    const here = <T extends { id: string; organization?: { workspace_id: string } }>(records: readonly T[]): T[] =>
        records.filter(({ id, organization }) => id !== own && (!workspaceId || !organization || organization.workspace_id === workspaceId))
    const candidates = isAuthenticated && (picking !== null || refs.length > 0) ? documentCandidates({
        characters: here(characters),
        worlds: here(worlds),
        items: here(items),
        adventures: isAdventuresFeatureEnabled() ? here(templateAdventures) : [],
        lorebooks: isLorebooksFeatureEnabled() ? here(lorebooks) : [],
    }, t) : []
    // A card that left the library is no longer read, and its chip goes with it.
    const chosen = refs.flatMap((ref) => candidates.find((candidate) => same(candidate, ref)) ?? [])

    return {
        chosen,
        references: chosen.length === 0 ? undefined : chosen.flatMap(({ kind, id }): AssistantDocumentReference[] => {
            const cardType = CARD_TYPES[kind]
            return cardType ? [{ kind: 'card', card_type: cardType, card_id: id }] : [{ kind: 'lorebook', lorebook_id: id }]
        }),
        candidates,
        picking,
        pick: setPicking,
        choose: (next) => setRefs(next.map(({ kind, id }) => ({ kind, id }))),
        remove: (ref) => setRefs((prev) => prev.filter((item) => !same(item, ref))),
        memory: refs,
        restore: (kept) => setRefs(Array.isArray(kept) ? kept.filter(isRef) : []),
    }
}
