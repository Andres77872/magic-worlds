import type { LoreActivationResult } from '@/shared/types/lorebook.types'

export type LoreFamily = 'character-chats' | 'adventure-sessions'
export type SimulationTarget = 'isolated' | 'character_chat' | 'adventure_session'
export interface LoreDecision {
    policyVersion?: 2
    sources?: { lorebookId: string; name: string; revision: string; budget: number; attachments: string[] }[]
    results: (LoreActivationResult & { reasonCode?: string; entryType?: string; source?: 'direct' | 'recursive' | 'history'
        pass?: number; parents?: string[]; remaining?: number; position?: number })[]
    tokenBudget: number
    totalEstimatedTokens: number
    promptPreview?: string
    factIds?: string[]
    sessionRevision?: number
}
export interface Simulation {
    version: 2
    before: LoreDecision
    after: LoreDecision
    frozen: boolean
    hypothetical: boolean
    budget: 'books_only'
}
export interface LoreReport {
    state: 'legacy' | 'recorded' | 'absent'
    decision: LoreDecision | null
    total: number
}
export interface LorePolicy {
    version: 1 | 2
    history: 'current' | 'user' | 'both'
    includePersona: boolean
}
export interface LocalFact {
    subject: string
    property: string
    value: string
    audience: 'fact' | 'claim' | 'private'
    once?: boolean
    overrides?: { lorebookId: string; entryId: string }
    requires?: string | null
    sourceMessageId?: number | null
}
export interface Continuity {
    revision: number
    policy: LorePolicy
    facts: (LocalFact & { id: string; revision: number; previousId?: string; status: 'active' | 'consumed' | 'locked' | 'review' | 'superseded' })[]
    muted: string[]
}
export type LoreChange = ({ op: 'fact' } & LocalFact) | { op: 'policy'; policy: LorePolicy }
    | { op: 'mute'; target: string; muted: boolean } | { op: 'undo'; target: string }
export type Destination = { id: string; label: string }

function object(x: unknown): x is Record<string, unknown> {
    return !!x && typeof x === 'object' && !Array.isArray(x)
}
const strings = (x: unknown) => Array.isArray(x) && x.every(v => typeof v === 'string')
const count = (x: unknown) => Number.isSafeInteger(x) && Number(x) >= 0
function decision(x: unknown, v2: boolean) {
    return object(x) && count(x.tokenBudget) && count(x.totalEstimatedTokens)
        && (!v2 || x.policyVersion === 2 && Array.isArray(x.sources) && x.sources.every(s => object(s)
            && typeof s.name === 'string' && typeof s.lorebookId === 'string' && typeof s.revision === 'string'
            && count(s.budget) && strings(s.attachments)) && strings(x.factIds) && count(x.sessionRevision))
        && Array.isArray(x.results) && x.results.every(r => object(r) && typeof r.entryId === 'string'
            && typeof r.lorebookId === 'string' && typeof r.title === 'string' && strings(r.matchedKeys)
            && count(r.estimatedTokens) && (r.status === 'activated' || r.status === 'skipped')
            && (r.reason == null || typeof r.reason === 'string')
            && (!v2 || count(r.pass) && strings(r.parents) && ['direct','recursive','history'].includes(String(r.source))
                && (r.reasonCode == null || typeof r.reasonCode === 'string') && (r.position == null || count(r.position))))
}
export const validSimulation = (x: unknown): x is Simulation => object(x) && x.version === 2
    && decision(x.before, true) && decision(x.after, true)
    && typeof (x.before as LoreDecision).promptPreview === 'string' && typeof (x.after as LoreDecision).promptPreview === 'string'
    && x.budget === 'books_only' && typeof x.frozen === 'boolean' && typeof x.hypothetical === 'boolean'
export const validReport = (x: unknown): x is LoreReport => object(x) && count(x.total)
    && (x.state === 'absent' ? x.decision === null : (x.state === 'legacy' || x.state === 'recorded')
        && decision(x.decision, x.state === 'recorded'))
export const validContinuity = (x: unknown): x is Continuity => object(x) && count(x.revision)
    && object(x.policy) && (x.policy.version === 1 || x.policy.version === 2) && typeof x.policy.includePersona === 'boolean'
    && ['user', 'both', 'current'].includes(String(x.policy.history))
    && strings(x.muted) && Array.isArray(x.facts) && x.facts.every(f => object(f)
        && ['id','subject','property','value'].every(k => typeof f[k] === 'string')
        && (f.overrides == null || object(f.overrides) && typeof f.overrides.lorebookId === 'string' && typeof f.overrides.entryId === 'string')
        && (f.once == null || typeof f.once === 'boolean') && (f.previousId == null || typeof f.previousId === 'string')
        && (f.requires == null || typeof f.requires === 'string') && (f.sourceMessageId == null || count(f.sourceMessageId))
        && ['active', 'review', 'superseded', 'locked', 'consumed'].includes(String(f.status))
        && ['fact', 'claim', 'private'].includes(String(f.audience)))
export const validDestinations = (x: unknown): x is Destination[] => Array.isArray(x)
    && x.every(d => object(d) && typeof d.id === 'string' && typeof d.label === 'string')
