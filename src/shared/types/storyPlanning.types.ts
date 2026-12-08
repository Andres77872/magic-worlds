/** Planning items: passage-linked revision tasks, time-scoped story facts and the novel's one cut/take stash. */

export type StoryPlanKind = 'task' | 'fact' | 'stash'
export type StoryTaskState = 'open' | 'done' | 'dismissed' | 'trashed'
export type StoryFactState = 'proposed' | 'approved' | 'rejected' | 'trashed'
export type StoryStashState = 'kept' | 'trashed'
export type StoryFactKind = 'knowledge' | 'relationship' | 'possession' | 'location' | 'state' | 'trait' | 'event'

export interface StoryTaskData {
    title: string
    body?: string
    sceneId?: string
    quote?: string
    sourceRevision?: number
    resolution?: string
    origin: 'author' | 'continuity' | 'critique' | 'plan'
    originRef?: string
}
export interface StoryFactData {
    subject: string
    subjectCardId?: string
    kind: StoryFactKind
    statement: string
    object?: string
    /** Holds from this scene (reading order); absent means from the beginning. */
    fromSceneId?: string
    /** Stops holding at this scene; absent means until the end. */
    untilSceneId?: string
    sourceSceneId?: string
    quote?: string
    sourceRevision?: number
    origin: 'author' | 'assistant'
    originRef?: string
    /** The novel Codex entry the author applied this fact to, and the context revision that write produced. */
    codexRefId?: string
    codexRevision?: number
    /** The entry's details the author changed, for an existing entry. */
    codexFields?: StoryFactCodexField[]
    /** What the reviewed write created: a novel-only reference, a private library card, or a library lorebook entry. */
    codexCreated?: StoryFactCodexCreation
}
export type StoryFactCodexField = 'name' | 'alias' | 'race' | 'type' | 'description'
export type StoryFactCodexCreation = 'reference' | 'character' | 'world' | 'item' | 'lorebook_entry'
/** Where kept text came from: a passage the author selected, an assistant suggestion or an author version. */
export type StoryStashSource =
    | { type: 'passage' }
    | { type: 'generation'; generationId: string }
    /** A saved version also names its parent suggestion. */
    | { type: 'variant'; variantId: string; variantHash: string; generationId: string }
/** The source a write names. A suggestion or version is named only by its identity; the server copies its text. */
export type StoryStashSourceRef =
    | { type: 'passage' }
    | { type: 'generation'; generationId: string }
    | { type: 'variant'; variantId: string; variantHash: string }
export interface StoryStashData {
    kind: 'cut' | 'take'
    title: string
    text: string
    sceneId?: string
    sourceRevision?: number
    source: StoryStashSource
}
/** A stash write: a passage carries its text; a suggestion or version only its label and identity. */
export type StoryStashWrite =
    | { kind: 'cut' | 'take'; title: string; text: string; sceneId?: string; sourceRevision?: number; source: { type: 'passage' } }
    | { kind: 'take'; title: string; source: Exclude<StoryStashSourceRef, { type: 'passage' }> }
export interface StoryPlanDataMap { task: StoryTaskData; fact: StoryFactData; stash: StoryStashData }
export interface StoryPlanWriteDataMap { task: StoryTaskData; fact: StoryFactData; stash: StoryStashWrite }
export interface StoryPlanStateMap { task: StoryTaskState; fact: StoryFactState; stash: StoryStashState }

export interface StoryPlanItem<K extends StoryPlanKind = StoryPlanKind> {
    id: string
    storyId: string
    kind: K
    state: StoryPlanStateMap[K]
    sceneId: string | null
    revision: number
    data: StoryPlanDataMap[K]
    createdAt: string
    updatedAt: string
}
export interface StoryPlanPage<K extends StoryPlanKind = StoryPlanKind> {
    storyId: string
    kind: K
    items: StoryPlanItem<K>[]
    truncated: boolean
}
export interface StoryPlanQuery {
    state?: string
    sceneId?: string
    q?: string
    includeTrashed?: boolean
}
export type StoryPlanOperation<K extends StoryPlanKind = StoryPlanKind> =
    | { op: 'create'; id: string; kind: K; state?: StoryPlanStateMap[K]; data: StoryPlanWriteDataMap[K] }
    | { op: 'update'; id: string; kind: K; expectedRevision: number; state?: StoryPlanStateMap[K]; data?: StoryPlanWriteDataMap[K] }
export interface StoryPlanWrite<K extends StoryPlanKind = StoryPlanKind> {
    requestId: string
    operation: StoryPlanOperation<K>
}
export interface StoryPlanAcknowledgement<K extends StoryPlanKind = StoryPlanKind> {
    kind: 'plan_item'
    storyId: string
    requestId: string
    item: StoryPlanItem<K>
}
