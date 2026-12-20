import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Modal } from '@/ui/primitives'
import { MediaCreditHint } from '@/features/credits/MediaCreditHint'
import type { usePortraitOrder } from './usePortraitOrder'

type Review = NonNullable<ReturnType<typeof usePortraitOrder>['review']>

interface Props {
    review?: Review
    run: Parameters<Review['confirm']>[0]
    disabled?: boolean
    inputs?: ReactNode
}

export function PortraitReview({ review, run, disabled, inputs }: Props) {
    const { t } = useTranslation()
    if (!review) return null
    const { body, selected, estimate, count, ratio, cancel, confirm } = review
    const offer = selected?.offer
    const valid = review.valid && offer && estimate.quote && !disabled
    const model = count ? offer?.inputs?.model_id : offer?.model_id
    return <Modal open title={t('imageProfiles.portrait.title')} size="md" onClose={cancel} footer={<>
        <Button variant="ghost" onClick={cancel}>{t('common.cancel')}</Button>
        {valid && <Button variant="arcane" onClick={() => confirm(run)}>
            {t('imageProfiles.portrait.send', { price: t('accountCredits.price', { amount: estimate.quote?.max_credits }) })}
        </Button>}
    </>}>
        {valid ? <div className="space-y-4 text-body text-parchment-200 wrap-anywhere">
            <div className="space-y-1">
                <p className="text-caption text-parchment-300">{t('imageProfiles.portrait.model')} · {ratio}</p>
                <p className="font-medium text-parchment-50">{selected?.name} · {offer.provider_name}</p>
                <p className="text-label text-parchment-300">{model}</p>
            </div>
            <p className="text-label">{t('imageProfiles.portrait.privacy', { provider: offer.provider_name })}</p>
            <div className="space-y-1">
                <p className="text-caption text-parchment-300">{t('imageProfiles.portrait.details')}</p>
                <p className="font-medium text-parchment-50">{body.name}{body.subtype && ' · ' + body.subtype}</p>
                {body.description && <p className="whitespace-pre-wrap">{body.description}</p>}
                {body.category?.map((group, i) => <div key={i} className="whitespace-pre-wrap">
                    <p>{group.name}{group.description && ' · ' + group.description}</p>
                    {group.attributes?.map((row, j) => <p key={j}>{Object.entries(row).map(([k, v]) => k + ' · ' + v).join(', ')}</p>)}
                </div>)}
            </div>
            {body.extra_direction && <div className="space-y-1">
                <p className="text-caption text-parchment-300">{t('imageProfiles.portrait.direction')}</p>
                <p className="whitespace-pre-wrap">{body.extra_direction}</p>
            </div>}
            {!!count && <div className="space-y-2">
                <p className="text-caption text-parchment-300">{t('charaStudio.inputCount', { n: count })}</p>
                {inputs}
            </div>}
            {!!body.studio?.markers?.length && <div className="space-y-1">
                <p className="text-caption text-parchment-300">{t('imageProfiles.portrait.notes')}</p>
                {body.studio.markers.map((marker, i) => <p key={i} className="whitespace-pre-wrap">
                    {marker.position} · {t('charaStudio.' + marker.intent)} · {marker.note}
                </p>)}
            </div>}
            <MediaCreditHint estimate={estimate} />
        </div> : <Callout role="alert" tone="warning">{t('imageProfiles.portrait.changed')}</Callout>}
    </Modal>
}
