import { useEffect, useState } from 'react'
import { useWorkspace } from '@/app/hooks'
import type { WorkspaceCardType } from '@/shared/types/workspace.types'

const NONE: ReadonlyMap<string, string> = new Map()

/**
 * The name a saved draft gives each card of the open workspace, by card id,
 * where it differs from the card's saved name. The card lists carry the saved
 * name only, while the editor, the assistant and a connected app show the
 * draft's. Empty until the read answers and when it fails: the saved names
 * still find every card.
 */
export function useCardDraftNames(cardType: WorkspaceCardType): ReadonlyMap<string, string> {
    const { api, selectedWorkspaceId, workspaceEpoch } = useWorkspace()
    const scope = `${selectedWorkspaceId}:${workspaceEpoch}:${cardType}`
    const [loaded, setLoaded] = useState<{ scope: string; names: ReadonlyMap<string, string> } | null>(null)
    useEffect(() => {
        if (!api || !selectedWorkspaceId) return
        const controller = new AbortController()
        api.listCardDraftNames(selectedWorkspaceId, cardType, { signal: controller.signal })
            .then((items) => {
                if (!controller.signal.aborted) setLoaded({ scope, names: new Map(items.map((item) => [item.card_id, item.name])) })
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) console.warn('[CharaStudio] Draft names are unavailable; searching saved names only.', error)
            })
        return () => controller.abort()
    }, [api, selectedWorkspaceId, cardType, scope])
    return loaded?.scope === scope ? loaded.names : NONE
}
