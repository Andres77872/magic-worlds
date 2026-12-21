import { useTranslation } from 'react-i18next'
import { History, ImagePlus, Images, LayoutGrid } from 'lucide-react'
import { AuthenticatedImage, Button, Eyebrow, Icon } from '@/ui/primitives'
import { ownedImageUrl } from '@/shared/imageAssets'
import type { Template } from './studioModel'

/** Keep the identity input visibly distinct from a finished, editable image or sheet. */
export function ReferenceGuide({ slot, support, disabled, onReference, onSheet, onHistory }: {
    slot: Template
    support: string
    disabled: boolean
    onReference: () => void
    onSheet: () => void
    onHistory: () => void
}) {
    const { t } = useTranslation()
    const facial = slot.kind === 'expressions'
    const name = t(facial ? 'charaStudio.facialReference' : 'charaStudio.characterReference')
    const change = t(!facial ? 'charaStudio.otherImage' : support ? 'charaStudio.changeFace' : 'charaStudio.chooseFace')
    return <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-3 text-center">
        <Eyebrow tone="ember">{name}</Eyebrow>
        <button type="button" onClick={onReference} disabled={disabled} aria-label={change}
            className="relative grid w-44 max-w-full place-items-center overflow-hidden rounded-xl border border-line-strong bg-ink-800 sm:w-56">
            {support ? <AuthenticatedImage src={ownedImageUrl(support)} alt={name} draggable={false}
                className="aspect-[3/4] max-h-[32dvh] w-full object-contain" />
                : <Icon icon={ImagePlus} className="my-14 text-arcane-300" size={38} />}
            <span className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-line px-2 py-2 text-label font-semibold text-ember-300">
                <Icon icon={Images} size={16} />{change}
            </span>
        </button>
        <div className="space-y-1">
            <h2 className="font-display text-h3 font-semibold">
                {facial ? t('charaStudio.facialLayout') : t('charaStudio.fromReference', { label: slot.label })}
            </h2>
            <p className="max-w-sm text-label text-parchment-200">{t(facial ? 'charaStudio.facialHelp' : 'charaStudio.fromReferenceHelp')}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="secondary" disabled={disabled} onClick={onSheet}
                iconLeft={<Icon icon={facial ? LayoutGrid : ImagePlus} size={16} />}>
                {t(facial ? 'charaStudio.existingSheet' : 'charaStudio.chooseSource')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onHistory} iconLeft={<Icon icon={History} size={16} />}>
                {t('charaStudio.previousResults')}
            </Button>
        </div>
    </div>
}
