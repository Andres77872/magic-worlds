/**
 * The changes connected apps have waiting on the document an editor has open.
 * The author asks for them in another window, so they are read when the editor
 * opens, on the way back to it and after any decision. A read that fails says
 * nothing: the changes are still in Notifications.
 */
import { useEffect, useState } from 'react'
import { isPageVisible } from '@/app/hooks/usePageFocus'
import { NOTIFICATIONS_CHANGED_EVENT } from '@/infrastructure/api'
import { studioReview } from '@/infrastructure/api/appAssistantToolsContract'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { isAppAssistantFeatureEnabled } from '@/shared/featureFlags'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'

const NONE: McpOperation[] = []

export function useWaitingChanges(id: string | null, workspaceId: string | null | undefined): McpOperation[] {
    const api = useScopedApi(workspaceId)
    const [found, setFound] = useState<{ id: string; api: typeof api; changes: McpOperation[] }>()

    useEffect(() => {
        let last = 0
        const read = () => {
            const ticket = ++last
            if (!api || !id || !isPageVisible() || !isAppAssistantFeatureEnabled()) return
            api.listMcpOperations(undefined, undefined, { targetId: id }).then(({ operations }) => {
                // Chara Studio has a queue of its own for the images of a character.
                if (ticket === last) setFound({ id, api, changes: operations.filter((item) => !studioReview(item)) })
            }, () => { /* nothing to say here */ })
        }
        read()
        window.addEventListener('focus', read)
        document.addEventListener('visibilitychange', read)
        window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, read)
        return () => {
            last++
            window.removeEventListener('focus', read)
            document.removeEventListener('visibilitychange', read)
            window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, read)
        }
    }, [api, id])

    return found && found.id === id && found.api === api ? found.changes : NONE
}
