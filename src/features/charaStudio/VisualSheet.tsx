import { useTranslation } from 'react-i18next'
import { BookmarkCheck, ChevronRight, ContactRound, Footprints, History, Images, Inbox, LayoutGrid, MessageCircle,
    Pencil, PersonStanding, Plus, Rotate3D, Shirt, Smile, Sparkles, UserRound } from 'lucide-react'
import { AuthenticatedImage, Button, Eyebrow, Icon, IconButton, cx } from '@/ui/primitives'
import type { VisualKind, VisualResource } from '@/shared'
import { BASICS, type StudioProps, type Template, belongsTo, preset, resourcesOf, resourceUrl } from './studioModel'
import { previewId, slotKey, type Drafts } from './editorDraft'
import { visualIdentity } from '@/shared/visualReferences'
import { ReferenceCatalog } from './ReferenceCatalog'
import { DropCue } from './DropCue'
import { startImageDrag, useDropZone } from './imageDrop'

interface SheetProps {
    drafts: Drafts
    savedDrafts: VisualResource[]
    onReview: (image?: VisualResource) => void
    studio: StudioProps
    templates: Template[]
    onOpen: (slot: Template, image?: VisualResource) => void
    onIdentity: () => void
    onAdd: () => void
    onHistory: () => void
    onGallery: () => void
}

const icons = { portrait: UserRound, body: PersonStanding, poses: Footprints, expressions: Smile,
    angles: Rotate3D, outfits: Shirt, scene: ContactRound, custom: Sparkles }

/** The cover is independent. Opening its tile still preserves every saved portrait as a version. */
export function TemplateImage({ kind, src, compact = false }: { kind: VisualKind; src?: string; compact?: boolean }) {
    if (src) return <AuthenticatedImage src={src} alt="" className={cx('absolute inset-0 size-full',
        kind === 'portrait' ? 'object-cover object-top' : 'object-contain')} />
    return <span className="absolute inset-0 flex items-center justify-center overflow-hidden bg-radial from-arcane-500/10 to-ink-900/30">
        {!compact && <span aria-hidden className="absolute aspect-square h-2/3 rotate-45 rounded-3xl border border-arcane-400/10" />}
        <Icon icon={compact ? Plus : icons[kind]} className="text-arcane-300" size={compact ? 20 : 40} strokeWidth={1.25} />
    </span>
}

function Tile({ slot, image, studio, onOpen, tall, compact, preview, savedDrafts, onReview }: Pick<SheetProps, 'studio' | 'onOpen' | 'savedDrafts' | 'onReview'> & {
    slot: Template; image?: VisualResource; tall?: boolean; compact?: boolean; preview?: string
}) {
    const { t } = useTranslation()
    const zone = useDropZone(slot)
    const portrait = slot.kind === 'portrait' && !slot.id
    const linkedUrl = portrait ? studio.cover || resourceUrl(image) : resourceUrl(image)
    const candidate = savedDrafts[0]
    const showDraft = !!candidate && !preview && !linkedUrl
    const review = t('charaStudio.imports.review', { label: slot.label })
    const src = preview ? resourceUrl({ asset_id: preview }) : linkedUrl ?? resourceUrl(candidate)
    const disabled = studio.visual.loading || studio.visual.saving || studio.readOnly && !src
    const blocked = disabled || studio.visual.dirty
    const primary = src && src === resourceUrl({ asset_id: studio.visual.library.primary_asset_id ?? '' })
    const help = showDraft ? t('charaStudio.imports.reviewAction') : preview && src !== linkedUrl ? t('charaStudio.inProgress')
        : portrait && studio.cover && studio.cover !== resourceUrl(image) ? t('charaStudio.currentCover')
        : image?.label && image.label !== slot.label ? image.label
        : slot.id ? t('charaStudio.moreHelp', { ...slot }) : t('charaStudio.' + slot.kind + 'Help')
    const draftLabel = t('charaStudio.imports.draftCount', { count: savedDrafts.length })
    const tile = <button type="button" aria-label={showDraft ? review : t('charaStudio.openTemplate', { label: slot.label })}
        disabled={showDraft ? blocked : disabled}
        className={cx('group relative flex w-full min-w-0 flex-col text-left transition disabled:cursor-default',
            compact ? 'gap-2 text-center' : 'overflow-hidden rounded-xl border border-line-strong bg-ink-800 hover:border-ember-500/60 hover:shadow-card-hover',
            !src && !compact && 'border-dashed', tall && 'h-full')}
        onClick={() => showDraft ? onReview(candidate) : onOpen(slot)}>
        <span className={cx('relative block w-full overflow-hidden',
            compact ? 'aspect-[4/3] rounded-lg border border-line bg-ink-700 group-hover:border-ember-500'
                : tall ? 'min-h-48 flex-1 lg:min-h-0' : 'aspect-[2/1] min-h-32',
            tall && portrait && 'aspect-[3/4] lg:aspect-auto', tall && !portrait && 'aspect-[4/5] lg:aspect-auto')}>
            <TemplateImage src={src} kind={slot.kind} compact={compact} />
            {showDraft && !compact && <span className="absolute top-2 left-2 rounded-md bg-ink-900/95 px-2 py-1 text-label font-semibold text-ember-300">
                {savedDrafts.length === 1 ? t('charaStudio.imports.draft') : draftLabel}
            </span>}
            {primary && !compact && <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-ink-900/90 px-2.5 py-1.5 text-label font-semibold text-parchment-50">
                <Icon icon={BookmarkCheck} size={16} className="text-ember-400" />{t('charaStudio.primary')}
            </span>}
        </span>
        {compact ? <span className="w-full text-caption text-parchment-200">{slot.label}{showDraft && <span className="block text-ember-300">{draftLabel}</span>}</span>
            : <span className={cx('flex w-full items-center gap-2 p-3 sm:px-4',
                portrait && 'absolute inset-x-0 bottom-0 items-end bg-linear-to-t from-ink-900 via-ink-900/80 to-transparent pt-12 pb-3 sm:pt-16 sm:pb-5',
                !tall && 'flex-wrap')}>
                <span className={cx('flex min-w-0 flex-1 gap-1', tall ? 'flex-col' : 'flex-wrap items-baseline justify-between')}>
                    <span className={cx('font-semibold text-parchment-50', portrait ? 'font-display text-h3 sm:text-h2' : 'text-label sm:text-body')}>{slot.label}</span>
                    <span className={cx('truncate text-caption text-parchment-200 sm:text-label', tall && !portrait && 'hidden sm:block')}>{src ? help : t('charaStudio.startImage')}</span>
                </span>
                <Icon icon={showDraft ? ChevronRight : src ? Pencil : Plus} size={17} className="shrink-0 text-parchment-200 group-hover:text-ember-300" />
            </span>}
    </button>
    return <div className={cx('relative min-w-0', tall && 'h-full')} {...zone.handlers}>
        {tile}
        {/* Never cover a selected version or unsaved edits with an incoming image. */}
        {candidate && !showDraft && <button type="button" aria-label={review} disabled={blocked} onClick={() => onReview(candidate)}
            className={cx('flex min-h-11 items-center justify-center gap-2 rounded-md border border-ember-500/50 bg-ink-900/95 text-label font-semibold text-ember-300 hover:border-ember-400',
                compact ? 'mt-1 w-full' : 'absolute right-2 top-2 max-w-full px-2 py-1')}>
            {!compact && <AuthenticatedImage src={resourceUrl(candidate)} alt="" className="size-8 rounded-xs object-contain" />}
            {draftLabel}
        </button>}
        <DropCue slot={slot} zone={zone} compact={compact} />
    </div>
}

export function VisualSheet({ studio, templates, drafts, savedDrafts, onReview, onIdentity, onAdd, onHistory, onGallery, onOpen }: SheetProps) {
    const { t } = useTranslation()
    const { guided, visual, readOnly, onChatHost } = studio
    const images = resourcesOf(visual.library)
    const tile = (slot: Template, tall = false, compact = false) =>
        <Tile key={slotKey(slot)} preview={previewId(drafts.get(slotKey(slot)))} studio={studio} onOpen={onOpen} slot={slot} tall={tall} compact={compact}
            savedDrafts={savedDrafts.filter(item => belongsTo(item, slot))} onReview={onReview}
            image={images.find(item => belongsTo(item, slot))} />
    const basic = (kind: VisualKind, tall = false) => tile(preset(kind, t), tall)
    const heading = <div className="min-w-0 space-y-1">
        <Eyebrow tone="ember">{t(guided ? 'charaStudio.draft' : 'charaStudio.sheetTitle')}</Eyebrow>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h2 className="min-w-0 font-display text-h1 font-semibold [overflow-wrap:anywhere] text-parchment-50">
                {studio.name.trim() || t('charaStudio.unsaved')}
            </h2>
            {studio.race.trim() && <><span className="size-1.5 rotate-45 bg-ember-500" />
                <span className="text-body text-parchment-200">{studio.race}</span></>}
            {!readOnly && (!studio.assistant || !studio.cardId) && <IconButton label={t('charaStudio.editIdentity')} onClick={onIdentity}><Icon icon={Pencil} size={17} /></IconButton>}
        </div>
    </div>
    const disabled = visual.saving || visual.loading || readOnly
    const actions = <div className="flex flex-wrap items-center gap-2">
        {studio.cardId && !readOnly && visual.api && <Button variant="secondary" size="sm" className="min-h-11" iconLeft={<Icon icon={Inbox} />}
            disabled={disabled || visual.dirty || !visual.saved} onClick={() => onReview()}>
            {t('charaStudio.imports.title')}{savedDrafts.length > 0 && ' (' + savedDrafts.length + ')'}
        </Button>}
        <Button variant="ghost" size="sm" className="min-h-11" disabled={disabled} iconLeft={<Icon icon={Images} />} onClick={onGallery}>{t('charaStudio.gallery')}</Button>
        <Button variant="ghost" size="sm" className="min-h-11" iconLeft={<Icon icon={History} />} onClick={onHistory}>{t('charaStudio.history')}</Button>
        <Button variant="secondary" size="sm" className="min-h-11 border-ember-500/50 bg-ember-500/10 text-ember-300"
            iconLeft={<Icon icon={Plus} />} disabled={disabled} onClick={onAdd}>{t('charaStudio.template')}</Button>
    </div>

    if (guided) return <div className="grid min-h-0 flex-1 lg:grid-cols-[1.04fr_1fr]">
        <div className="studio-canvas flex min-w-0 flex-col gap-3 p-4 sm:gap-5 sm:p-7 lg:overflow-y-auto">
            {heading}
            <div className="mx-auto flex w-full max-w-xs flex-1 items-center justify-center">
                <div className="aspect-[3/4] w-3/5 sm:w-full">{basic('portrait', true)}</div>
            </div>
            <div className="grid grid-cols-4 gap-3">{BASICS.map(kind => tile(preset(kind, t), false, true))}</div>
            {actions}
        </div>
        <section ref={onChatHost} aria-label={t('charaStudio.guided')}
            className="flex h-[75dvh] min-h-96 min-w-0 flex-col overflow-y-auto border-t border-line bg-ink-800 lg:h-full lg:min-h-0 lg:border-t-0 lg:border-l" />
    </div>

    return <div className="mx-auto w-full max-w-screen-2xl flex-1 space-y-5 px-4 py-5 sm:px-7 lg:space-y-7 lg:px-9 lg:py-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
            {heading}
            {!studio.assistant && <Button size="sm" variant="ghost" className="sm:hidden!" onClick={studio.onBack}>{t('charaStudio.back')}</Button>}
            {actions}
        </div>
        {savedDrafts.length > 0 && <p className="text-label text-parchment-200">{t('charaStudio.imports.savedHere')}</p>}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[1fr_1.25fr_.87fr] lg:gap-6">
            <div className="min-h-0 min-w-0">{basic('portrait', true)}</div>
            <div className="flex min-w-0 flex-col col-span-2 row-start-2 gap-3 sm:gap-4 lg:col-span-1 lg:row-start-auto lg:gap-6">
                {basic('expressions')}{basic('poses')}
            </div>
            <div className="col-start-2 row-start-1 min-h-0 min-w-0 lg:col-start-auto lg:row-start-auto">{basic('body', true)}</div>
        </div>
        {templates.length > BASICS.length && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {templates.slice(BASICS.length).map(slot => tile(slot))}
        </div>}
        {!readOnly && <ReferenceCatalog visual={visual.library} cover={studio.cover} />}
        {images.length > 0 && <section className="space-y-3">
            <Eyebrow tone="muted">{t('charaStudio.versions')}</Eyebrow>
            <div className="flex gap-3 overflow-x-auto pb-2">
                {images.map((image, index) => <button key={image.asset_id} type="button"
                    draggable={!readOnly} onDragStart={event => startImageDrag(event, image.asset_id)}
                    onClick={() => onOpen(templates.find(slot => belongsTo(image, slot)) ?? preset(image.kind, t), image)}
                    className="group w-24 shrink-0 space-y-1 text-left text-caption text-parchment-200">
                    <AuthenticatedImage src={resourceUrl(image)} alt="" className="aspect-square w-full rounded-lg border border-line bg-ink-900 object-contain group-hover:border-ember-500" />
                    <span className="block truncate">{image.label || t('charaStudio.' + image.kind)} · {images.length - index}</span>
                </button>)}
            </div>
        </section>}
    </div>
}

export function StudioFooter({ studio, onReference, onTest, onSave }: {
    studio: StudioProps; onTest: () => void; onSave: () => void; onReference: () => void
}) {
    const { t } = useTranslation()
    const primary = visualIdentity(studio.visual.library, studio.cover)
    const item = resourcesOf(studio.visual.library).find(r => r.asset_id === primary)
    const name = item?.label || t('charaStudio.' + (item?.kind ?? 'portrait'))
    return <footer className={cx('bottom-0 z-10 border-t border-line bg-ink-800/95 px-4 py-3 backdrop-blur-md sm:px-7 lg:px-9 lg:py-4',
        studio.guided ? 'lg:sticky' : 'sticky')}>
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3">
            <button type="button" className="group flex min-w-0 items-center gap-3 text-left" onClick={onReference}>
                {primary ? <AuthenticatedImage src={resourceUrl({ asset_id: primary })} alt="" className="size-11 rounded-md object-cover" />
                    : <Icon icon={LayoutGrid} size={22} className="text-ember-400" />}
                <span className="min-w-0">
                    <span className="block text-label font-semibold text-parchment-50">{t('charaStudio.reference')}</span>
                    <span className="block truncate text-caption text-parchment-200">
                        {!primary ? t('charaStudio.noReference') : primary === studio.visual.library.primary_asset_id ? name : t('charaStudio.labels.auto', { name })}
                    </span>
                </span>
                <Icon icon={ChevronRight} size={16} className="text-parchment-200 group-hover:text-ember-400" />
            </button>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <Button variant="secondary" className="flex-1 whitespace-normal sm:flex-auto" iconLeft={<Icon icon={MessageCircle} size={17} />} onClick={onTest}>{t('charaStudio.test')}</Button>
                {(!studio.assistant || !studio.cardId) && <Button className="flex-1 whitespace-normal sm:flex-auto" disabled={studio.readOnly || studio.submitting || studio.visual.saving || !!(studio.cardId && studio.visual.staged)}
                    onClick={onSave}>{t(studio.submitting ? 'common.saving' : 'charaStudio.save')}</Button>}
            </div>
        </div>
    </footer>
}
