import { vi } from 'vitest'
import type { StoryPlanItem, StoryPlanKind, StoryPlanWriteDataMap, StoryStashData, StoryStashWrite } from '@/shared'
import type { PlanItems } from '@/features/novel/hooks/usePlanItems'
import { stashSourceKey } from '@/infrastructure/api/storyPlanningContract'

let sequence = 0
export function planItem<K extends StoryPlanKind>(kind: K, data: StoryPlanItem<K>['data'], patch: Partial<StoryPlanItem<K>> = {}): StoryPlanItem<K> {
    const initial = { task: 'open', fact: 'proposed', stash: 'kept' }[kind] as StoryPlanItem<K>['state']
    return { id: `${kind}-${++sequence}`, storyId: 'story-1', kind, state: initial, sceneId: null, revision: 1, data,
        createdAt: '2026-10-17T10:00:00Z', updatedAt: '2026-10-17T10:00:00Z', ...patch }
}

/** What the server stores for a write: a suggestion or version gets a copy of its text (fictional here). */
function stored<K extends StoryPlanKind>(kind: K, data: StoryPlanWriteDataMap[K]): StoryPlanItem<K>['data'] {
    if (kind !== 'stash') return data as StoryPlanItem<K>['data']
    const write = data as StoryStashWrite
    if (write.source.type === 'passage') return write as StoryPlanItem<K>['data']
    const source = write.source.type === 'variant' ? { ...write.source, generationId: 'generation-1' } : write.source
    return { kind: write.kind, title: write.title, text: 'The copied text.', source } satisfies StoryStashData as StoryPlanItem<K>['data']
}
const sourceKey = (kind: StoryPlanKind, data: unknown) => kind === 'stash' ? stashSourceKey((data as StoryStashData).source) : null

/** A controllable in-memory list; `rerender` must be called after writes to see them. Saving the same suggestion or
 * version again answers with its one item, as the server does. */
export function planItems<K extends StoryPlanKind>(kind: K, items: StoryPlanItem<K>[] = []): PlanItems<K> & { items: StoryPlanItem<K>[] } {
    const value = {
        items, loading: false, error: false, truncated: false,
        refresh: vi.fn(async () => {}),
        create: vi.fn(async (data: StoryPlanWriteDataMap[K], state?: StoryPlanItem<K>['state']) => {
            const key = sourceKey(kind, data), existing = key ? value.items.find((item) => sourceKey(kind, item.data) === key) : undefined
            if (existing) {
                const kept = existing.state === 'kept' ? existing : { ...existing, state: 'kept' as StoryPlanItem<K>['state'], revision: existing.revision + 1 }
                value.items = [kept, ...value.items.filter((item) => item.id !== existing.id)]
                return kept
            }
            const created = planItem(kind, stored(kind, data), state ? { state } : {})
            value.items = [created, ...value.items]
            return created
        }),
        update: vi.fn(async (item: StoryPlanItem<K>, change: { state?: StoryPlanItem<K>['state']; data?: StoryPlanWriteDataMap[K] }) => {
            const data = change.data === undefined ? item.data : kind === 'stash' && !('text' in change.data) ? { ...item.data, ...change.data, source: (item.data as StoryStashData).source } as StoryPlanItem<K>['data'] : change.data as StoryPlanItem<K>['data']
            const updated = { ...item, ...(change.state ? { state: change.state } : {}), data, revision: item.revision + 1 }
            value.items = value.items.map((row) => row.id === item.id ? updated : row)
            return updated
        }),
    }
    return value
}
