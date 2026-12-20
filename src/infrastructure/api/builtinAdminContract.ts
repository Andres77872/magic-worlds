/** Strict projections for the operator. Never accept arbitrary settings, credentials or actor fields. */
import {
    adminStatuses, impactFields, reviewChanges,
    type OperatorCatalog, type OperatorOffer, type PublicationReview, type ReviewRequest,
} from '@/shared/types/builtinAdmin.types'
import { digest, fields, prose, record } from './builtinSelectionContract'

const integer = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(prose)
const oneOf = (v: unknown, values: readonly string[]) => typeof v === 'string' && values.includes(v)
const impact = (v: unknown) => record(v) && fields(v, [...impactFields]) && impactFields.every(k => integer(v[k]))

function rate(v: unknown) {
    return record(v) && fields(v, ['variant', 'unit', 'amounts']) && prose(v.variant)
        && oneOf(v.unit, ['credits', 'micros_character', 'micros_byte', 'ms_per_credit'])
        && Array.isArray(v.amounts) && v.amounts.length > 0 && v.amounts.every(integer)
}

const names = ['operation', 'provider_id', 'provider_name', 'protocol', 'model_key', 'model_id', 'name']
function offer(v: unknown): v is OperatorOffer {
    if (!record(v) || !fields(v, [...names, 'domain', 'connection', 'executor', 'route_revision', 'status',
        'contract_revision', 'capabilities', 'coverage', 'rates', 'gaps', 'impact'])
        || !names.every(k => prose(v[k])) || !oneOf(v.domain, ['text', 'image', 'music', 'voice'])
        || !digest(v.route_revision) || !digest(v.contract_revision) || !oneOf(v.status, adminStatuses)
        || !strings(v.capabilities) || !strings(v.gaps) || !impact(v.impact)
        || !Array.isArray(v.rates) || !v.rates.every(rate)) return false
    const coverage = v.gaps.length ? (v.rates.length ? 'partial' : 'missing') : (v.rates.length ? 'covered' : 'not_applicable')
    return v.coverage === coverage && v.connection === (v.domain === 'text' ? 'delegated' : v.domain === 'voice' ? 'speech' : 'media')
        && v.executor === (v.domain === 'text' ? 'api.magic_llm' : 'magic-worlds-api')
}

export function verifyOperatorCatalog(v: unknown): v is OperatorCatalog {
    return record(v) && fields(v, ['revision', 'deployment', 'policy_revision', 'rows'])
        && digest(v.revision) && digest(v.deployment) && prose(v.policy_revision)
        && Array.isArray(v.rows) && v.rows.every(offer)
        && new Set(v.rows.map(row => JSON.stringify([row.provider_id, row.domain, row.operation, row.model_key]))).size === v.rows.length
}

export function verifyPublicationReview(v: unknown, request: ReviewRequest): v is PublicationReview {
    const image = request.domain === 'image' && 'profile' in request.payload ? request.payload.profile : null
    const scalar = (value: unknown) => value === null || typeof value === 'boolean' || Number.isFinite(value) || prose(value)
    const parameter = (item: unknown) => record(item) && fields(item, ['role', 'setting', 'before', 'after'])
        && (request.domain === 'text' ? oneOf(item.role, ['primary', 'preflight', 'metadata']) : item.role === null)
        && prose(item.setting) && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(item.setting) && scalar(item.before) && scalar(item.after)
    const rows = (items: unknown): items is OperatorOffer[] => Array.isArray(items)
        && items.every(row => offer(row) && row.domain === request.domain)
        && new Set(items.map(row => request.payload.action === 'starter'
            ? JSON.stringify([row.provider_id, row.model_key, row.operation]) : row.operation)).size === items.length
    return record(v) && fields(v, ['review_id', 'row_version', 'action', 'initial_default', 'before', 'after', 'changes',
        'impact', 'parameters', 'issues', 'affected_features', 'affected_accounts', 'blocked'])
        && digest(v.review_id) && v.action === request.payload.action && request.version === v.row_version
        && typeof v.blocked === 'boolean' && impact(v.impact) && integer(v.affected_accounts) && strings(v.issues) && strings(v.affected_features)
        && Array.isArray(v.parameters) && v.parameters.every(parameter)
        && strings(v.changes) && v.changes.every(change => oneOf(change, reviewChanges))
        && rows(v.before) && rows(v.after)
        && (v.action === 'archive' ? v.after.length === 0 : v.action === 'starter' || v.after.length > 0)
        && (v.initial_default === null || (v.action === 'starter' && prose(v.initial_default)))
        && (!image || v.after.every(row => row.model_id === image.model_id && row.provider_id === image.provider))
}
