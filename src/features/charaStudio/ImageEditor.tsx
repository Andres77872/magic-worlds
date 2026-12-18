import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bookmark, Check, ChevronRight, ImagePlus, Images, Layers, Maximize2, MessageSquare, Minimize2, Plus, Trash2 } from 'lucide-react'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, IconButton, Input, Select, Textarea, cx } from '@/ui/primitives'
import type { StudioCandidate, StudioRequest, VisualResource } from '@/shared'
import { ownedImageUrl } from '@/shared/imageAssets'
import { EditorNavigation, type NavigationProps } from './EditorNavigation'
import { ImageCanvas, type PreviewMode } from './ImageCanvas'
import { SheetBoard } from './SheetBoard'
import { SheetControls } from './SheetControls'
import { StudioGenerate, type StudioProfile } from './StudioGenerate'
import { TemplateImage } from './VisualSheet'
import { useSheet } from './useSheet'
import { assetFromUrl, belongsTo, namedPositions, resourcesOf, resource, resourceUrl, sameCell, withImage,
    withoutImage, type Destination, type Ratio } from './studioModel'

interface Proposal { id: string; candidate: StudioCandidate }
interface Props extends NavigationProps {
    profile: StudioProfile
    source?: VisualResource
    recovered?: Proposal
    onBusy: (busy: boolean) => void
    onUnfinished: (value: boolean) => void
    onLeave: (next: () => void) => void
    onIdentity: () => void
    onReference: () => void
    onSource: (image: VisualResource) => void
    onSaved: (notice: string) => void
}

export function ImageEditor(props: Props) {
    const { studio, slot, profile, recovered, onSaved, onGallery, onBusy, onUnfinished } = props
    const { visual, suggestion, onDirty } = studio
    const { t } = useTranslation()
    const { library } = visual
    const entries = resourcesOf(library)
    const primary = entries.find(item => item.asset_id === library.primary_asset_id)
    const coverId = assetFromUrl(studio.cover)
    const base = props.source
    const [input, setInput] = useState(base)
    const [proposal, setProposal] = useState(recovered)
    const [mode, setMode] = useState<PreviewMode>(recovered ? base ? 'compare' : 'proposal' : 'original')
    const [expanded, setExpanded] = useState(false)
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState(false)
    const [removing, setRemoving] = useState(false)
    const [text, setText] = useState(suggestion?.instruction ?? (base ? '' : slot.direction))
    const [label, setLabel] = useState(base?.label || slot.label)
    const [support, setSupport] = useState(() => !base && slot.kind !== 'portrait'
        ? primary?.asset_id ?? coverId ?? entries.find(item => item.kind === 'portrait')?.asset_id ?? '' : '')
    const [style, setStyle] = useState('')
    const [ratio, setRatio] = useState<Ratio>(() => base?.cells?.length ? slot.kind === 'expressions' ? '1:1' : '3:4'
        : slot.columns > slot.rows || slot.kind === 'scene' ? '16:9' : '3:4')
    const button = useRef<HTMLButtonElement>(null)
    const saved = entries.find(item => item.asset_id === input?.asset_id)
    const source = saved ?? input
    const isSheet = !!source && (!!source.cells?.length || slot.columns * slot.rows > 1)
    const gridReady = isSheet && !!source?.cells?.length
    const requested = namedPositions(text)
    const target = requested[0]
    const sheet = useSheet(slot, source, suggestion?.position, target?.position)
    const showGrid = isSheet && !proposal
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
    const choices = entries.filter(r => !r.cells?.length && r.asset_id !== source?.asset_id)
    const options = [{ value: '', label: t('charaStudio.none') },
        ...(coverId && coverId !== source?.asset_id && !choices.some(r => r.asset_id === coverId)
            ? [{ value: coverId, label: t('charaStudio.currentCover') }] : []),
        ...choices.map((item, index) => ({ value: item.asset_id, label: (item.label || t('charaStudio.' + item.kind)) + ' · ' + (choices.length - index) }))]
    const request: StudioRequest = {
        kind: slot.kind, destination: 'candidate', template_id: slot.id, columns: slot.columns, rows: slot.rows,
        mode: source ? 'edit' : 'create', source_asset_id: source?.asset_id,
        expected_visual_revision: studio.cardId ? visual.saved?.revision : undefined,
        ...(position && cell ? { position, cell, markers: sheet.markers.filter(m => m.position === position) } : {}),
        references: [...(support ? [{ asset_id: support, usage: 'identity' as const }] : []),
            ...(style ? [{ asset_id: style, usage: 'style' as const }] : [])],
    }
    const unfinished = !!sheet.draft || !!sheet.adjusting || !proposal && (
        !!text && text !== slot.direction || label !== (base?.label || slot.label))
    const dirty = unfinished || !!proposal || !!source && !saved && source.asset_id !== coverId
    useEffect(() => {
        onDirty(dirty)
        onUnfinished(unfinished)
        return () => { onDirty(false); onUnfinished(false) }
    }, [dirty, unfinished, onDirty, onUnfinished])

    const complete = (id: string, spec: StudioRequest) => {
        setProposal({ id, candidate: spec })
        setMode(spec.source_asset_id ? 'compare' : 'proposal')
    }
    const revise = () => {
        setProposal(undefined)
        setMode('original')
        setFailed(false)
    }
    const fromText = () => {
        revise()
        setInput(undefined)
        setLabel(slot.label)
        setSupport('')
        setStyle('')
        setText(slot.direction)
        sheet.setAdjusting(undefined)
        sheet.setDraft(undefined)
        sheet.reset()
        setRatio(slot.columns > slot.rows || slot.kind === 'scene' ? '16:9' : '3:4')
    }
    const saveSheet = async (image: VisualResource) => {
        if (disabled) return false
        return visual.write(withImage(library, { ...image, label: label.trim() || slot.label }))
    }
    const current = proposal ? resource(proposal.id, slot) : source
    const apply = async (destination: Destination) => {
        if (!current || disabled || stale) return
        const image = { ...current, label: label.trim() || slot.label }
        if (proposal && saved && saved.asset_id !== image.asset_id) {
            image.parent_asset_id = saved.asset_id
            if (panel) {
                image.cells = saved.cells
                image.markers = saved.markers?.filter(m => m.position !== panel)
            }
        }
        const makeCover = destination === 'cover'
        const changed = makeCover ? library : withImage(library, image, destination === 'primary')
        if (await visual.write(changed, makeCover ? ownedImageUrl(image.asset_id) : undefined)) {
            onSaved(t(makeCover ? 'charaStudio.coverSaved' : destination === 'primary' ? 'charaStudio.referenceSaved' : 'charaStudio.imageSaved'))
        }
    }
    const remove = async () => {
        if (saved && await visual.write(withoutImage(library, saved.asset_id))) onSaved(t('charaStudio.inGallery'))
    }
    const cover = !!current && current.asset_id === coverId
    const linked = current && entries.some(item => item.asset_id === current.asset_id)
    const canSave = current && !disabled && !stale && !failed && !sheet.draft && !sheet.adjusting
    const toolbar = proposal && source && <div className="flex min-w-0 items-center gap-0.5 rounded-lg border border-line bg-ink-900 p-1">
        {(['original', 'compare', 'proposal'] as const).map(key =>
            <Button key={key} size="sm" variant="ghost" className="px-2 aria-pressed:bg-ink-500 aria-pressed:text-parchment-50"
                aria-pressed={mode === key} onClick={() => setMode(key)}>{t('charaStudio.' + (key === 'proposal' && !panel ? 'edit' : key))}</Button>)}
    </div>
    const suggestions = slot.kind === 'expressions' ? ['smile', 'surprise', 'calm']
        : slot.kind === 'body' || slot.kind === 'poses' || slot.kind === 'angles' ? ['front', 'profile', 'threeQuarter', 'rear']
            : ['costume', 'emotion', 'stance', 'view', 'placeScene']
    const preview = <div className={cx('studio-canvas flex min-w-0 flex-1 flex-col gap-4 p-3 sm:p-5 lg:overflow-y-auto',
        expanded && 'fixed inset-0 z-40 h-dvh')} onKeyDown={event => {
            if (event.key === 'Escape' && !event.defaultPrevented) setExpanded(false)
        }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
            {toolbar || <Eyebrow tone="ember">{studio.name || t('charaStudio.unsaved')} · {slot.label}</Eyebrow>}
            <IconButton label={t(expanded ? 'charaStudio.shrink' : 'charaStudio.expand')} className="ml-auto"
                onClick={() => setExpanded(!expanded)}><Icon icon={expanded ? Minimize2 : Maximize2} /></IconButton>
        </div>
        <div className="my-auto w-full min-w-0">
            {showGrid && source ? <SheetBoard id={source.asset_id} kind={slot.kind} sheet={sheet} annotations={!reviewing}
                disabled={disabled} onError={() => setFailed(true)} />
                : source || proposal ? <ImageCanvas before={source?.asset_id} after={proposal?.id} mode={mode} crop={candidate?.cell}
                    label={slot.label} onError={() => setFailed(true)} />
                    : <button type="button" className="relative mx-auto flex min-h-60 w-full max-w-md flex-col items-center justify-center gap-4 overflow-hidden rounded-xl border border-dashed border-line-strong bg-ink-800/80 text-parchment-200 hover:border-ember-500 lg:aspect-[4/3]"
                        disabled={disabled} onClick={onGallery}>
                        <TemplateImage kind={slot.kind} />
                        <span className="relative mt-32 flex items-center gap-2 text-label"><Icon icon={ImagePlus} />{t('charaStudio.chooseSource')}</span>
                    </button>}
        </div>
        {failed && <Callout role="alert" tone="warning">{t('chatImages.visual.previewFailed')}</Callout>}
        <p className="flex items-center justify-center gap-2 text-label text-parchment-300">
            <Icon icon={Layers} size={16} />{t(source ? 'charaStudio.kept' : 'charaStudio.noAuto')}
        </p>
    </div>

    return <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row">
        <EditorNavigation {...props} disabled={locked} />
        {preview}
        <aside className="flex min-w-0 flex-col gap-4 border-t border-line bg-ink-700 px-4 py-5 sm:px-6 lg:w-[35%] lg:min-w-80 lg:max-w-lg lg:overflow-y-auto lg:border-t-0 lg:border-l">
            <div>
                <Eyebrow tone="ember">{t(proposal ? 'charaStudio.proposal' : source ? 'charaStudio.newVersion' : 'charaStudio.templates')}</Eyebrow>
                <h2 className="mt-1 font-display text-h2 font-semibold">
                    {t(source ? 'charaStudio.editImage' : 'charaStudio.createImage', { label: slot.label })}
                </h2>
            </div>
            {source && !showGrid && <button type="button" disabled={disabled || !!proposal} onClick={onGallery}
                className="flex items-center gap-3 text-left text-body">
                <AuthenticatedImage src={resourceUrl(source)} alt="" className="h-14 w-12 rounded-sm object-contain" />
                <span className="min-w-0 flex-1"><span className="block text-caption text-parchment-200">{t('charaStudio.original')}</span>
                    <span className="block truncate">{source.label || slot.label}</span></span>
                <Icon icon={Images} size={17} />
            </button>}
            {showGrid && source && <SheetControls image={source} slot={slot} sheet={sheet} disabled={disabled} onSave={saveSheet} />}
            {stale && <Callout tone="warning" role="alert">{t('charaStudio.stale')}</Callout>}
            {proposal ? <>
                {panel && <p className="text-label text-parchment-200">{t('charaStudio.only', { n: panel })}</p>}
                <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" onClick={revise}>{t('charaStudio.adjust')}</Button>
                    <Button variant="ghost" size="sm" onClick={() => { revise(); setText(source ? '' : slot.direction) }}>{t('charaStudio.discard')}</Button>
                    {!panel && slot.rows * slot.columns > 1 &&
                        <Button variant="secondary" size="sm" disabled={disabled || stale} onClick={() => {
                            setInput(resource(proposal.id, slot)); setText(''); revise()
                        }}>{t('charaStudio.reviewGrid')}</Button>}
                </div>
            </> : !reviewing && !sheet.draft && <>
                <div className="flex flex-wrap gap-2">
                    {suggestions.map(key => <Button key={key} size="sm" variant="secondary" disabled={disabled}
                        onClick={() => setText(t('charaStudio.' + key + 'Prompt'))}>{t('charaStudio.' + key)}</Button>)}
                </div>
                <Field label={t(source ? 'charaStudio.changePrompt' : 'charaStudio.art')}>
                    <Textarea rows={4} disabled={disabled} value={text} placeholder={t('charaStudio.details')}
                        onChange={event => setText(event.target.value)} onKeyDown={event => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault()
                                button.current?.click()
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
                {options.length > 1 && <Field label={t('charaStudio.identityRef')}>
                    <Select size="sm" value={support} disabled={disabled} options={options} onChange={setSupport} />
                </Field>}
                <details>
                    <summary className="cursor-pointer text-label text-parchment-200">{t('charaStudio.settings')} · {ratio}</summary>
                    <div className="mt-3 space-y-3">
                        <Field label={t('charaStudio.format')}>
                            <Select size="sm" value={ratio} disabled={disabled}
                                options={['3:4', '16:9', '1:1'].map(value => ({ value, label: value }))} onChange={v => setRatio(v as Ratio)} />
                        </Field>
                        {options.length > 1 && <Field label={t('charaStudio.style')}>
                            <Select size="sm" value={style} disabled={disabled} options={options} onChange={setStyle} />
                        </Field>}
                        {gridReady && <p className="text-caption text-parchment-200">{t(profile.selected?.supports_markup
                            ? 'charaStudio.markup' : 'charaStudio.coordinates')}</p>}
                    </div>
                </details>
                <StudioGenerate studio={studio} buttonRef={button} profile={profile} ratio={ratio} request={request}
                    instruction={text} disabled={!!(disabled || failed || badPosition || ambiguous ||
                        source && !text.trim() && !request.markers?.length)} onBusy={next => { setBusy(next); onBusy(next) }}
                    onComplete={complete} onName={props.onIdentity} />
            </>}
            {!proposal && source && !sheet.draft && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => props.onLeave(fromText)}
                iconLeft={<Icon icon={Plus} size={16} />}>{t(isSheet ? 'charaStudio.newSheet' : 'charaStudio.fromText')}</Button>}
            <button type="button" onClick={props.onReference} disabled={locked || !!proposal}
                className="flex items-center gap-3 rounded-md border border-line bg-ink-900 p-3 text-left">
                <Icon icon={MessageSquare} size={17} className="text-ember-400" />
                <span className="min-w-0 flex-1 text-label">{t('charaStudio.reference')}
                    <span className="block truncate text-caption text-parchment-300">{primary ? primary.label || t('charaStudio.' + primary.kind) : t('charaStudio.noReference')}</span>
                </span><Icon icon={ChevronRight} size={15} />
            </button>
            {current && !studio.readOnly && <div className="mt-auto space-y-2 border-t border-line pt-4">
                <Field label={t('charaStudio.versionName')}><Input value={label} disabled={disabled} onChange={e => setLabel(e.target.value)} /></Field>
                <Button full iconLeft={<Icon icon={Check} />} disabled={!canSave} onClick={() => void apply('link')}>
                    {panel ? t(slot.kind === 'poses' ? 'charaStudio.applyPose' : slot.kind === 'expressions' ? 'charaStudio.applyGesture' : 'charaStudio.applyPanel', { n: panel })
                        : t(reviewing ? 'charaStudio.noPositions' : 'charaStudio.saveImage')}
                </Button>
                {!panel && <div className="flex flex-wrap gap-2">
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
            {entries.filter(item => belongsTo(item, slot) && item.asset_id !== source?.asset_id).length > 0 && <div>
                <Eyebrow tone="muted">{t('charaStudio.versions')}</Eyebrow>
                <div className="mt-2 flex flex-wrap gap-2">
                    {entries.filter(item => belongsTo(item, slot) && item.asset_id !== source?.asset_id).map(item =>
                        <button key={item.asset_id} type="button" disabled={locked} onClick={() => props.onSource(item)}>
                            <AuthenticatedImage src={resourceUrl(item)} alt={item.label || slot.label} className="size-16 rounded-sm object-contain" />
                        </button>)}
                </div>
            </div>}
        </aside>
    </div>
}
