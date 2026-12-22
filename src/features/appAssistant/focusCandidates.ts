/** The author's cards and lorebooks as a picker lists them: a name, and what tells two of the same name apart. */
import type { TFunction } from 'i18next'
import type { Adventure } from '@/shared'
import { isPersonaCard } from '@/utils/characterRoles'
import type { KnowledgeLibrary } from './appKnowledge'
import type { FocusCandidate } from './components/AssistantFocusPicker'

export type DocumentLibrary = Pick<KnowledgeLibrary, 'characters' | 'worlds' | 'items' | 'adventures' | 'lorebooks'>

export function adventureName(adventure: Adventure): string {
    return adventure.scenario?.split(/[.\n]/)[0] || adventure.world?.name || adventure.id
}

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ')

export function documentCandidates(library: DocumentLibrary, t: TFunction): FocusCandidate[] {
    return [
        ...library.characters.map((card): FocusCandidate => ({
            kind: isPersonaCard(card) ? 'persona' : 'character', id: card.id, name: card.name, detail: joined(card.race, card.class),
        })),
        ...library.worlds.map((world): FocusCandidate => ({ kind: 'world', id: world.id, name: world.name, detail: world.type })),
        ...library.items.map((item): FocusCandidate => ({ kind: 'item', id: item.id, name: item.name, detail: joined(item.type, item.rarity) })),
        ...library.adventures.map((adventure): FocusCandidate => ({
            kind: 'adventure', id: adventure.id, name: adventureName(adventure), detail: adventure.world?.name,
        })),
        ...library.lorebooks.map((lorebook): FocusCandidate => ({
            kind: 'lorebook', id: lorebook.id, name: lorebook.name, detail: t('appAssistant.knowledge.entryCount', { count: lorebook.entries.length }),
        })),
    ]
}
