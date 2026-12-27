import { useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import { Button, Callout, Drawer } from '@/ui/primitives'
import type { Detection } from '@/shared/types/adminModeration.types'
import { displayValue, milliseconds, utc } from './detectionFormat'
import { useModerationQuery, type AccessLost } from './useModerationQuery'

interface Props {
    id: string
    loseAccess: AccessLost
    onMissing: () => void
    onClose: () => void
}

export function DetectionDetail({ id, loseAccess, onMissing, onClose }: Props) {
    const { t } = useTranslation()
    const fetch = useCallback((signal: AbortSignal) => apiService.moderationDetail(id, signal), [id])
    const { data, loading, error, reload, cooldown } = useModerationQuery(fetch, loseAccess)
    useEffect(() => {
        if (error === 'missing') onMissing()
    }, [error, onMissing])
    return (
        <Drawer open size="lg" title={t('moderation.detail')} eyebrow={t('moderation.detections')} onClose={onClose}
            footer={<>
                <Button size="sm" variant="secondary" disabled={loading || !!cooldown} onClick={reload}>{t('moderation.refresh')}</Button>
                <Button size="sm" onClick={onClose}>{t('moderation.close')}</Button>
            </>}>
            {loading && <p role="status">{t('moderation.loading')}</p>}
            {error && <Callout tone="danger">{t(`moderation.errors.${error}`, { count: cooldown })}</Callout>}
            {data && !loading && !error && <Evidence item={data} />}
        </Drawer>
    )
}

function Evidence({ item }: { item: Detection }) {
    const { t, i18n } = useTranslation()
    const fields = {
        recorded_at: utc(item.recorded_at, i18n.language) + ' UTC',
        reference: item.reference,
        parent_reference: item.parent_reference,
        group_code: item.group_code,
        kind: displayValue(t, 'kind', item.kind),
        service: displayValue(t, 'service', item.service),
        origin: displayValue(t, 'origin', item.origin),
        stage: displayValue(t, 'stage', item.stage),
        modality: displayValue(t, 'modality', item.modality),
        destination: displayValue(t, 'destination', item.destination),
        decision_source: displayValue(t, 'decision_source', item.decision_source),
        reason_code: displayValue(t, 'reason_code', item.reason_code),
        category: item.categories.map(v => displayValue(t, 'category', v)).join(' · '),
        engine: item.engine && displayValue(t, 'engine', item.engine),
        model: item.model,
        adapter_revision: item.adapter_revision,
        service_revision: item.service_revision,
        policy_revision: item.policy_revision,
        decision_ms: milliseconds(item.decision_ms),
        engine_ms: milliseconds(item.engine_ms),
    }
    return (
        <div className="flex flex-col gap-4">
            <Callout tone="info">{t('moderation.private')}</Callout>
            <dl className="divide-y divide-line text-sm text-fg">
                {Object.entries(fields).map(([key, value]) => (
                    <div key={key} className="grid min-w-0 grid-cols-1 gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                        <dt className="text-fg-subtle">{t(`moderation.labels.${key}`)}</dt>
                        <dd className="min-w-0 break-all tabular-nums">{value === '' ? '—' : value ?? '—'}</dd>
                    </div>
                ))}
            </dl>
        </div>
    )
}
