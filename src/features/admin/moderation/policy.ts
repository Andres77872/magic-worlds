import {
    SERVICE_MODALITIES, type ModerationConfig, type ReviewModality, type ReviewOption, type ReviewRow,
    type ReviewSettings, type ReviewThresholds,
} from '@/shared/types/adminModeration.types'

type Fields = Partial<Record<ReviewModality, Record<string, string>>>
export interface Draft extends Omit<ReviewSettings, 'thresholds'> {
    version: string
    catalog: string
    fields: Fields
    original: ReviewRow
}

export function editRow(row: ReviewRow, catalog: string): Draft {
    const fields: Fields = {}
    for (const type of SERVICE_MODALITIES[row.service]) {
        const saved = row.thresholds[type]
        if (saved) fields[type] = Object.fromEntries(Object.entries(saved).map(([id, value]) => [id, String(value)]))
    }
    return { original: row, version: row.row_version, catalog, enabled: row.enabled, engines: row.engines,
        allow_profile_override: row.allow_profile_override, fields }
}

/** Apply only the fields the operator edited, preserving another administrator's other changes. */
export function mergeEdits(row: ReviewRow, config: ModerationConfig, draft: Draft): Draft {
    const saved = editRow(row, config.catalog_revision)
    const before = draft.original
    if (before.enabled && !draft.enabled) return { ...saved, enabled: false }
    const engines = { ...saved.engines }
    const fields = { ...saved.fields }
    for (const type of SERVICE_MODALITIES[row.service]) {
        if (draft.engines[type] !== before.engines[type]) engines[type] = draft.engines[type]
        for (const id of config.threshold_categories) {
            const next = draft.fields[type]?.[id] ?? ''
            const previous = before.thresholds[type]?.[id]
            if (next.trim() ? probability(next) !== previous : previous !== undefined) {
                fields[type] = { ...fields[type], [id]: next }
            }
        }
    }
    return {
        ...saved, engines, fields,
        enabled: before.enabled !== draft.enabled ? draft.enabled : row.enabled,
        allow_profile_override: before.allow_profile_override !== draft.allow_profile_override
            ? draft.allow_profile_override : row.allow_profile_override,
    }
}

export function probability(input?: string) {
    const text = input?.trim().replace(',', '.')
    if (!text || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e-?\d+)?$/i.test(text)) return null
    const value = Number(text)
    return value >= 0 && value <= 1 ? value : null
}

export function reasonFor(option: ReviewOption, type: ReviewModality, draft: Draft, config: ModerationConfig) {
    if (!option.compatible || option.reason === 'credentials_missing') return option.reason
    if (option.engine === 'clef' && !config.threshold_categories.every(key =>
        probability(draft.fields[type]?.[key]) !== null)) return 'thresholds_missing'
    return null
}

export function policyChange(row: ReviewRow, config: ModerationConfig, draft: Draft) {
    const thresholds: ReviewThresholds = {}
    const changedVersion = draft.version !== row.row_version || draft.catalog !== config.catalog_revision
    let invalid = false
    let ready = true
    let dirty = row.enabled !== draft.enabled || row.allow_profile_override !== draft.allow_profile_override
    for (const type of SERVICE_MODALITIES[row.service]) {
        const selected = row.options[type]!.find(item => item.engine === draft.engines[type])!
        if (reasonFor(selected, type, draft, config)) ready = false
        if (draft.engines[type] !== row.engines[type]) dirty = true
        const fields = draft.fields[type]
        if (fields && Object.values(fields).some(value => value.trim())) {
            const parsed: Record<string, number> = {}
            for (const key of config.threshold_categories) {
                const value = probability(fields[key])
                if (value === null) invalid = true
                else parsed[key] = value
                if (value !== row.thresholds[type]?.[key]) dirty = true
            }
            thresholds[type] = parsed
        } else if (row.thresholds[type]) dirty = true
    }
    const settings: ReviewSettings = {
        enabled: draft.enabled, engines: draft.engines, allow_profile_override: draft.allow_profile_override, thresholds,
    }
    return { settings, dirty, ready, changedVersion, invalid, canSave: !invalid && (!draft.enabled || ready) && dirty && !changedVersion }
}
