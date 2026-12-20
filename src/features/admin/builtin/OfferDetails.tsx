import { useTranslation } from 'react-i18next'
import { Badge, Callout } from '@/ui/primitives'
import { impactFields, type BuiltinImpact, type OperatorOffer } from '@/shared/types/builtinAdmin.types'
import { builtinAdminEn } from '@/app/i18n/locales/builtinAdmin'
import { hasImpact, ready } from './useBuiltinAdmin'

export function Operation({ name }: { name: string }) {
    const { t } = useTranslation()
    if (['primary', 'metadata', 'preflight'].includes(name)) return t(`llmProfiles.roles.${name}`)
    if (Object.prototype.hasOwnProperty.call(builtinAdminEn.operation, name)) return t(`builtinAdmin.operation.${name}`)
    return t(`imageProfiles.routes.${name}`, { defaultValue: name })
}

export function Impact({ value }: { value: BuiltinImpact }) {
    const { t } = useTranslation()
    return hasImpact(value) ? <dl className="flex flex-wrap gap-x-5 gap-y-2 font-ui text-label">
        {impactFields.filter(k => value[k] > 0).map(k => <div key={k} className="flex flex-wrap items-baseline gap-1.5">
            <dt className="text-fg-muted">{t(`builtinAdmin.count.${k}`)}</dt>
            <dd className="font-semibold text-fg tabular-nums">{value[k]}</dd>
        </div>)}
    </dl> : <p className="font-ui text-label text-fg-muted">{t('builtinAdmin.none')}</p>
}

function Metadata({ item }: { item: string }) {
    const { t } = useTranslation()
    const split = item.indexOf('=')
    const key = split === -1 ? item : item.slice(0, split)
    const value = item.slice(split + 1)
    if (key === 'feature' || item === 'call' || item === 'narration') {
        return key === 'feature' ? t(`llmProfiles.features.${value}`, { defaultValue: value }) : <Operation name={item} />
    }
    return Object.prototype.hasOwnProperty.call(builtinAdminEn.cap, key) ? t(`builtinAdmin.cap.${key}`, { value }) : item
}

function Terms({ row }: { row: OperatorOffer }) {
    const { t } = useTranslation()
    return <div className="grid min-w-0 gap-3 font-ui text-label text-fg-muted">
        <p className="font-mono text-caption">{row.protocol} · {t('builtinAdmin.route', { id: row.route_revision.slice(0, 12) })}</p>
        {row.capabilities.length > 0 && <ul className="flex flex-wrap gap-1.5">
            {row.capabilities.map(item => <li key={item} className="max-w-full rounded-md bg-ink-700 px-2 py-1 text-caption text-parchment-200">
                <Metadata item={item} />
            </li>)}
        </ul>}
        {row.rates.length > 0 && <dl aria-label={t('builtinAdmin.prices')} className="divide-y divide-line">
            {row.rates.map(rate => {
                const value = rate.amounts.join(' · ')
                const single = rate.unit === 'credits' && rate.amounts.length === 1
                return <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-1.5" key={rate.variant}>
                    <dt>{row.domain === 'text' ? t(`llmProfiles.features.${rate.variant}`, { defaultValue: rate.variant })
                        : <Metadata item={rate.variant} />}</dt>
                    <dd className="max-w-full font-semibold text-fg tabular-nums">
                        {single && value === '0' ? t('builtinAdmin.included') : single && value === '1' ? t('builtinAdmin.unit.credit')
                            : t(`builtinAdmin.unit.${rate.unit}`, { value })}</dd>
                </div>
            })}
        </dl>}
        {row.rates.some(rate => rate.amounts.length > 1) && <p>{t('builtinAdmin.referenceScale')}</p>}
        {row.gaps.length > 0 && <Callout tone="warning" role="note">{t('builtinAdmin.missing', {
            variants: row.gaps.map(key => {
                if (row.domain === 'text') return t(`llmProfiles.features.${key}`, { defaultValue: key })
                if (key.startsWith('reference=')) return t('builtinAdmin.cap.reference', { value: key.slice(10) })
                if (key.startsWith('duration=')) return t('builtinAdmin.cap.duration', { value: key.slice(9) })
                return key
            }).join(', '),
        })}</Callout>}
        {['metadata', 'preflight'].includes(row.operation) && <p>{t('builtinAdmin.helper')}</p>}
    </div>
}

export function OfferDetails({ row, inventory = false }: { row: OperatorOffer; inventory?: boolean }) {
    const { t } = useTranslation()
    const amounts = row.rates.filter(rate => rate.unit === 'credits').flatMap(rate => rate.amounts)
    const low = Math.min(...amounts), high = Math.max(...amounts)
    const cost = !amounts.length || row.operation === 'preview' ? null : !high ? t('builtinAdmin.included')
        : low === 1 && high === 1 ? t('builtinAdmin.unit.credit')
        : t('builtinAdmin.unit.credits', { value: low === high ? low : `${low}–${high}` })
    const status = Object.prototype.hasOwnProperty.call(builtinAdminEn.status, row.status)
        ? t(`builtinAdmin.status.${row.status}`) : t(`imageProfiles.routes.${row.status}`)
    return <div className="grid min-w-0 gap-2 rounded-xl border border-line bg-ink-800/60 p-4 font-ui text-label [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="grid min-w-0 gap-1">
                {!inventory && <span className="text-caption font-semibold text-arcane-300">
                    <Operation name={row.operation} /> · {row.provider_name}
                </span>}
                <strong className="text-fg">{row.name}</strong>
            </div>
            <div className="flex flex-wrap gap-1.5">
                <Badge tone={ready(row) ? 'live' : ['snapshot', 'not_checked', 'unsupported_use'].includes(row.status) ? 'neutral' : 'warning'}
                    className="max-w-full whitespace-normal">{status}</Badge>
                {row.coverage !== 'not_applicable' && <Badge tone={row.gaps.length ? 'warning' : 'neutral'}>
                    {row.coverage === 'covered' && cost ? cost : t(`builtinAdmin.coverage.${row.coverage}`)}</Badge>}
            </div>
        </div>
        {(row.name !== row.model_id || row.model_key !== row.model_id) && <p className="font-mono text-caption text-fg-muted">
            {[row.model_id, ...(row.model_key !== row.model_id ? [row.model_key] : [])].filter(value => value !== row.name).join(' · ')}
        </p>}
        {inventory && hasImpact(row.impact) && <Impact value={row.impact} />}
        <details>
            <summary className="cursor-pointer rounded-md py-1 font-semibold text-arcane-300 focus-visible:outline-2 focus-visible:outline-arcane-300">
                {t('builtinAdmin.details')}
            </summary>
            <div className="pt-2"><Terms row={row} /></div>
        </details>
        {inventory && <details>
            <summary className="cursor-pointer rounded-md py-1 font-semibold text-fg-muted focus-visible:outline-2 focus-visible:outline-arcane-300">
                {t('builtinAdmin.retire')}
            </summary>
            <div className="grid gap-2 pt-2">
                <p className="text-fg-muted">{t('builtinAdmin.retireHint')}</p>
                <Impact value={row.impact} />
            </div>
        </details>}
    </div>
}
