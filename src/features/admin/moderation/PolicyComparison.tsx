import { useTranslation } from 'react-i18next'
import { SERVICE_MODALITIES, type ReviewRow, type ModerationConfig } from '@/shared/types/adminModeration.types'
import { Button } from '@/ui/primitives'
import { editRow, type Draft } from './policy'

interface Props {
    row: ReviewRow
    config: ModerationConfig
    draft: Draft
    disabled: boolean
    discard: () => void
    review: () => void
}

/** A conflict never retries the mutation. The next explicit save uses the new version. */
export function PolicyComparison({ row, config, draft, disabled, discard, review }: Props) {
    const { t } = useTranslation()
    const live = editRow(row, config.catalog_revision)
    const types = SERVICE_MODALITIES[row.service]
    const columns = [live, draft]
    return (
        <div className="flex w-full min-w-0 flex-col gap-3 text-sm">
            <p className="text-amber-500">{t('moderation.compare')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
                {columns.map((item, position) => (
                    <div key={position} className="flex min-w-0 flex-col gap-1 text-fg-subtle">
                        <h3 className="font-semibold text-fg">{t(position ? 'moderation.compareLocal' : 'moderation.compareSaved')}</h3>
                        <span>{t('moderation.revision', { version: item.version })}</span>
                        <span>{t(item.enabled ? 'moderation.on' : 'moderation.off')}</span>
                        {row.allow_profile_override !== draft.allow_profile_override && (
                            <span>{t(item.allow_profile_override ? 'moderation.profileOn' : 'moderation.profileOff')}</span>
                        )}
                        {types.map(type => (
                            <div key={type} className="flex flex-col">
                                <span>{t(`moderation.types.${type}`)} · {t(`moderation.providers.${item.engines[type]}`)}</span>
                                {config.threshold_categories.filter(id => live.fields[type]?.[id] !== draft.fields[type]?.[id])
                                    .map(id => <span key={id} className="tabular-nums">
                                        {t(`moderation.categories.${id}`, { defaultValue: id })} · {item.fields[type]?.[id] || '—'}
                                    </span>)}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" size="sm" disabled={disabled} onClick={discard}>{t('moderation.useSaved')}</Button>
                <Button variant="secondary" size="sm" disabled={disabled} onClick={review}>{t('moderation.keepEdits')}</Button>
            </div>
        </div>
    )
}
