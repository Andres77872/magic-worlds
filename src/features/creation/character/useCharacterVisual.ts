import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CharacterVisual } from '@/shared'
import type { CharacterCardResponse } from '@/shared/types/aiCard.types'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { readCharacterVisual } from '@/infrastructure/api/characterVisualContract'
import { ApiError } from '@/infrastructure/api'

const EMPTY: CharacterVisual = { revision: 0, primary_asset_id: null }
type Problem = 'loadFailed' | 'saveFailed' | 'createdPending' | 'conflict' | 'unavailable'

type Library = Omit<CharacterVisual, 'revision'>
interface VisualEdit {
    library: Library
    cover?: string | null
}

interface State {
    id: string | null
    workspaceId: string | null
    saved?: CharacterVisual
    staged?: VisualEdit
    back?: VisualEdit
    forward?: VisualEdit
    reconcileCover?: boolean
    saving?: boolean
    problem?: Problem
}

function initial(id: string | null, workspaceId: string | null): State {
    return { id, workspaceId, saved: id ? undefined : EMPTY }
}

/** Private references have their own revision. Never fold them into the narrative draft. */
export function useCharacterVisual(cardId: string | null, workspaceId: string | null, readOnly: boolean,
                                   cover?: { url?: string; set: (url: string | undefined) => void },
                                   onLoaded?: (card: CharacterCardResponse) => void) {
    const api = useScopedApi(workspaceId)
    const [state, set] = useState<State>(() => initial(cardId, workspaceId))
    const request = useRef(0)
    const writeTarget = useRef(cardId)
    const current = state.id === cardId && state.workspaceId === workspaceId ? state : initial(cardId, workspaceId)
    const needsRead = cardId !== null && !!workspaceId && !current.saved && !current.problem
    const staged = current.staged
    const pending = staged?.library.primary_asset_id
    const needsIdentity = !!onLoaded
    const loaded = useEffectEvent((card: CharacterCardResponse) => {
        onLoaded?.(card)
        if (current.reconcileCover && card.image_url !== undefined) cover?.set(card.image_url ?? undefined)
    })
    useEffect(() => {
        if (!api || !cardId || !needsRead) return
        let canceled = false
        void api.getCharacter(cardId).then(async card => {
            const saved = readCharacterVisual(card?.visual)
            if (!saved || card.id !== cardId || card.organization?.workspace_id && card.organization.workspace_id !== workspaceId)
                throw new Error('Invalid visual selection')
            // The general assistant works with the private draft. Cover and
            // visual revision always come from the media owner, never the draft.
            const draft = !canceled && needsIdentity && card.has_draft
                ? await api.getCardDraft('character', cardId) : undefined
            if (draft && (draft.id !== cardId || draft.is_historical ||
                draft.role !== undefined && draft.role !== (card.role ?? 'character'))) throw new Error('Invalid draft')
            if (!canceled) {
                loaded(draft ? { ...card, name: draft.name, description: draft.description, race: draft.race,
                    role: draft.role ?? card.role } : card)
                set({ id: cardId, workspaceId, saved, staged })
            }
        }).catch(() => {
            if (!canceled) set({ id: cardId, workspaceId, staged, problem: 'loadFailed' })
        })
        return () => { canceled = true }
    }, [api, cardId, workspaceId, needsRead, staged, needsIdentity])
    // A connected client may save drafts while this tab is in the background.
    // Only fast-forward a draft-only revision. Never rehydrate the narrative or
    // let a refresh change the base of an edit to the active sheet or cover.
    useEffect(() => {
        const base = current.saved
        if (!api || !cardId || !workspaceId || readOnly || !base || staged || current.saving || current.problem) return
        let canceled = false
        let refreshing = false
        const refresh = async () => {
            if (refreshing || document.visibilityState === 'hidden') return
            refreshing = true
            try {
                const card = await api.getCharacter(cardId)
                if (canceled || card.id !== cardId || card.organization?.workspace_id && card.organization.workspace_id !== workspaceId) return
                const next = readCharacterVisual(card.visual)
                if (!next || next.revision <= base.revision || next.primary_asset_id !== base.primary_asset_id ||
                    (card.image_url ?? undefined) !== cover?.url ||
                    JSON.stringify(next.resources) !== JSON.stringify(base.resources) ||
                    JSON.stringify(next.templates) !== JSON.stringify(base.templates)) return
                set(previous => previous.saved === base && !previous.staged && !previous.saving && !previous.problem
                    ? { ...previous, saved: next } : previous)
            } catch {
                // A background read must not hide the current sheet. Explicit refresh reports errors.
            } finally {
                refreshing = false
            }
        }
        window.addEventListener('focus', refresh)
        return () => {
            canceled = true
            window.removeEventListener('focus', refresh)
        }
    }, [api, cardId, workspaceId, readOnly, current.saved, current.saving, current.problem, staged, cover?.url])
    useEffect(() => () => { request.current++ }, [api, workspaceId])
    useEffect(() => {
        // Creating through the assistant can start the link before the new id
        // reaches the editor. Only that exact transition may finish a write.
        if (cardId !== writeTarget.current) {
            request.current++
            writeTarget.current = cardId
        }
    }, [cardId])

    const active = (!cardId && staged?.library) || current.saved || EMPTY
    const library: Library = { primary_asset_id: active.primary_asset_id, resources: active.resources, templates: active.templates }
    const save = async (id: string | null, edit: VisualEdit, action: 'change' | 'attach' | 'undo' | 'redo' = 'change') => {
        if (readOnly || !workspaceId || !api || !current.saved || current.saving) return false
        const { primary_asset_id, resources, templates } = library
        // Omission preserves a collection on the server. An undo of its first
        // insertion must deliberately send the previously empty list.
        const before: VisualEdit = { library: { primary_asset_id,
            resources: resources ?? (edit.library.resources ? primary_asset_id
                ? [{ asset_id: primary_asset_id, kind: 'portrait', label: '' }] : [] : undefined),
            templates: templates ?? (edit.library.templates ? [] : undefined),
        }, ...(edit.cover !== undefined && { cover: cover?.url ?? null }) }
        const history = action === 'undo' ? { forward: before } : { back: before }
        if (!id) {
            if (edit.cover !== undefined) cover?.set(edit.cover ?? undefined)
            // A later library edit must not lose the draft cover when the card
            // assistant creates the character and supplies its own narrative body.
            const next = edit.cover === undefined && staged?.cover !== undefined ? { ...edit, cover: staged.cover } : edit
            set({ id, workspaceId, saved: EMPTY, staged: next, ...history })
            return true
        }
        writeTarget.current = id
        const token = ++request.current
        const base = current.saved
        set({ id, workspaceId, saved: base, staged: edit, saving: true })
        try {
            const result = await api.setCardMedia('character', id, {
                expected_visual_revision: base.revision,
                visual: edit.library,
                ...(edit.cover !== undefined && { image_url: edit.cover }),
            })
            const saved = readCharacterVisual(result.visual)
            if (result.id !== id || !saved || saved.primary_asset_id !== edit.library.primary_asset_id) {
                throw new Error('Invalid visual write')
            }
            if (token !== request.current) return false
            if (edit.cover !== undefined) cover?.set(edit.cover ?? undefined)
            set({ id, workspaceId, saved, ...(action === 'attach' ? {} : history) })
            return true
        } catch (error) {
            if (token !== request.current) return false
            const code = error instanceof ApiError ? error.code : undefined
            const problem = code === 'VISUAL_REVISION_CONFLICT' ? 'conflict'
                : code === 'VISUAL_ASSET_UNAVAILABLE' ? 'unavailable' : action === 'attach' ? 'createdPending' : 'saveFailed'
            set({ id, workspaceId, saved: base, staged: edit, problem })
            return false
        }
    }

    const choose = (assetId: string | null) => {
        if (cardId && staged && pending === assetId) {
            void save(cardId, staged)
            return
        }
        const { templates, resources } = library
        const add = assetId && resources && !resources.some(r => r.asset_id === assetId)
        const collection = assetId && add ? [...resources!, { asset_id: assetId, kind: 'portrait' as const, label: '' }] : resources
        void save(cardId, { library: { primary_asset_id: assetId,
            ...(collection && { resources: collection }), ...(templates && { templates }) } })
    }

    return {
        api, ...current, pending, library, choose,
        undo: current.back?.library.primary_asset_id,
        dirty: !!staged,
        loading: needsRead,
        write: (library: Library, cover?: string | null) => save(cardId, { library, cover }),
        retry: () => staged ? save(cardId, staged) : Promise.resolve(false),
        undoChange: () => current.back ? save(cardId, current.back, 'undo') : Promise.resolve(false),
        redoChange: () => current.forward ? save(cardId, current.forward, 'redo') : Promise.resolve(false),
        discard: () => {
            set({ id: cardId, workspaceId, saved: current.problem === 'conflict' ? undefined : current.saved })
        },
        reload: () => {
            // A stale whole-library write must never replay over a newer list.
            // Its candidate stays open in the editor. A primary-only retry is
            // safe because it preserves both collections, even on old clients.
            const full = staged?.cover !== undefined || staged?.library.resources || staged?.library.templates || staged?.library.drafts
            set({ id: cardId, workspaceId, staged: full ? undefined : staged, reconcileCover: true })
        },
        attach: (id: string) => staged ? save(id, staged, 'attach') : Promise.resolve(true),
    }
}
