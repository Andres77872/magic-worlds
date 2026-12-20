import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, History, Images, Pencil, RefreshCw } from 'lucide-react'
import { AuthenticatedImage, Button, Icon, Modal, cx } from '@/ui/primitives'
import type { VisualResource } from '@/shared'
import { resourceUrl, type Template } from './studioModel'

/** These actions only change what the user is working on. The priced
 * generation button lives in the editor or regeneration dialog. */
export function SheetActions({ slot, selected, versions, assetId, disabled, canEdit, onEdit, onRepeat, onGallery, onHistory, onSource }: {
    slot: Template
    selected?: number
    versions: VisualResource[]
    assetId: string
    disabled: boolean
    canEdit: boolean
    onEdit: () => void
    onRepeat: () => void
    onGallery: () => void
    onHistory: () => void
    onSource: (image: VisualResource) => void
}) {
    const { t } = useTranslation()
    const [browsing, setBrowsing] = useState(false)
    const facial = slot.kind === 'expressions'
    const edit = facial && selected ? t('charaStudio.editSelectedFace', { n: selected })
        : t(facial ? 'charaStudio.editOneFace' : slot.kind === 'poses' ? 'charaStudio.editOnePose' : 'charaStudio.editOnePanel')
    const repeat = t(facial ? 'charaStudio.regenAll' : 'charaStudio.regenAllPoses', { n: slot.columns * slot.rows })
    return <div className="grid grid-cols-2 items-stretch justify-center gap-2 @min-[34rem]/canvas:flex @min-[34rem]/canvas:flex-wrap">
        <Button variant="secondary" disabled={disabled || !canEdit} className="min-h-11 min-w-0 flex-1 whitespace-normal px-2! text-label @min-[34rem]/canvas:flex-none @min-[34rem]/canvas:px-4!"
            iconLeft={<Icon icon={Pencil} size={16} />} onClick={onEdit}>{edit}</Button>
        <Button variant="secondary" disabled={disabled}
            className="min-h-11 min-w-0 flex-1 whitespace-normal border-arcane-400/60! bg-arcane-500/10! px-2! text-label text-arcane-200! @min-[34rem]/canvas:flex-none @min-[34rem]/canvas:px-4!"
            iconLeft={<Icon icon={RefreshCw} size={16} />} onClick={onRepeat}>{repeat}</Button>
        <Button variant="ghost" className="col-span-2 min-h-11 justify-self-center whitespace-normal px-3! text-label" disabled={disabled}
            iconLeft={<Icon icon={History} size={16} />} onClick={() => setBrowsing(true)}>
            {t('charaStudio.switchSheet')}
        </Button>
        {browsing && <Modal open onClose={() => setBrowsing(false)} size="lg" title={t('charaStudio.selectSheet')}
            footer={<>
                <Button variant="ghost" iconLeft={<Icon icon={History} size={16} />}
                    onClick={() => { setBrowsing(false); onHistory() }}>{t('charaStudio.history')}</Button>
                <Button variant="secondary" iconLeft={<Icon icon={Images} size={16} />}
                    onClick={() => { setBrowsing(false); onGallery() }}>{t('charaStudio.openOtherSheet')}</Button>
            </>}>
            <div className="space-y-2">
                <p className="mb-3 text-label text-parchment-200">{t(versions.length ? 'charaStudio.switchSheetHelp' : 'charaStudio.switchSheetEmpty')}</p>
                {versions.map((item, i) => {
                    const selected = item.asset_id === assetId
                    return <button type="button" key={item.asset_id} aria-pressed={selected}
                        className={cx('flex w-full items-center gap-3 rounded-lg border bg-ink-900 p-3 text-left',
                            selected ? 'border-ember-400' : 'border-line hover:border-ember-500/60')}
                        onClick={() => { setBrowsing(false); if (!selected) onSource(item) }}>
                        <AuthenticatedImage src={resourceUrl(item)} alt="" className="h-16 w-24 shrink-0 rounded-md bg-ink-800 object-contain sm:w-28" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-body font-semibold [overflow-wrap:anywhere]">{item.label || slot.label}</span>
                            <span className="block text-label text-parchment-200">
                                {i === 0 ? t('charaStudio.currentSheet') : t('charaStudio.priorSet')}
                            </span>
                        </span>
                        {selected && <Icon icon={Check} className="text-ember-300" />}
                    </button>
                })}
            </div>
        </Modal>}
    </div>
}
