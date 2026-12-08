/**
 * One model of the catalog, chosen from a list the server searches. The same
 * trigger and panel as every model picker.
 *
 * A pure view: the editor owns the search and hands the rows in.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Bot } from 'lucide-react'
import type { LlmCatalogModel } from '@/shared/types/llmProfile.types'
import { PickerView } from '@/ui/components/ai/PickerView'
import type { ComboboxGroup, ComboboxOption } from '@/ui/primitives'
import type { CatalogSearch } from './catalogSearch'
import { capabilityLabel, formatTokens } from './llmProfileModel'

/** The value of the row that clears the choice. A catalog key is never empty. */
const NONE = ''

interface CatalogModelFieldProps {
    /** What is chosen here ("Main model"). */
    label: string
    search: CatalogSearch
    /** Only models of this routing revision (helper models share the main model's). */
    routingRevision?: string
    selectedKey: string | undefined
    /** What to call the selected model when it is not among the rows. */
    selectedName?: string | null
    /** A first row that clears the choice ("Same as the main model"). */
    none?: string
    disabled?: boolean
    /** `null`: the choice was cleared. */
    onChange: (model: LlmCatalogModel | null) => void
    className?: string
}

export function CatalogModelField({ label, search, routingRevision, selectedKey, selectedName, none, disabled = false, onChange, className }: CatalogModelFieldProps) {
    const { t, i18n } = useTranslation()
    const locale = i18n.resolvedLanguage
    const rows = useMemo(() => routingRevision ? search.items.filter(model => model.routing_revision === routingRevision) : search.items,
        [search.items, routingRevision])
    const groups = useMemo((): ComboboxGroup[] => {
        const options: ComboboxOption[] = rows.map(model => ({
            value: model.catalog_model_key, label: model.display_name,
            keywords: [model.provider_model_id, model.vendor_name ?? ''],
            description: [model.vendor_name ?? model.provider_target_key,
                t('llmProfiles.editor.context', { value: formatTokens(model.context_window, locale) }),
                model.capabilities.filter(capability => capability !== 'chat').map(capability => capabilityLabel(capability, t)).join(', ')]
                .filter(Boolean).join(' · '),
            disabled: model.status === 'retired' || model.status === 'blocked',
        }))
        return [...(none ? [{ id: 'none', options: [{ value: NONE, label: none }] }] : []), { id: 'models', options }]
    }, [rows, none, t, locale])
    const selected = rows.find(model => model.catalog_model_key === selectedKey)
    const name = selected?.display_name ?? (selectedKey ? selectedName || selectedKey : none ?? t('llmProfiles.editor.modelNone'))
    // Never a silent cut: when more models match than are listed, the panel says so and how to reach them.
    const more = search.total > search.items.length
        ? <p className="px-3 pb-3 pt-1 font-ui text-caption text-fg-subtle">{t('llmProfiles.editor.modelMore', { shown: search.items.length, total: search.total })}</p>
        : undefined
    return <PickerView variant="field" label={label} icon={Bot} className={className} disabled={disabled}
        status={search.status === 'failed' ? 'failed' : search.status === 'ready' || search.items.length > 0 ? 'ready' : 'loading'}
        groups={groups} value={selectedKey ?? (none ? NONE : null)} shown={{ name, tone: selectedKey || none ? 'model' : 'muted' }}
        detail={more} onSearch={search.search} onRetry={search.reload}
        onChange={key => onChange(key === NONE ? null : rows.find(model => model.catalog_model_key === key) ?? null)}
        loadingLabel={t('llmProfiles.editor.modelLoading')} failedText={t('llmProfiles.editor.modelFailed')} emptyText={t('llmProfiles.editor.modelNoMatch')} />
}
