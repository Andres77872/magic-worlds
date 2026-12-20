import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createImageRequestPool, ImageRequestContext } from '@/infrastructure/api/imageRequestPool'
import type { CharacterVisual } from '@/shared'
import { visualIdentity, viewLabels } from '@/shared/visualReferences'
import { Eyebrow, cx } from '@/ui/primitives'
import { ImageCrop } from './ImageCanvas'

/** A read-only description of what the scene agent can match. No image selection on chat turns. */
export function ReferenceCatalog({ visual, cover }: { visual: Omit<CharacterVisual, 'revision'>; cover?: string }) {
    const { t } = useTranslation()
    const active = useContext(ImageRequestContext)
    const [pool] = useState(createImageRequestPool)
    const identity = visualIdentity(visual, cover)
    const sheets = visual.resources?.filter(item => item.cells?.length && (item.kind === 'expressions' || item.kind === 'poses')) ?? []
    if (!identity && !sheets.length) return null
    return <ImageRequestContext.Provider value={active ?? pool}>
        <section className="space-y-3 border-t border-line pt-4" aria-label={t('charaStudio.labels.catalog')}>
            <Eyebrow tone="ember">{t('charaStudio.labels.catalog')}</Eyebrow>
            <p className="text-label text-parchment-200">{t(identity ? 'charaStudio.autoHelp' : 'charaStudio.labels.needsFace')}</p>
            <div className="flex flex-wrap items-start gap-4">
                {identity && <figure className="w-20 space-y-1">
                    <ImageCrop id={identity} className="aspect-square w-full rounded-md bg-ink-900" />
                    <figcaption className="text-center text-caption text-ember-300">{t('charaStudio.labels.identity')}</figcaption>
                </figure>}
                {sheets.map(sheet => {
                    const labels = viewLabels(sheet, t)
                    return <div key={sheet.asset_id} className="min-w-0 space-y-1.5">
                        <h4 className="text-label font-semibold text-parchment-100">{sheet.label || t('charaStudio.' + sheet.kind)}</h4>
                        <div className="flex flex-wrap gap-2">
                            {sheet.cells?.map((cell, index) => <figure key={index} className="w-16 space-y-1">
                                <ImageCrop id={sheet.asset_id} cell={cell} className={cx('w-full rounded-md bg-ink-900',
                                    sheet.kind === 'poses' ? 'aspect-[7/12]' : 'aspect-square')} />
                                <figcaption className="text-center text-caption text-parchment-200 [overflow-wrap:anywhere]">
                                    {labels[index] || t('charaStudio.labels.unlabeled', { n: index + 1 })}
                                </figcaption>
                            </figure>)}
                        </div>
                    </div>
                })}
            </div>
        </section>
    </ImageRequestContext.Provider>
}
