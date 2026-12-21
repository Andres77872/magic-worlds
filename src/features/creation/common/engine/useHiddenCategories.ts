/**
 * The recommended categories an author hid in a card creator.
 *
 * Hiding is a way of working, not part of a card: it is remembered per account
 * and card type in this browser and nothing about it reaches the server. A read
 * never throws: blocked storage or an unreadable value is "nothing hidden".
 * Without an account the list lasts as long as the form.
 */
import { useState } from 'react'
import { useAuth } from '@/app/hooks'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { accountStorageKey, apiStorageOrigin } from '@/shared/workspaceStorage'

const HIDDEN_CATEGORIES_STORAGE_BASE = 'magic-worlds:creator-hidden-categories:v1'

export type CreatorCardType = 'character' | 'world' | 'item' | 'adventure'

function storageKey(userHash: string, cardType: CreatorCardType): string {
    return `${accountStorageKey(HIDDEN_CATEGORIES_STORAGE_BASE, { apiOrigin: apiStorageOrigin(API_BASE_URL), userHash })}::${cardType}`
}

export function readHiddenCategories(userHash: string | null | undefined, cardType: CreatorCardType): Set<string> {
    if (!userHash) return new Set()
    try {
        const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(storageKey(userHash, cardType)) ?? '[]')
        return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [])
    } catch {
        return new Set()
    }
}

export function saveHiddenCategories(userHash: string | null | undefined, cardType: CreatorCardType, ids: ReadonlySet<string>): void {
    if (!userHash) return
    try {
        const key = storageKey(userHash, cardType)
        if (ids.size > 0) globalThis.localStorage?.setItem(key, JSON.stringify([...ids]))
        else globalThis.localStorage?.removeItem(key)
    } catch {
        // Storage blocked: the list still applies to this form.
    }
}

export interface HiddenCategoriesApi {
    hidden: ReadonlySet<string>
    hide: (id: string) => void
    show: (id: string) => void
}

export function useHiddenCategories(cardType: CreatorCardType): HiddenCategoriesApi {
    const owner = useAuth().userHash ?? null
    const [state, setState] = useState(() => ({ owner, ids: readHiddenCategories(owner, cardType) }))
    // Another account signed in under the open form: its own list replaces the previous one.
    if (state.owner !== owner) setState({ owner, ids: readHiddenCategories(owner, cardType) })

    const change = (id: string, hidden: boolean) => {
        if (state.ids.has(id) === hidden) return
        const ids = new Set(state.ids)
        if (hidden) ids.add(id)
        else ids.delete(id)
        setState({ owner, ids })
        saveHiddenCategories(owner, cardType, ids)
    }

    return { hidden: state.ids, hide: (id) => change(id, true), show: (id) => change(id, false) }
}
