/**
 * The copy of a card that is being written and does not exist yet.
 *
 * A new card lives in the form until "Create". This keeps what the author has
 * written in the tab's own storage, so reloading the page brings it back. It is
 * the author's text, so it never leaves the tab (`sessionStorage`, like the
 * lorebook editor's draft), and it is filed per account, workspace and card
 * type. The copy goes away when the card is created, when the author leaves
 * the creator and when they start over.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useAuth } from '@/app/hooks'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { apiStorageOrigin, workspaceStorageKey } from '@/shared/workspaceStorage'
import type { CreatorCardType } from './useHiddenCategories'

const NEW_CARD_JOURNAL_BASE = 'magic-worlds:creator-new-card:v1'

export interface NewCardCopy {
    /** The creator's payload, as "Create" would send it. */
    payload: Record<string, unknown>
    /** What the form needs besides the payload to look as it did (the picked template, …). */
    form: Record<string, unknown>
}

/** Where an account's copies are kept for a workspace; null while either is unknown. */
export function newCardJournalScope(userHash: string | null | undefined, workspaceId: string | null | undefined): string | null {
    return userHash && workspaceId
        ? workspaceStorageKey(NEW_CARD_JOURNAL_BASE, { apiOrigin: apiStorageOrigin(API_BASE_URL), userHash, workspaceId })
        : null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

/** A read never throws: blocked storage or an unreadable value is "nothing kept". */
export function readNewCardCopy(scope: string | null, cardType: CreatorCardType): NewCardCopy | null {
    if (!scope) return null
    try {
        const stored: unknown = JSON.parse(globalThis.sessionStorage?.getItem(`${scope}::${cardType}`) ?? 'null')
        return isRecord(stored) && isRecord(stored.payload) && isRecord(stored.form)
            ? { payload: stored.payload, form: stored.form }
            : null
    } catch {
        return null
    }
}

/**
 * Keeps the copy. `payload` is the creator's payload already serialized, so the
 * form is not serialized twice on every keystroke. False when the browser
 * refused: storage blocked or full.
 */
export function writeNewCardCopy(scope: string | null, cardType: CreatorCardType, payload: string, form: Record<string, unknown>): boolean {
    if (!scope) return false
    try {
        const storage = globalThis.sessionStorage
        if (!storage) return false
        storage.setItem(`${scope}::${cardType}`, `{"payload":${payload},"form":${JSON.stringify(form)}}`)
        return true
    } catch {
        return false
    }
}

export function clearNewCardCopy(scope: string | null, cardType: CreatorCardType): void {
    if (!scope) return
    try {
        globalThis.sessionStorage?.removeItem(`${scope}::${cardType}`)
    } catch {
        // Storage blocked: there was nothing to remove.
    }
}

export interface NewCardJournalOptions {
    cardType: CreatorCardType
    /** The workspace a new card would be saved to; null before it is known. */
    workspaceId: string | null
    /** True while the form holds a card that does not exist yet. */
    active: boolean
    /** Whether the form holds anything the author wrote. */
    dirty: boolean
    /** The creator's payload, serialized. */
    payload: string
    /** What the form needs besides the payload to look as it did. */
    form?: Record<string, unknown>
    /** Puts a kept copy back into the form. Called once, when the creator opens on one. */
    onRestore: (copy: NewCardCopy) => void
    /** The browser refused to keep the copy. Called once per form. */
    onUnavailable?: () => void
}

export interface NewCardJournalApi {
    /** A kept copy was put back into the form and the author has not dismissed the note about it. */
    restored: boolean
    dismissRestored: () => void
    /** Forget the copy: the author starts over. */
    clear: () => void
}

export function useNewCardJournal({ cardType, workspaceId, active, dirty, payload, form, onRestore, onUnavailable }: NewCardJournalOptions): NewCardJournalApi {
    const scope = newCardJournalScope(useAuth().userHash, workspaceId)
    const formState = JSON.stringify(form ?? {})
    const [lookup, setLookup] = useState<{ scope: string; copy: NewCardCopy | null } | null>(null)
    const [dismissed, setDismissed] = useState(false)
    // Looked for once per scope, while rendering. What the author already wrote here stays:
    // a kept copy never replaces it.
    if (active && scope && lookup?.scope !== scope) {
        setLookup({ scope, copy: dirty ? null : readNewCardCopy(scope, cardType) })
    }
    const copy = lookup && lookup.scope === scope ? lookup.copy : null

    /** The scope this form has a copy in, so it is removed from where it was written. */
    const kept = useRef<string | null>(null)
    const applied = useRef<NewCardCopy | null>(null)
    const warned = useRef(false)
    const restore = useEffectEvent(onRestore)
    const warn = useEffectEvent(() => onUnavailable?.())

    // Keeps the copy in step with the form. Declared before the effect that puts a copy back:
    // in the commit where a copy is found the form is still blank, and that must not erase it.
    useEffect(() => {
        if (!scope) return
        if (active && dirty) {
            if (writeNewCardCopy(scope, cardType, payload, JSON.parse(formState) as Record<string, unknown>)) {
                kept.current = scope
            } else if (!warned.current) {
                warned.current = true
                warn()
            }
            return
        }
        // The card exists now, or the form is blank again: nothing is left to keep.
        if (kept.current) clearNewCardCopy(kept.current, cardType)
        kept.current = null
    }, [scope, cardType, active, dirty, payload, formState])

    useEffect(() => {
        if (!copy || applied.current === copy) return
        applied.current = copy
        kept.current = scope
        restore(copy)
    }, [copy, scope])

    // Leaving the creator is the author's decision to drop what they had: a reload never runs this.
    useEffect(() => () => {
        if (kept.current) clearNewCardCopy(kept.current, cardType)
    }, [cardType])

    return {
        restored: copy !== null && !dismissed && active,
        dismissRestored: () => setDismissed(true),
        clear: () => {
            if (kept.current) clearNewCardCopy(kept.current, cardType)
            kept.current = null
            setDismissed(true)
        },
    }
}
