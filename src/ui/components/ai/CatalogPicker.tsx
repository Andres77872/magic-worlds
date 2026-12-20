import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import { PickerView } from './PickerView'

export interface CatalogOption<T> {
    key: string
    name: string
    source: string
    model: string
    detail?: string
    disabled?: boolean
    item: T
}

/** The identity belongs to the domain. Server searches keep their selection
 * even when the chosen model is outside the current page. */
export function CatalogPicker<T>({ label, icon, options, selectedKey, selectedName, none, disabled, className,
    status, search, retry, more, onChange }: {
    label: string
    icon: LucideIcon
    options: CatalogOption<T>[]
    selectedKey?: string
    selectedName?: string | null
    none?: string
    disabled?: boolean
    className?: string
    status?: 'loading' | 'ready' | 'failed'
    search?: (query: string) => void
    retry?: () => void
    more?: { shown: number; total: number }
    onChange: (item: T | null) => void
}) {
    const { t } = useTranslation()
    const index = new Map(options.map(option => [option.key, option]))
    const current = selectedKey ? index.get(selectedKey) : undefined
    const name = current?.name ?? (selectedKey ? selectedName || selectedKey : none ?? t('llmProfiles.editor.modelNone'))
    const rows = options.map(option => ({
        value: option.key, label: option.name, disabled: option.disabled,
        keywords: [option.source, option.model, option.detail ?? ''],
        description: [option.source, option.model === option.name ? '' : option.model, option.detail].filter(Boolean).join(' · '),
    }))
    return <PickerView variant="field" label={label} icon={icon} className={className} disabled={disabled}
        status={status} groups={[...(none ? [{ id: 'none', options: [{ value: '', label: none }] }] : []), { id: 'models', options: rows }]}
        value={selectedKey ?? (none ? '' : null)}
        shown={{ name, state: current?.source, tone: selectedKey || none ? 'model' : 'muted' }}
        detail={more && <p className="px-3 pb-3 pt-1 font-ui text-caption text-fg-muted">{t('llmProfiles.editor.modelMore', more)}</p>}
        onSearch={search} onRetry={retry}
        onChange={key => {
            if (key === '' && none) onChange(null)
            else {
                const option = index.get(key)
                if (option && !option.disabled) onChange(option.item)
            }
        }}
        loadingLabel={t('llmProfiles.editor.modelLoading')} failedText={t('llmProfiles.editor.modelFailed')}
        emptyText={t('llmProfiles.editor.modelNoMatch')} />
}
