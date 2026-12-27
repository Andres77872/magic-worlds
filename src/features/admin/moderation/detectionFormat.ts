import type { TFunction } from 'i18next'
import type { DetectionFacet, DetectionPeriod, DetectionSearch } from '@/shared/types/adminModeration.types'

export const PERIODS: DetectionPeriod[] = ['1h', '24h', '7d', '30d']

const namespaces: Partial<Record<DetectionFacet, string>> = {
    service: 'services', modality: 'types', engine: 'providers', stage: 'stages', decision_source: 'sources',
    kind: 'kinds', category: 'categories', reason_code: 'why', origin: 'origins', destination: 'destinations',
}

export function displayValue(t: TFunction, facet: DetectionFacet, value: string | null) {
    if (value === null) return t('moderation.unknown')
    const namespace = namespaces[facet]
    return namespace ? t(`moderation.${namespace}.${value}`, { defaultValue: value, nsSeparator: false }) : value
}

export function utc(value: string, locale: string) {
    return new Date(value).toLocaleString(locale, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium' })
}

export function milliseconds(value: number | null) {
    return value === null ? '—' : value + ' ms'
}

export function filterCount(query: DetectionSearch) {
    return Object.entries(query.filters ?? {}).filter(([name, value]) =>
        name !== 'measure' && (Array.isArray(value) ? value.length > 0 : value != null && value !== '')).length
}
