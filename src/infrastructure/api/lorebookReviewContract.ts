import type { LorebookApplyReceipt, LorebookProposal } from '@/shared/types/lorebook.types'

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const hash = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)
const id = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 64

export function isLorebookReceipt(v: unknown): v is LorebookApplyReceipt {
    return record(v) && id(v.book_id) && hash(v.write_stamp) && hash(v.review_hash)
}

export function isLorebookProposal(v: unknown): v is LorebookProposal {
    if (!record(v) || v.version !== 1 || !id(v.request_id) || !hash(v.review_hash)
        || !(v.draft_version === null || Number.isSafeInteger(v.draft_version) && Number(v.draft_version) >= 0)
        || !(v.book_id === null ? id(v.draft_key) && v.base_stamp === null : id(v.book_id) && v.draft_key === null && hash(v.base_stamp))
        || !(v.receipt === null || isLorebookReceipt(v.receipt) && v.receipt.review_hash === v.review_hash
            && (v.book_id === null || v.receipt.book_id === v.book_id))
        || !Array.isArray(v.changes) || !v.changes.length) return false
    return v.changes.every(c => record(c) && 'before' in c && 'after' in c && (
        c.op === undefined ? typeof c.field === 'string'
        : id(c.id) && typeof c.title === 'string' && (
            c.op === 'add' ? c.before === null && record(c.after)
            : c.op === 'delete' ? record(c.before) && c.after === null
            : c.op === 'update' && typeof c.field === 'string')))
}
