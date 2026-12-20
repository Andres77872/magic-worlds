import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageOff, Images, Palette, RotateCcw } from 'lucide-react'
import { OwnedImagePickerDrawer, type OwnedImagePickerApi } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import { ReferenceCatalog } from '@/features/charaStudio/ReferenceCatalog'
import { visualIdentity } from '@/shared/visualReferences'
import { ownedImageUrl } from '@/shared/imageAssets'
import { AuthenticatedImage, Badge, Button, Callout, Icon } from '@/ui/primitives'
import type { useCharacterVisual } from '../useCharacterVisual'

type VisualHook = ReturnType<typeof useCharacterVisual>
type VisualState = Pick<VisualHook, 'id' | 'loading' | 'saved' | 'saving' | 'problem' | 'choose' | 'discard' | 'reload'>
    & Partial<Pick<VisualHook, 'pending' | 'undo' | 'undoChange'>> & {
    api: OwnedImagePickerApi | null
}

interface Props {
    visual: VisualState
    workspaceId: string | null
    cover?: string
    readOnly: boolean
    onOpenStudio?: (node: HTMLButtonElement) => void
}

export function CharacterVisualPanel({ visual, workspaceId, cover, readOnly, onOpenStudio }: Props) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const [failedId, setFailedId] = useState<string | null>(null)
    const saved = visual.saved?.primary_asset_id
    const drafts = !readOnly && visual.id && onOpenStudio ? visual.saved?.drafts : undefined
    const pending = visual.pending !== undefined
    const automatic = readOnly ? undefined : visualIdentity(visual.saved, cover)
    const asset = pending ? visual.pending : saved ?? automatic
    const previewFailed = asset && failedId === asset
    const disabled = readOnly || visual.saving || !workspaceId || !visual.api || !visual.saved
    const reload = visual.problem === 'conflict' || visual.problem === 'loadFailed'
    const showPending = Boolean(visual.id && pending && !visual.saving && !visual.loading)

    return (
        <section aria-label={t('chatImages.visual.title')} className="space-y-3 rounded-lg border border-parchment-50/10 bg-ink-800/70 p-4">
            <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-ink-700 text-parchment-400">
                    {asset && !previewFailed
                        ? <AuthenticatedImage src={ownedImageUrl(asset)} alt={t('chatImages.visual.alt')}
                            onError={() => setFailedId(asset)} className="size-full object-cover" />
                        : <Icon icon={previewFailed ? ImageOff : Images} size={24} />}
                </div>
                <div className="min-w-0 flex-1 basis-40 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-ui text-body font-semibold text-parchment-50">{t('chatImages.visual.title')}</h3>
                        {saved && !pending && <Badge tone="ember">{t('chatImages.visual.active')}</Badge>}
                    </div>
                    <p role="status" className="text-label text-parchment-200">
                        {visual.loading ? t('chatImages.visual.loading') : visual.saving ? t('common.saving')
                            : !visual.id && pending ? t('chatImages.visual.draft')
                            : showPending ? t('chatImages.visual.pending')
                            : !saved && automatic ? t('charaStudio.labels.auto', { name: t('charaStudio.labels.identity') })
                            : saved ? t('chatImages.visual.kept') : t(readOnly ? 'chatImages.visual.cleared' : 'chatImages.visual.empty')}
                    </p>
                    {showPending && <p className="text-caption text-parchment-200">
                        {asset ? t('chatImages.visual.candidate') : t('chatImages.visual.cleared')}
                    </p>}
                    {previewFailed && <p className="text-caption text-parchment-300">{t('chatImages.visual.previewFailed')}</p>}
                </div>
            </div>
            {!readOnly && visual.saved && <ReferenceCatalog visual={visual.saved} cover={cover} />}
            {drafts && drafts.length > 0 && <div className="space-y-2 border-t border-line pt-3">
                <p className="text-label font-semibold text-ember-300">{t('charaStudio.imports.saved')} ({drafts.length})</p>
                <div className="flex gap-3 overflow-x-auto pb-1">
                    {drafts.map(draft => <figure key={draft.asset_id} className="w-28 shrink-0 space-y-1">
                        <AuthenticatedImage src={ownedImageUrl(draft.asset_id)} alt="" className="h-16 w-full rounded-md bg-ink-900 object-contain" />
                        <figcaption className="text-caption text-parchment-200">{t('charaStudio.' + draft.kind)}</figcaption>
                    </figure>)}
                </div>
            </div>}
            {showPending && !reload && <div className="flex items-center gap-3 border-t border-parchment-50/10 pt-3">
                {saved && <AuthenticatedImage src={ownedImageUrl(saved)} alt={t('chatImages.visual.current')}
                    className="h-16 w-14 shrink-0 rounded-md bg-ink-700 object-contain" />}
                <p className="text-label text-parchment-200">{t('chatImages.visual.current')}
                    {!saved && <span className="block text-caption text-parchment-300">{t('chatImages.visual.cleared')}</span>}
                </p>
            </div>}
            {visual.problem && <Callout role="alert" tone="warning">{t(`chatImages.visual.${visual.problem}`)}</Callout>}
            {!readOnly && <div className="flex flex-wrap items-center gap-2">
                {onOpenStudio && <Button size="sm" disabled={!!visual.saving} iconLeft={<Icon icon={Palette} size={16} />}
                    onClick={event => onOpenStudio(event.currentTarget)}>{t('charaStudio.open')}</Button>}
                {reload ? <Button size="sm" variant="secondary" onClick={visual.reload}>{t('chatImages.visual.reload')}</Button>
                    : showPending && <Button size="sm" disabled={disabled} onClick={() => visual.choose(visual.pending ?? null)}>
                        {t('chatImages.visual.retry')}
                    </Button>}
                {!reload && <Button variant="secondary" size="sm" disabled={disabled} onClick={() => setOpen(true)}
                    iconLeft={<Icon icon={Images} size={16} />}>
                    {t(asset ? 'chatImages.visual.change' : 'chatImages.visual.choose')}
                </Button>}
                {showPending
                    ? <Button variant="ghost" size="sm" onClick={visual.discard}>{t('chatImages.visual.discard')}</Button>
                    : saved && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => visual.choose(null)}>
                        {t('chatImages.visual.remove')}
                    </Button>}
                {visual.undo !== undefined && !showPending &&
                    <Button variant="ghost" size="sm" disabled={disabled} onClick={() => visual.undoChange ? void visual.undoChange() : visual.choose(visual.undo ?? null)}
                        iconLeft={<Icon icon={RotateCcw} size={14} />}>{t('chatImages.visual.undo')}</Button>}
            </div>}
            {workspaceId && visual.api && !readOnly &&
                <OwnedImagePickerDrawer open={open} api={visual.api} workspaceId={workspaceId}
                    sessionKey={visual.id ?? 'new'} purpose="chatReference" initialAssetId={asset}
                    onClose={() => setOpen(false)} onChoose={visual.choose} />}
        </section>
    )
}
