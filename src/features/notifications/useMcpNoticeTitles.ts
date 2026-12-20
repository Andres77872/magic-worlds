import { useEffect, useMemo, useState } from 'react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { scopedApi } from '@/shared/hooks/useScopedApi'
import { isMcpReviewNotice } from '@/infrastructure/api/appAssistantToolsContract'
import type { UserNotification } from '@/shared'
import { canReviewMcpNotice } from './notificationAvailability'

type Names = Record<string, string | undefined>
const empty: Names = {}

/** Keep names only for the current list and grants. A refresh rechecks them.
 * A missing name never prevents reviewing the exact proposal independently. */
export function useMcpNoticeTitles(items: UserNotification[], firstPage: number, pageSize: number) {
    const { activeWorkspaces, status } = useWorkspace()
    const { generation } = useFeatureFlags()
    const scope = useMemo(() => ({ firstPage, activeWorkspaces, status, generation }),
        [firstPage, activeWorkspaces, status, generation])
    const [resolved, setResolved] = useState<{ scope: typeof scope; names: Names }>()
    const names = resolved?.scope === scope ? resolved.names : empty
    useEffect(() => {
        if (scope.status !== 'ready') return
        const requests = new Map<string, Set<string>>()
        for (const { type, metadata } of items) {
            if (type !== 'mcp.review_requested' || !isMcpReviewNotice(metadata) || !canReviewMcpNotice(metadata)
                || !scope.activeWorkspaces.some(w => w.id === metadata.workspace_id)
                || metadata.preparation_id in names) continue
            const ids = requests.get(metadata.workspace_id) ?? new Set<string>()
            ids.add(metadata.preparation_id)
            requests.set(metadata.workspace_id, ids)
        }
        if (!requests.size) return
        const controller = new AbortController()
        const batches: Promise<Names>[] = []
        for (const [workspace, ids] of requests) {
            const api = scopedApi(workspace)
            if (!api) continue
            const pending = [...ids]
            // Page through all names if multiple pages arrived during workspace bootstrap.
            for (let start = 0; start < pending.length; start += pageSize) {
                const batch = pending.slice(start, start + pageSize)
                batches.push(api.getMcpReviewTitles(batch, controller.signal)
                    .catch(() => ({} as Names))
                    .then(titles => Object.fromEntries(batch.map(id => [id, titles[id]]))))
            }
        }
        void Promise.all(batches).then(results => {
            if (!controller.signal.aborted) setResolved({ scope, names: Object.assign({}, names, ...results) })
        })
        return () => controller.abort()
    }, [items, scope, names, pageSize])
    return names
}
