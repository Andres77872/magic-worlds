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
import { CatalogPicker } from '@/ui/components/ai/CatalogPicker'
import type { CatalogSearch } from './catalogSearch'
import { capabilityLabel, formatTokens } from './llmProfileModel'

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
    const options = rows.map(model => ({
        item: model, key: model.catalog_model_key, name: model.display_name, model: model.provider_model_id,
        source: [...new Set([model.vendor_name, model.provider_target_key].filter(Boolean))].join(' · '),
        detail: [t('llmProfiles.editor.context', { value: formatTokens(model.context_window, locale) }),
            model.capabilities.filter(capability => capability !== 'chat').map(capability => capabilityLabel(capability, t)).join(', ')]
            .filter(Boolean).join(' · '),
        disabled: model.status === 'retired' || model.status === 'blocked',
    }))
    return <CatalogPicker label={label} icon={Bot} className={className} disabled={disabled} options={options}
        selectedKey={selectedKey} selectedName={selectedName} none={none} onChange={onChange}
        search={search.search} retry={search.reload}
        more={search.total > search.items.length ? { shown: search.items.length, total: search.total } : undefined}
        status={search.status === 'failed' ? 'failed' : search.status === 'ready' || search.items.length > 0 ? 'ready' : 'loading'} />
}
