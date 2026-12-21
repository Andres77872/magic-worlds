import { useContext, useRef, useState } from 'react'
import { createImageRequestPool, ImageRequestContext } from '@/infrastructure/api/imageRequestPool'
import { useTranslation } from 'react-i18next'
import { Bookmark, Check, ChevronRight, ImageDown, ImagePlus, Images, Layers, Maximize2, MessageSquare, Minimize2, Plus, Trash2, Upload } from 'lucide-react'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, IconButton, Input, Select, Textarea, cx } from '@/ui/primitives'
import type { StudioRequest, VisualResource } from '@/shared'
import { canUseInputs } from '@/shared/ai/mediaOffers'
import { ownedImageUrl } from '@/shared/imageAssets'
import { visualIdentity } from '@/shared/visualReferences'
import { EditorNavigation, type NavigationProps } from './EditorNavigation'
import { ImageCanvas } from './ImageCanvas'
import { SheetBoard } from './SheetBoard'
import { SheetControls } from './SheetControls'
import { SheetActions } from './SheetActions'
import { SheetRegenerateDialog } from './SheetRegenerateDialog'
import { StudioGenerate, type StudioProfile } from './StudioGenerate'
import { TemplateImage } from './VisualSheet'
import { useSheet } from './useSheet'
import { defaultIdentity, expressionNames, newDraft, nextSheetLabel, previewId, type EditorDraft, type PatchDraft, type SheetRecipe } from './editorDraft'
import { ReferenceGuide } from './ReferenceGuide'
import { useDropHint, useDropZone, type DropRole } from './imageDrop'
import { assetFromUrl, belongsTo, namedPositions, resourcesOf, resource, resourceUrl, sameCell, withImage,
    withoutImage, type Destination, type Ratio } from './studioModel'

interface Props extends NavigationProps {
    profile: StudioProfile
    editor: EditorDraft
    patch: PatchDraft
    onPickIdentity: () => void
    onBusy: (busy: boolean) => void
    onLeave: (next: () => void) => void
    onIdentity: () => void
    onReference: () => void
    onSource: (image: VisualResource) => void
    onSaved: (notice: string) => void
}

export function ImageEditor(props: Props) {
    const { studio, slot, profile, editor, drafts, patch, onSaved, onGallery, onBusy, onPickIdentity } = props
    const { visual } = studio
    const { source: input, proposal, mode, text, label, style, ratio, suggestion } = editor
    const { t } = useTranslation()
    const { library } = visual
    const entries = resourcesOf(library)
    const identityId = visualIdentity(library, studio.cover)
    const primary = entries.find(item => item.asset_id === identityId)
    const identityName = primary?.label || t('charaStudio.' + (primary?.kind ?? 'portrait'))
    const coverId = assetFromUrl(studio.cover)
    const [expanded, setExpanded] = useState(false)
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState(false)
    const shared = useContext(ImageRequestContext)
    const [previewRequest, setPreviewRequest] = useState({ pool: shared, attempt: 0 })
    const reloadPreview = () => {
        // A thumbnail may still own a stalled read. Refresh the board and the
        // matching crop together, keeping the selected face and form intact.
        setPreviewRequest(current => ({ pool: createImageRequestPool(), attempt: current.attempt + 1 }))
        setFailed(false)
    }
    const [removing, setRemoving] = useState(false)
    const [regenerating, setRegenerating] = useState(() =>
        suggestion?.operation === 'regenerate' && !!editor.pendingRecipe && !!input && !proposal)
    const [justSaved, setJustSaved] = useState(false)
    const controls = useRef<HTMLElement>(null)
    const canvas = useRef<HTMLDivElement>(null)
    const focusControls = () => requestAnimationFrame(() => {
        const side = controls.current
        if (!side) return
        side.scrollTop = 0
        const field = side.querySelector('textarea')
        if (field) field.focus({ preventScroll: true })
        else side.focus({ preventScroll: true })
        side.scrollIntoView?.({ block: 'nearest' })
    })
    const setText = (value: string) => patch({ text: value })
    const button = useRef<HTMLButtonElement>(null)
    const saved = entries.find(item => item.asset_id === input?.asset_id)
    const source = saved ?? input
    const suggested = defaultIdentity(drafts, entries, library.primary_asset_id, coverId)
    const support = editor.support ?? (!source && slot.kind !== 'portrait' ? suggested ?? '' : '')
    const facialSheet = slot.kind === 'expressions' && !source && !proposal
    // A new image starts from its reference. Show which one before anything is generated.
    const guided = !source && !proposal && (facialSheet || !!support)
    const zone = useDropZone(slot)
    const dropHint = useDropHint(slot, zone)
    const isSheet = !!source && (!!source.cells?.length || slot.columns * slot.rows > 1)
    const recreate = !!source && !isSheet && suggestion?.operation === 'regenerate'
    const gridReady = isSheet && !!source?.cells?.length
    const requested = namedPositions(text)
    const target = requested[0]
    const sheet = useSheet(editor, patch, source, target?.position)
    const showGrid = isSheet && !proposal
    const facial = slot.kind === 'expressions'
    const editingFace = facial && gridReady && !proposal && !studio.readOnly
    const sheets = entries.filter(item => belongsTo(item, slot))
    const multiple = slot.columns * slot.rows > 1
    const position = gridReady ? sheet.position : undefined
    const candidate = proposal?.candidate
    const cell = position ? sheet.cell : undefined
    const panel = candidate?.position
    const stale = !!candidate && (candidate.expected_visual_revision !== (studio.cardId ? visual.saved?.revision : undefined)
        || !!panel && (!saved || !sameCell(candidate.cell, saved.cells?.[panel - 1])))
    const badPosition = !!target && (!isSheet || !sheet.cells[target.position - 1] ||
        target.kind && target.kind !== slot.kind || requested.some(item => item.position !== target.position || item.kind !== target.kind))
        || (gridReady && !cell) || (!!suggestion?.position && text === suggestion.instruction && !isSheet)
    const ambiguous = !!target && !badPosition && !!sheet.selected && target.position !== sheet.selected
    const locked = busy || !!visual.saving || studio.submitting
    const disabled = studio.readOnly || locked || !visual.saved || !!(studio.cardId && visual.staged) || !!visual.problem
    const reviewing = !!sheet.adjusting || isSheet && !gridReady
    const options = [{ value: '', label: t('charaStudio.none') }]
    const addChoice = (id: string | undefined, name: string) => {
        if (id && (recreate || id !== source?.asset_id) && !options.some(option => option.value === id)) {
            options.push({ value: id, label: name })
        }
    }
    addChoice(previewId(drafts.get('portrait')), t('charaStudio.workingPortrait'))
    addChoice(coverId, t('charaStudio.currentCover'))
    entries.filter(r => !r.cells?.length).forEach((r, index) =>
        addChoice(r.asset_id, (r.label || t('charaStudio.' + r.kind)) + ' · ' + (entries.length - index)))
    addChoice(support, t(support === editor.dropped ? 'charaStudio.drop.choice' : 'charaStudio.galleryReference'))
    const request: StudioRequest = {
        kind: slot.kind, destination: 'candidate', template_id: slot.id, columns: slot.columns, rows: slot.rows,
        mode: source && !recreate ? 'edit' : 'create', source_asset_id: recreate ? undefined : source?.asset_id,
        expected_visual_revision: studio.cardId ? visual.saved?.revision : undefined,
        ...(position && cell ? { position, cell, markers: sheet.markers.filter(m => m.position === position) } : {}),
        references: [...(support ? [{ asset_id: support, usage: 'identity' as const }] : []),
            ...(style ? [{ asset_id: style, usage: 'style' as const }] : [])],
    }
    const gestures = ['smile', 'surprise', 'calm']
    const previousNames = panel && facial && saved?.cells ? expressionNames(t, saved.cells.length, saved.expression_names) : undefined
    const complete = (id: string, spec: StudioRequest) => {
        setFailed(false)
        const identity = spec.references?.find(ref => ref.usage === 'identity')?.asset_id ?? ''
        // Only the short label is reusable. Free-form edit instructions and marker notes stay out of future prompts.
        const choice = spec.position && facial && gestures.find(key => text === t('charaStudio.' + key + 'Prompt'))
        patch({ proposal: { id, candidate: spec, expressionName: choice ? t('charaStudio.' + choice) : undefined },
            mode: source ? 'compare' : 'proposal', retry: undefined,
            ...(multiple && !spec.position && { recipe: { reference: identity, direction: text === slot.direction && facial ? '' : text,
                ratio, style } }), support: identity })
        if (multiple) {
            if (spec.position) patch({ label: nextSheetLabel(slot, sheets, t) })
            setJustSaved(false)
            requestAnimationFrame(() => canvas.current?.scrollIntoView?.({ block: 'start' }))
        }
    }
    const revise = () => {
        if (editor.previous) {
            patch({ ...editor.previous, previous: undefined, recipe: editor.previous.recipe })
        } else patch({ proposal: undefined, mode: 'original', ...(panel && source && { label: source.label || slot.label }) })
        setFailed(false)
    }
    const blank = { retry: undefined, adjusting: undefined, suggestedCells: undefined, draft: undefined,
        zoom: false, guides: true, recipe: undefined, pendingRecipe: undefined, previous: undefined }
    const fromText = () => {
        setJustSaved(false)
        patch({ ...newDraft({ slot }), support: isSheet ? editor.support : '', ...blank })
        setFailed(false)
    }
    // A dropped file is either the picture itself or what a new one is drawn from. Offer the other
    // use while it is still a new upload, selected and unchanged.
    const fresh = !proposal && editor.dropped && !entries.some(item => item.asset_id === editor.dropped) ? editor.dropped : undefined
    const droppedAs: DropRole | undefined = !fresh ? undefined : source?.asset_id === fresh ? 'source'
        : !source && support === fresh ? 'reference' : undefined
    const reuse = (role: DropRole) => {
        if (!fresh) return
        setJustSaved(false)
        patch({ ...newDraft(role === 'source' ? { slot, source: resource(fresh, slot) } : { slot }),
            ...(role === 'reference' && { support: fresh }), dropped: fresh, ...blank })
        setFailed(false)
    }
    const saveSheet = async (image: VisualResource) => {
        if (disabled) return false
        const ok = await visual.write(withImage(library, { ...image, label: label.trim() || slot.label }))
        if (ok && !gridReady && image.cells?.length) {
            // The next quote is for editing one face/pose, not for another full sheet.
            patch({ ratio: facial ? '1:1' : '3:4', previous: undefined, retry: undefined })
            setJustSaved(true)
            if (facial) focusControls()
        }
        return ok
    }
    const current = proposal ? resource(proposal.id, slot) : source
    const replaceSheet = (id: string, spec: StudioRequest, recipe: SheetRecipe) => {
        if (!current) return
        // Keep the old sheet and its pending local edits until the new one is accepted.
        const previous = { ...editor, previous: undefined, pendingRecipe: undefined }
        patch({ ...newDraft({ slot, source: current }), previous, recipe, pendingRecipe: undefined,
            proposal: { id, candidate: spec }, mode: 'proposal', label: nextSheetLabel(slot, sheets, t),
            adjusting: undefined, suggestedCells: undefined, draft: undefined, retry: undefined, guides: true, zoom: false })
        setRegenerating(false)
        setFailed(false)
        setJustSaved(false)
        requestAnimationFrame(() => canvas.current?.scrollIntoView?.({ block: 'start' }))
    }
    const reviewSheet = () => {
        if (!proposal || stale || disabled) return
        const image = resource(proposal.id, slot)
        if (saved) image.parent_asset_id = saved.asset_id
        if (facial && editor.recipe?.expressions) image.expression_names = editor.recipe.expressions
        patch({ source: { ...image, label }, text: '', support: undefined, style: '', selected: undefined,
            suggestedCells: undefined, proposal: undefined, mode: 'original', guides: true, zoom: false })
    }
    const openSeparately = () => {
        // Only a complete image can become an independent source. A stale
        // crop must never be applied to a newer grid.
        if (!proposal || panel || slot.id || failed || disabled) return
        patch({ ...newDraft({ slot, source: resource(proposal.id, slot) }), label,
            adjusting: undefined, suggestedCells: undefined, draft: undefined, retry: undefined, previous: undefined })
    }
    const editFigure = () => {
        if (stale) openSeparately()
        else if (proposal) reviewSheet()
        else sheet.showGuides(true)
        setExpanded(false)
        setJustSaved(false)
        focusControls()
    }
    const apply = async (destination: Destination) => {
        if (!current || disabled || stale) return
        const image = { ...current, label: label.trim() || slot.label }
        if (proposal && !panel && facial && editor.recipe?.expressions) image.expression_names = editor.recipe.expressions
        if (proposal && saved && saved.asset_id !== image.asset_id) {
            image.parent_asset_id = saved.asset_id
            if (panel) {
                image.cells = saved.cells
                image.reference_labels = saved.reference_labels
                const name = proposal.expressionName?.trim()
                image.expression_names = name && previousNames
                    ? previousNames.map((value, i) => i === panel - 1 ? name : value) : saved.expression_names
                image.markers = saved.markers?.filter(m => m.position !== panel)
            }
        }
        const makeCover = destination === 'cover'
        const changed = makeCover ? library : withImage(library, image, destination === 'primary')
        if (await visual.write(changed, makeCover ? ownedImageUrl(image.asset_id) : undefined)) {
            if (panel && facial && destination === 'link') {
                patch({ ...newDraft({ slot, source: image }), selected: panel, previous: undefined,
                    pendingRecipe: undefined, recipe: editor.recipe && { ...editor.recipe, expressions: image.expression_names },
                    adjusting: undefined, draft: undefined, suggestedCells: undefined, guides: true, zoom: false })
                setJustSaved(true)
                requestAnimationFrame(() => canvas.current?.scrollIntoView?.({ block: 'start' }))
                return
            }
            onSaved(t(makeCover ? 'charaStudio.coverSaved' : destination === 'primary' ? 'charaStudio.referenceSaved' : 'charaStudio.imageSaved'))
        }
    }
    const remove = async () => {
        if (saved && await visual.write(withoutImage(library, saved.asset_id))) onSaved(t('charaStudio.inGallery'))
    }
    const cover = !!current && current.asset_id === coverId
    const linked = current && entries.some(item => item.asset_id === current.asset_id)
    const wholeSheet = !panel && multiple && !!proposal
    const restoreVersion = multiple && linked && current.asset_id !== sheets[0]?.asset_id
    const showActions = current && multiple && !panel && !studio.readOnly
    const initialRecipe: SheetRecipe = editor.pendingRecipe ?? editor.recipe ?? {
        reference: candidate?.references?.find(input => input.usage === 'identity')?.asset_id,
        ratio: slot.columns > slot.rows ? '16:9' : '3:4',
        direction: facial ? '' : slot.direction, style: candidate?.references?.find(input => input.usage === 'style')?.asset_id ?? '',
        expressions: current?.expression_names,
    }
    const canSave = current && !disabled && !stale && !failed && !sheet.draft && !sheet.adjusting
    const versionActions = current && !studio.readOnly && <div className={cx('space-y-2 border-t border-line pt-3', !multiple && 'mt-auto')}>
        {proposal && panel && previousNames && <Field label={t('charaStudio.nextExpressionName', { n: panel })}>
            <Input value={proposal.expressionName ?? ''} placeholder={previousNames[panel - 1]} disabled={disabled || stale}
                onChange={e => patch({ proposal: { ...proposal, expressionName: e.target.value } })} />
        </Field>}
        <Field label={t('charaStudio.versionName')}><Input value={label} disabled={disabled} onChange={e => patch({ label: e.target.value })} /></Field>
        {(!multiple || !linked || label !== (current.label || slot.label)) && !restoreVersion &&
            <Button full variant={reviewing || wholeSheet ? 'secondary' : 'primary'}
                iconLeft={<Icon icon={Check} />} disabled={!canSave} onClick={() => void apply('link')}>
                {panel ? t(slot.kind === 'poses' ? 'charaStudio.applyPose' : slot.kind === 'expressions' ? 'charaStudio.applyGesture' : 'charaStudio.applyPanel', { n: panel })
                    : t(reviewing || wholeSheet ? 'charaStudio.noPositions' : 'charaStudio.saveImage')}
            </Button>}
    </div>
    const more = <>
        {!proposal && source && !sheet.draft && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => props.onLeave(fromText)}
            iconLeft={<Icon icon={Plus} size={16} />}>{t(isSheet ? 'charaStudio.newSheet' : 'charaStudio.fromText')}</Button>}
        <button type="button" onClick={props.onReference} disabled={locked || !!proposal}
            className="flex w-full items-center gap-3 rounded-md border border-line bg-ink-900 p-3 text-left">
            <Icon icon={MessageSquare} size={17} className="text-ember-400" />
            <span className="min-w-0 flex-1 text-label">{t('charaStudio.reference')}
                <span className="block truncate text-caption text-parchment-300">{!identityId ? t('charaStudio.noReference')
                    : identityId === library.primary_asset_id ? identityName : t('charaStudio.labels.auto', { name: identityName })}</span>
            </span><Icon icon={ChevronRight} size={15} />
        </button>
        {current && !studio.readOnly && <div className="space-y-2">
            {!panel && !multiple && <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" className="flex-1" disabled={!canSave || library.primary_asset_id === current.asset_id}
                    iconLeft={<Icon icon={Bookmark} size={15} />} onClick={() => void apply('primary')}>
                    {t(library.primary_asset_id === current.asset_id ? 'charaStudio.primary' : 'charaStudio.makePrimary')}
                </Button>
                <Button size="sm" variant="secondary" className="flex-1" disabled={!canSave || cover} onClick={() => void apply('cover')}>
                    {t(cover ? 'charaStudio.currentCover' : 'charaStudio.makeCover')}
                </Button>
            </div>}
            {!proposal && cover && <Button variant="ghost" size="sm" disabled={disabled} onClick={async () => {
                if (await visual.write(library, null)) onSaved(t('charaStudio.inGallery'))
            }}>{t('charaStudio.removeCover')}</Button>}
            {!proposal && linked && (removing ? <div className="space-y-2">
                <p className="text-label">{t('charaStudio.removeHelp')}</p>
                <Button variant="danger" size="sm" disabled={disabled} onClick={() => void remove()}>{t('charaStudio.remove')}</Button>
                <Button variant="ghost" size="sm" onClick={() => setRemoving(false)}>{t('charaStudio.cancel')}</Button>
            </div> : <Button variant="danger-ghost" iconLeft={<Icon icon={Trash2} size={15} />} size="sm"
                disabled={disabled} onClick={() => setRemoving(true)}>{t('charaStudio.remove')}</Button>)}
        </div>}
    </>
    const toolbar = proposal && source && <div className="flex min-w-0 items-center gap-0.5 rounded-lg border border-line bg-ink-900 p-1">
        {(['original', 'compare', 'proposal'] as const).map(key =>
            <Button key={key} size="sm" variant="ghost" className="px-2 aria-pressed:bg-ink-500 aria-pressed:text-parchment-50"
                aria-pressed={mode === key} onClick={() => patch({ mode: key })}>{t('charaStudio.' + (key === 'proposal' && !panel && !multiple ? 'edit' : key))}</Button>)}
    </div>
    const suggestions = slot.kind === 'expressions' ? gestures
        : slot.kind === 'body' || slot.kind === 'poses' || slot.kind === 'angles' ? ['front', 'profile', 'threeQuarter', 'rear']
            : ['costume', 'emotion', 'stance', 'view', 'placeScene']
    const preview = <div ref={canvas} {...zone.handlers} className={cx('studio-canvas @container/canvas flex min-w-0 scroll-mt-16 lg:scroll-mt-0 flex-1 flex-col gap-4 p-3 sm:p-5 lg:overflow-y-auto',
        zone.role && 'outline-2 -outline-offset-8 outline-dashed', zone.role && (zone.over ? 'outline-ember-400' : 'outline-ember-500/50'),
        expanded && 'fixed inset-0 z-40 h-dvh')} onKeyDown={event => {
            if (event.key === 'Escape' && !event.defaultPrevented) setExpanded(false)
        }}>
        {/* Zero height, so the notice floats over the canvas without moving the image under the pointer. */}
        {dropHint && <div className="pointer-events-none sticky top-0 z-[2] -mb-4 flex h-0 justify-center">
            <p role={zone.uploading ? 'status' : undefined} aria-hidden={zone.uploading ? undefined : true}
                className={cx('flex h-10 items-center gap-2 rounded-md border px-3 text-label font-semibold',
                    zone.over || zone.uploading ? 'border-ember-400 bg-ink-900 text-ember-300 shadow-glow-ember' : 'border-line-strong bg-ink-900 text-parchment-100')}>
                <Icon icon={zone.uploading ? Upload : ImageDown} size={16} className={cx(zone.uploading && 'animate-pulse')} />{dropHint}
            </p>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2">
            {toolbar || <Eyebrow tone="ember">{studio.name || t('charaStudio.unsaved')} · {slot.label}</Eyebrow>}
            <IconButton label={t(expanded ? 'charaStudio.shrink' : 'charaStudio.expand')} className="ml-auto"
                onClick={() => setExpanded(!expanded)}><Icon icon={expanded ? Minimize2 : Maximize2} /></IconButton>
        </div>
        {showActions && <SheetActions slot={slot} assetId={current.asset_id} versions={sheets}
            selected={gridReady && !proposal ? sheet.selected : undefined}
            disabled={disabled || !!sheet.draft} canEdit={!failed && (!stale || !slot.id)}
            onRepeat={() => setRegenerating(true)} onEdit={editFigure} onGallery={onGallery} onHistory={props.onHistory} onSource={props.onSource} />}
        <div className="my-auto w-full min-w-0" key={previewRequest.attempt}>
            {showGrid && source ? <SheetBoard id={source.asset_id} kind={slot.kind} sheet={sheet} annotations={!reviewing}
                disabled={disabled || failed} readOnly={studio.readOnly} onError={() => setFailed(true)} onRetry={reloadPreview} />
                : source || proposal ? <ImageCanvas key={[source?.asset_id, proposal?.id, mode].join('/')} before={source?.asset_id} after={proposal?.id} mode={mode} crop={candidate?.cell}
                    label={slot.label} onError={() => setFailed(true)} onRetry={reloadPreview} />
                    : guided ? <ReferenceGuide slot={slot} support={support} disabled={disabled}
                        onReference={onPickIdentity} onSheet={onGallery} onHistory={props.onHistory} />
                    : <button type="button" className="relative mx-auto flex min-h-60 w-full max-w-md flex-col items-center justify-center gap-4 overflow-hidden rounded-xl border border-dashed border-line-strong bg-ink-800/80 text-parchment-200 hover:border-ember-500 lg:aspect-[4/3]"
                        disabled={disabled} onClick={onGallery}>
                        <TemplateImage kind={slot.kind} />
                        <span className="relative mt-32 flex items-center gap-2 text-label"><Icon icon={ImagePlus} />{t('charaStudio.chooseSource')}</span>
                    </button>}
            {droppedAs && <div role="status" className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-label text-parchment-200">
                <span className="flex items-center gap-2"><Icon icon={ImageDown} size={16} className="text-ember-300" />
                    {t(droppedAs === 'reference' ? 'charaStudio.drop.asReference' : multiple ? 'charaStudio.drop.asSheet' : 'charaStudio.drop.asOriginal')}
                </span>
                <Button size="sm" variant="secondary" disabled={locked}
                    onClick={() => props.onLeave(() => reuse(droppedAs === 'reference' ? 'source' : 'reference'))}>
                    {t(droppedAs === 'source' ? 'charaStudio.drop.toReference' : multiple ? 'charaStudio.drop.toSheet' : 'charaStudio.drop.toOriginal')}
                </Button>
            </div>}
        </div>
        {!showGrid && <p className="flex items-center justify-center gap-2 text-label text-parchment-300">
            <Icon icon={Layers} size={16} />{t(source ? 'charaStudio.kept' : 'charaStudio.noAuto')}
        </p>}
    </div>

    return <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <ImageRequestContext.Provider value={previewRequest.pool}>
            <EditorNavigation {...props} disabled={locked} />
            {preview}
        </ImageRequestContext.Provider>
        <aside ref={controls} tabIndex={-1} className="flex min-w-0 scroll-mt-16 flex-col gap-3 lg:scroll-mt-0 outline-none border-t border-line bg-ink-700 px-4 py-5 sm:px-6 lg:w-[35%] lg:min-w-80 lg:max-w-lg lg:overflow-y-auto lg:border-t-0 lg:border-l">
            {restoreVersion && !proposal && !studio.readOnly && <>
                <p className="text-label text-parchment-200">{t('charaStudio.reviewOlder', { label: current.label || slot.label })}</p>
                <Button variant="secondary" full iconLeft={<Icon icon={Check} />} disabled={!canSave}
                    onClick={() => void apply('link')}>{t('charaStudio.useVersion')}</Button>
            </>}
            {showGrid && facial && gridReady && !reviewing ? <div className="flex flex-wrap items-center justify-between gap-2">
                <Eyebrow tone="ember">{t('charaStudio.editOneFace')}</Eyebrow>
                <Button variant="ghost" size="sm" className="lg:hidden!" onClick={() => canvas.current?.scrollIntoView?.({ block: 'start' })}>
                    {t('charaStudio.lookAtFaces')}
                </Button>
            </div> : <div>
                <Eyebrow tone="ember">{t(proposal ? 'charaStudio.proposal' : source ? 'charaStudio.newVersion' : 'charaStudio.templates')}</Eyebrow>
                <h2 className="mt-1 font-display text-h2 font-semibold">
                    {proposal ? slot.label : t(recreate ? 'charaStudio.assistant.regenerateImage'
                        : source ? 'charaStudio.editImage' : 'charaStudio.createImage', { label: slot.label })}
                </h2>
            </div>}
            {justSaved && showGrid && <p role="status" className="text-label text-verdant-300">
                {t(facial ? 'charaStudio.setSaved' : 'charaStudio.imageSaved')}
            </p>}
            {source && !showGrid && !multiple && <button type="button" disabled={disabled || !!proposal} onClick={onGallery}
                className="flex items-center gap-3 text-left text-body">
                <AuthenticatedImage src={resourceUrl(source)} alt="" className="h-14 w-12 rounded-sm object-contain" />
                <span className="min-w-0 flex-1"><span className="block text-caption text-parchment-200">{t('charaStudio.original')}</span>
                    <span className="block truncate">{source.label || slot.label}</span></span>
                <Icon icon={Images} size={17} />
            </button>}
            {showGrid && source && <ImageRequestContext.Provider key={previewRequest.attempt} value={previewRequest.pool}>
                <SheetControls image={source} slot={slot} sheet={sheet} disabled={disabled || failed} onSave={saveSheet} />
            </ImageRequestContext.Provider>}
            {stale && <Callout tone="warning" role="alert">
                {t('charaStudio.stale')}
                {proposal && !panel && !slot.id && <Button className="mt-2" variant="secondary" size="sm"
                    disabled={disabled || failed} onClick={openSeparately}>{t('charaStudio.reopenAsOriginal')}</Button>}
            </Callout>}
            {proposal ? <>
                {panel && <p className="text-label text-parchment-200">{t(facial ? 'charaStudio.faceEditPreview' : 'charaStudio.only', { n: panel })}</p>}
                {wholeSheet && editor.previous && <p className="text-label text-parchment-200">{t('charaStudio.regenCompare')}</p>}
                <div className="flex flex-wrap gap-2">
                    {wholeSheet && <Button variant="primary" full disabled={disabled || stale || failed} onClick={reviewSheet}>
                        {t('charaStudio.reviewGrid')}
                    </Button>}
                    {editor.previous ? <Button variant="secondary" full onClick={revise}>{t('charaStudio.returnToSet')}</Button> : <>
                        <Button variant="secondary" size="sm" onClick={revise}>{t('charaStudio.adjust')}</Button>
                        <Button variant="ghost" size="sm" onClick={() => { revise(); setText(source ? '' : slot.direction) }}>{t('charaStudio.discard')}</Button>
                    </>}
                </div>
            </> : !reviewing && !sheet.draft && <>
                <div className="flex flex-wrap gap-2">
                    {suggestions.map(key => <Button key={key} size="sm" variant="secondary" disabled={disabled}
                        onClick={() => setText(t('charaStudio.' + key + 'Prompt'))}>{t('charaStudio.' + key)}</Button>)}
                </div>
                <Field label={editingFace ? t('charaStudio.editFaceField', { n: sheet.position })
                    : t(source ? 'charaStudio.changePrompt' : 'charaStudio.art')}>
                    <Textarea rows={editingFace ? 2 : 4} disabled={disabled} value={text} placeholder={t(slot.kind === 'expressions' ? 'charaStudio.expressionDetails' : 'charaStudio.details')}
                        onChange={event => setText(event.target.value)} onKeyDown={event => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault()
                                if (text.trim() || !editingFace) button.current?.click()
                            }
                        }} />
                </Field>
                {badPosition && <Callout role="alert" tone="warning">
                    {t(gridReady ? 'charaStudio.invalidPosition' : 'charaStudio.noSheet', { n: source?.cells?.length ?? 0 })}
                </Callout>}
                {ambiguous && <Callout role="alert" tone="warning">
                    {t('charaStudio.ambiguous', { n: sheet.position, other: target.position })}
                    <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => sheet.choose(target.position)}>{t('charaStudio.useNumber', { n: target.position })}</Button>
                        <Button size="sm" variant="secondary" onClick={() => setText(text.split(target.phrase).join(
                            target.phrase.replace(/\d+$/, String(sheet.position))))}>{t('charaStudio.useNumber', { n: sheet.position })}</Button>
                    </div>
                </Callout>}
                {!position && (options.length > 1 || facialSheet) && <Field label={t('charaStudio.identityRef')}>
                    <div className="flex min-w-0 items-center gap-2">
                        {!guided && support && <AuthenticatedImage src={ownedImageUrl(support)} alt=""
                            className="size-11 shrink-0 rounded-md bg-ink-900 object-contain" />}
                        <div className="min-w-0 flex-1"><Select size="sm" value={support} disabled={disabled}
                            aria-label={t('charaStudio.identityRef')} options={options} onChange={id => patch({ support: id })} /></div>
                        <IconButton label={t('charaStudio.pickIdentity')} disabled={disabled} onClick={onPickIdentity}>
                            <Icon icon={Images} size={18} />
                        </IconButton>
                    </div>
                </Field>}
                <StudioGenerate previewAttempt={previewRequest.attempt} retry={editor.retry} setRetry={retry => patch({ retry })} studio={studio} buttonRef={button} profile={profile} ratio={ratio} request={request}
                    actionLabel={editingFace ? t(text.trim() ? 'charaStudio.changeOneFace' : 'charaStudio.redrawOneFace', { n: sheet.position }) : undefined}
                    instruction={editingFace && !text.trim() ? t('charaStudio.redrawFaceInstruction') : text} disabled={!!(disabled || failed || badPosition || ambiguous ||
                        source && !editingFace && !text.trim() && !request.markers?.length)} onBusy={next => { setBusy(next); onBusy(next) }}
                    onComplete={complete} onName={props.onIdentity} />
                <details>
                    <summary className="cursor-pointer text-label text-parchment-200">{t('charaStudio.settings')} · {ratio}</summary>
                    <div className="mt-3 space-y-3">
                        {position && options.length > 1 && <Field label={t('charaStudio.portraitForEdit')}>
                            <div className="flex items-center gap-2">
                                <div className="min-w-0 flex-1"><Select size="sm" value={support} disabled={disabled}
                                    aria-label={t('charaStudio.portraitForEdit')} options={options} onChange={id => patch({ support: id })} /></div>
                                <IconButton label={t('charaStudio.pickIdentity')} disabled={disabled} onClick={onPickIdentity}>
                                    <Icon icon={Images} size={18} />
                                </IconButton>
                            </div>
                        </Field>}
                        <Field label={t('charaStudio.format')}>
                            <Select size="sm" value={ratio} disabled={disabled}
                                options={['3:4', '16:9', '1:1'].map(value => ({ value, label: value }))} onChange={v => patch({ ratio: v as Ratio })} />
                        </Field>
                        {options.length > 1 && <Field label={t('charaStudio.style')}>
                            <Select size="sm" value={style} disabled={disabled} options={options} onChange={v => patch({ style: v })} />
                        </Field>}
                        {gridReady && <p className="text-caption text-parchment-200">{t(canUseInputs(profile.selected, 'markup')
                            ? 'charaStudio.markup' : 'charaStudio.coordinates')}</p>}
                    </div>
                </details>
                {editingFace && <Button variant="ghost" size="sm" disabled={disabled} onClick={() => sheet.setAdjusting(sheet.cells)}>
                    {t('charaStudio.adjustCells')}
                </Button>}
            </>}
            {!proposal && editor.previous && !linked && <Button variant="secondary" onClick={revise}>{t('charaStudio.returnToSet')}</Button>}
            {multiple ? <>
                {!linked && versionActions}
                {!panel && !sheet.draft && <details className="border-t border-line pt-3">
                    <summary className="cursor-pointer text-label font-semibold text-parchment-200">{t('charaStudio.setOptions')}</summary>
                    <div className="mt-3 space-y-3">
                        {linked && versionActions}
                        {more}
                    </div>
                </details>}
            </> : <>
                {versionActions}
                {more}
            </>}
            {!multiple && entries.filter(item => belongsTo(item, slot) && item.asset_id !== source?.asset_id).length > 0 && <div>
                <Eyebrow tone="muted">{t('charaStudio.versions')}</Eyebrow>
                <div className="mt-2 flex flex-wrap gap-2">
                    {entries.filter(item => belongsTo(item, slot) && item.asset_id !== source?.asset_id).map(item =>
                        <button key={item.asset_id} type="button" disabled={locked} onClick={() => props.onSource(item)}>
                            <AuthenticatedImage src={resourceUrl(item)} alt={item.label || slot.label} className="size-16 rounded-sm object-contain" />
                        </button>)}
                </div>
            </div>}
        </aside>
        {regenerating && current && <SheetRegenerateDialog studio={studio} profile={profile} slot={slot}
            image={current} portrait={suggested} initial={initialRecipe} onChange={pendingRecipe => patch({ pendingRecipe })}
            onClose={() => setRegenerating(false)} onName={props.onIdentity} onComplete={replaceSheet}
            onBusy={next => { setBusy(next); onBusy(next) }} />}
    </div>
}
