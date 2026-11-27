/**
 * The Keys and usage tab of AI settings: every provider key the caller's own
 * models need, in one list for text and image, and the request usage table.
 *
 * A key belongs to a provider endpoint, so the list is by endpoint and says
 * which models use each. Keys are held in this tab's memory only; nothing here
 * reads or shows one.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'
import { LlmCapacityUsageView } from '@/features/llmProfiles/LlmCapacityUsageView'
import { apiService } from '@/infrastructure/api'
import { imageKeyEndpoint, providerKeyVault, textKeyEndpoint, type KeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import { useImageModels } from '@/shared/ai/imageModels'
import { modelContext, type ModelContextStore } from '@/shared/ai/modelContext'
import { useHeldKeys } from '@/shared/ai/useProviderKey'
import type { LlmCapacityUsage } from '@/shared/types/llmProfile.types'
import { KeyField } from '@/ui/components/ai/KeyField'
import { Badge, Button, Callout, SectionHeader, cx } from '@/ui/primitives'

interface KeyRow { endpoint: KeyEndpoint; usedBy: string[] }

const idOf = (endpoint: KeyEndpoint) => `${endpoint.kind}|${endpoint.provider_target_key}|${endpoint.routing}`

function Row({ row, held }: { row: KeyRow; held: boolean }) {
    const { t } = useTranslation()
    const [entering, setEntering] = useState(false)
    const { endpoint } = row
    const canHold = providerKeyVault.canHold(endpoint)
    return <li className="flex flex-col gap-2 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="break-all font-ui text-body font-semibold text-parchment-50">{endpoint.label}</span>
                    <Badge tone="neutral">{t(`aiSettings.keys.kind.${endpoint.kind}`)}</Badge>
                </span>
                <span className="break-words font-ui text-caption text-parchment-400">
                    {row.usedBy.length ? t('aiSettings.keys.usedBy', { models: row.usedBy.join(', ') }) : t('aiSettings.keys.unused')}</span>
            </div>
            <span className="flex shrink-0 items-center gap-2 font-ui text-label text-parchment-200">
                <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', held ? 'bg-verdant-500' : 'border border-parchment-400')} />
                {t(held ? 'aiSettings.keys.ready' : 'aiSettings.keys.notEntered')}
            </span>
            <span className="flex shrink-0 flex-wrap gap-2">
                {canHold && <Button variant="secondary" size="sm" aria-expanded={entering} onClick={() => setEntering(value => !value)}
                    aria-label={t(held ? 'aiSettings.keys.replaceFor' : 'aiSettings.keys.enterFor', { provider: endpoint.label })}>
                    {t(held ? 'aiSettings.keys.replace' : 'aiSettings.keys.enter')}</Button>}
                {held && <Button variant="ghost" size="sm" onClick={() => providerKeyVault.forget(endpoint)}
                    aria-label={t('aiSettings.keys.forgetFor', { provider: endpoint.label })}>{t('aiSettings.keys.forget')}</Button>}
            </span>
        </div>
        {!canHold && <p className="font-ui text-caption text-amber-500">{t('aiModels.key.noTransport')}</p>}
        {entering && canHold && <KeyField autoFocus label={t('aiModels.key.label', { provider: endpoint.label })}
            onSubmit={key => { providerKeyVault.remember(endpoint, key); setEntering(false) }}
            actions={<Button variant="ghost" size="sm" onClick={() => setEntering(false)}>{t('aiSettings.keys.cancel')}</Button>} />}
    </li>
}

export function KeysTab({ store = modelContext }: { store?: ModelContextStore }) {
    const { t } = useTranslation()
    const context = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot).context
    const images = useImageModels()
    const held = useHeldKeys()
    const [usage, setUsage] = useState<{ value: LlmCapacityUsage | null; error: string } | null>(null)
    // The table is read when the tab is shown, not with the page.
    useEffect(() => {
        let live = true
        apiService.getLlmCapacityUsage().then(value => { if (live) setUsage({ value, error: '' }) },
            () => { if (live) setUsage({ value: null, error: t('llmProfiles.usage.unavailable') }) })
        return () => { live = false }
    }, [t])

    const rows = useMemo(() => {
        const byId = new Map<string, KeyRow>()
        const add = (endpoint: KeyEndpoint, model?: string) => {
            const row = byId.get(idOf(endpoint)) ?? { endpoint, usedBy: [] }
            if (model) row.usedBy.push(model)
            byId.set(idOf(endpoint), row)
        }
        for (const model of context?.models ?? []) if (model.scope === 'user' && model.key_endpoint) add(textKeyEndpoint(model.key_endpoint), model.name)
        for (const profile of images.list?.items ?? []) {
            if (profile.scope === 'user' && profile.status === 'active' && profile.key_endpoint) add(imageKeyEndpoint(profile.provider, profile.key_endpoint.label), profile.name)
        }
        // A key still held for an endpoint no model uses any more can only be seen, and forgotten, here.
        for (const endpoint of held) add(endpoint)
        return [...byId.values()]
    }, [context, images.list, held])
    const heldIds = new Set(held.map(idOf))

    return <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={KeyRound} tone="ember" title={t('aiSettings.keys.title')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.keys.hint')}</p>
            </div>
            {rows.length === 0 ? <Callout tone="info" role="note">{t('aiSettings.keys.none')}</Callout>
                : <ul aria-label={t('aiSettings.keys.title')} className="flex flex-col divide-y divide-line-faint border-y border-line-faint">
                    {rows.map(row => <Row key={idOf(row.endpoint)} row={row} held={heldIds.has(idOf(row.endpoint))} />)}
                </ul>}
            <div className="flex justify-end">
                <Button variant="danger-ghost" size="sm" disabled={held.length === 0} onClick={() => providerKeyVault.clear()}>{t('aiSettings.keys.forgetAll')}</Button>
            </div>
        </section>
        <LlmCapacityUsageView usage={usage?.value ?? null} loading={usage === null} error={usage?.error ?? ''} />
    </div>
}
