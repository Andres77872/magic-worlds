import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Layers, RefreshCw } from 'lucide-react'
import type { OperatorCatalog, OperatorOffer, PublicationReview } from '@/shared/types/builtinAdmin.types'
import { Badge, Button, Callout, Drawer, Field, Icon, Input, Select } from '@/ui/primitives'
import { Impact, OfferDetails, Operation } from './OfferDetails'
import { settingLabel } from '@/features/imageProfiles/imageProfileModel'
import { hasImpact, ready, useOperatorCatalog, type Inventory, type ReviewState } from './useBuiltinAdmin'

function useRefusalMessage() {
    const { i18n, t } = useTranslation()
    return (code?: string) => {
        if (!code || !/^[A-Z_]+$/.test(code)) return null
        for (const section of ['imageProfiles.errors', 'llmProfiles.errors', 'llmProfiles.recovery']) {
            const key = `${section}.${code}`
            if (i18n.exists(key)) return t(key)
        }
        return null
    }
}

function ReadStatus({ failed, retry, code }: Pick<Inventory, 'failed' | 'retry' | 'code'>) {
    const { t } = useTranslation()
    const refusal = useRefusalMessage()
    return failed ? <div className="grid gap-3">
        <Callout tone="danger" role="alert">{refusal(code) ?? t('builtinAdmin.failed')}</Callout>
        <Button variant="secondary" onClick={retry}>{t('builtinAdmin.retry')}</Button>
    </div> : <p role="status" className="font-ui text-label text-fg-muted">{t('builtinAdmin.loading')}</p>
}

function group(rows: OperatorOffer[], field: 'provider_id' | 'connection' | 'operation') {
    const groups = new Map<string, OperatorOffer[]>()
    for (const row of rows) {
        const list = groups.get(row[field])
        if (list) list.push(row)
        else groups.set(row[field], [row])
    }
    return [...groups]
}

function OperationGroup({ op, models }: { op: string; models: OperatorOffer[] }) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const unsupported = models.every(model => model.status === 'unsupported_use')
    const unavailable = models.filter(row => !ready(row)).length
    const gaps = models.filter(row => row.gaps.length).length
    return <details className="min-w-0" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer rounded-lg border border-line bg-ink-800/60 px-3 py-3 font-ui text-label font-semibold text-fg focus-visible:outline-2 focus-visible:outline-arcane-300">
            <Operation name={op} /> ({models.length}){' '}
            <span className="ms-1 font-mono text-caption font-normal text-fg-muted [overflow-wrap:anywhere]">
                {[...new Set(models.map(model => model.protocol))].join(' · ')}
            </span>
            <span className="mt-1 flex flex-wrap gap-2">
                {unsupported ? <Badge tone="neutral">{t('imageProfiles.routes.unsupported_use')}</Badge>
                    : unavailable > 0 && <Badge tone="warning">{t('builtinAdmin.offline', { count: unavailable })}</Badge>}
                {gaps > 0 && <Badge tone="warning">{t('builtinAdmin.gaps', { count: gaps })}</Badge>}
                {!unavailable && !gaps && <Badge tone="live">{t('builtinAdmin.available')}</Badge>}
            </span>
        </summary>
        {open && <div className="mt-2 grid gap-2">
            {models.map(row => <OfferDetails key={row.model_key} row={row} inventory />)}
        </div>}
    </details>
}

function ProviderGroups({ rows }: { rows: OperatorOffer[] }) {
    const { t } = useTranslation()
    return group(rows, 'provider_id').map(([provider, offers]) => <section key={provider} className="grid min-w-0 gap-4">
        <h3 className="border-b border-line pb-2 font-display text-xl text-fg [overflow-wrap:anywhere]">
            {offers[0].provider_name} <span className="font-mono text-caption text-fg-muted">{provider}</span>
        </h3>
        {group(offers, 'connection').map(([key, connection]) => <section key={key} className="grid min-w-0 gap-3">
            <h4 className="flex flex-wrap items-center justify-between gap-2 font-ui text-label font-semibold text-fg">
                {t(`builtinAdmin.connection.${key}`)}
                <span className="font-mono text-caption font-normal text-fg-muted">{connection[0].executor}</span>
            </h4>
            {group(connection, 'operation').map(([op, models]) => <OperationGroup key={op} op={op} models={models} />)}
        </section>)}
    </section>)
}

function Catalog({ data }: { data: OperatorCatalog }) {
    const { t } = useTranslation()
    const [query, setQuery] = useState('')
    const [filter, setFilter] = useState('all')
    const term = query.trim().toLocaleLowerCase()
    const rows = data.rows.filter(row => {
        if (filter === 'needs' && (ready(row) || row.status === 'unsupported_use') && !row.gaps.length) return false
        if (filter === 'used' && !hasImpact(row.impact)) return false
        return !term || [row.name, row.model_key, row.model_id, row.provider_name, row.provider_id, row.protocol]
            .some(text => text.toLocaleLowerCase().includes(term))
    })
    return <div className="grid min-w-0 gap-6">
        <div className="grid gap-2 font-ui text-label text-fg-muted">
            <p>{t('builtinAdmin.intro')}</p>
            <p>{t('builtinAdmin.profilesHint')}</p>
            <p className="font-mono text-caption">{t('builtinAdmin.version', {
                release: data.deployment.slice(0, 12), policy: data.policy_revision,
            })}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('builtinAdmin.search')}><Input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
            <Field label={t('builtinAdmin.filter')}>
                <Select value={filter} onChange={setFilter} options={['all', 'needs', 'used'].map(value =>
                    ({ value, label: t(`builtinAdmin.${value}`) }))} />
            </Field>
        </div>
        {!rows.length && <p role="status" className="font-ui text-label text-fg-muted">{t('builtinAdmin.empty')}</p>}
        <ProviderGroups rows={rows} />
    </div>
}

export function OperatorCatalogDrawer({ inventory }: { inventory: Inventory }) {
    const { t } = useTranslation()
    return <Drawer open size="2xl" onClose={inventory.cancel} title={t('builtinAdmin.open')}
        icon={<Icon icon={Layers} size={18} />} footer={<>
            <Button variant="secondary" onClick={inventory.retry} disabled={!inventory.result && !inventory.failed}
                iconLeft={<Icon icon={RefreshCw} size={15} />}>{t('builtinAdmin.refresh')}</Button>
            <Button onClick={inventory.cancel}>{t('builtinAdmin.close')}</Button>
        </>}>
        {inventory.result ? <Catalog data={inventory.result} /> : <ReadStatus {...inventory} />}
    </Drawer>
}

export function OperatorCatalogButton() {
    const { t } = useTranslation()
    const { inventory, open } = useOperatorCatalog()
    return <>
        <Button size="sm" variant="secondary" iconLeft={<Icon icon={Layers} size={15} />} onClick={open}>
            {t('builtinAdmin.open')}
        </Button>
        {inventory && <OperatorCatalogDrawer inventory={inventory} />}
    </>
}

function ReviewBody({ data, warning }: { data: PublicationReview; warning?: string }) {
    const { t } = useTranslation()
    const missing = data.issues.includes('CREDIT_TARIFF_UNAVAILABLE')
    const refusal = useRefusalMessage()
    const issue = data.issues.includes('PROFILE_IN_USE') ? t('builtinAdmin.inUse')
        : data.issues.filter(code => code !== 'CREDIT_TARIFF_UNAVAILABLE').map(refusal).find(Boolean) ?? t('builtinAdmin.issue')
    const display = (value: string | number | boolean | null) => typeof value === 'boolean'
        ? t(value ? 'imageProfiles.editor.on' : 'imageProfiles.editor.off') : String(value ?? t('imageProfiles.editor.providerDefault'))
    const archived = data.action === 'archive'
    const starter = data.action === 'starter'
    const retiringImage = data.before.some(row => row.domain === 'image')
    return <div className="grid min-w-0 gap-5 font-ui text-label text-fg">
        <section className="grid gap-2">
            <h3 className="font-semibold">{t('builtinAdmin.summary')}</h3>
            {data.changes.length ? <ul className="flex flex-wrap gap-1.5">
                {data.changes.map(key => <li key={key}><Badge tone="arcane">{t(`builtinAdmin.change.${key}`)}</Badge></li>)}
            </ul> : <p>{t(starter ? 'builtinAdmin.complete' : 'builtinAdmin.nothing')}</p>}
            {data.parameters.length > 0 && <dl className="divide-y divide-line [overflow-wrap:anywhere]">
                {data.parameters.map(({ role, setting, before, after }) => <div key={JSON.stringify([role, setting])}
                    className="flex flex-wrap justify-between gap-x-3 py-1">
                    <dt>{role ? <><Operation name={role} /> · {t(`llmProfiles.settings.${setting}`)}</>
                        : t(`imageProfiles.editor.labels.${setting}`, { defaultValue: settingLabel(setting) })}</dt>
                    <dd className="tabular-nums">
                        <span className="sr-only">{t('builtinAdmin.before')} </span>
                        {display(before)} <span aria-hidden="true">→</span>
                        <span className="sr-only">{t('builtinAdmin.after')} </span> {display(after)}
                    </dd>
                </div>)}
            </dl>}
            {data.initial_default && <p className="[overflow-wrap:anywhere]">{t('builtinAdmin.initial', { model: data.initial_default })}</p>}
            <p className="text-fg-muted">{starter ? t('builtinAdmin.addMissing') : archived
                ? t(retiringImage ? 'builtinAdmin.archiveImage' : 'builtinAdmin.archiveText') : t('builtinAdmin.settingsOnly')}</p>
        </section>
        <section className="grid gap-2">
            <h3 className="font-semibold">{t('builtinAdmin.impact')}</h3>
            <Impact value={data.impact} />
            {data.affected_accounts > 0 && <p>{t('builtinAdmin.accounts', { count: data.affected_accounts })}</p>}
            {data.affected_features.length > 0 && <p className="text-fg-muted">
                <span className="block font-semibold text-fg">{t('builtinAdmin.affected')}</span>
                {data.affected_features.map(key => t(`llmProfiles.features.${key}`, { defaultValue: key })).join(' · ')}
            </p>}
        </section>
        {warning && <Callout tone="warning" role="note">{warning}</Callout>}
        {data.blocked && <Callout tone="danger" role="alert">{issue} {t('builtinAdmin.blocked')}</Callout>}
        {missing && <Callout tone="warning" role="note">{t('builtinAdmin.priceWarning')}</Callout>}
        {data.after.some(row => !ready(row) && row.status !== 'unsupported_use') &&
            <Callout tone="warning" role="note">{t('builtinAdmin.unavailable')}</Callout>}
        {(['before', 'after'] as const).map(side => data[side].length > 0 &&
            <section key={side} className="grid min-w-0 gap-2">
                <h3 className="font-semibold">{t(`builtinAdmin.${side}`)}</h3>
                {data[side].map(row => <OfferDetails key={JSON.stringify([row.provider_id, row.model_key, row.operation])} row={row} />)}
            </section>)}
    </div>
}

export function PublicationDialog({ review }: { review: ReviewState }) {
    const { t } = useTranslation()
    const label = t(`builtinAdmin.${review.action}`)
    return <Drawer open size="2xl" onClose={review.cancel} title={label} eyebrow={t('builtinAdmin.review')}
        icon={<Icon icon={ClipboardList} size={18} />}
        footer={<div className="flex w-full flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={review.cancel}>{t('builtinAdmin.cancel')}</Button>
            {review.result && <Button disabled={review.result.blocked ||
                (review.action === 'starter' && !review.result.after.length && !review.result.initial_default)} onClick={review.approve}
                variant={review.action === 'archive' ? 'danger' : 'primary'}>{label}</Button>}
        </div>}>
        <div className="grid min-w-0 gap-4">
            <p className="font-display text-xl text-fg [overflow-wrap:anywhere]">{review.name}</p>
            {review.result ? <ReviewBody data={review.result} warning={review.warning} /> : <ReadStatus {...review} />}
        </div>
    </Drawer>
}
