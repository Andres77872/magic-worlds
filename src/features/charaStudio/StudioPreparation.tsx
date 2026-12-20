import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Images, Layers, Pencil, Plus, RefreshCw } from 'lucide-react'
import { OwnedImagePickerDrawer } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import { AuthenticatedImage, Button, Callout, Eyebrow, Field, Icon, Input, Select, Textarea, cx } from '@/ui/primitives'
import { STUDIO_OPERATIONS, VISUAL_KINDS, type StudioOperation, type VisualSuggestion } from '@/shared/types/characterVisual.types'
import { slotKey, type EditorTarget } from './editorDraft'
import { ImageCrop } from './ImageCanvas'
import { assetFromUrl, belongsTo, figureNumberKey, namedPositions, preset, resource, resourcesOf, resourceUrl, type StudioProps } from './studioModel'

interface Props {
    studio: StudioProps
    idea: VisualSuggestion
    onManage: () => void
    onPrepare: (target: EditorTarget, suggestion: VisualSuggestion) => void
    onDirty: (modified: boolean) => void
}

const icons = { create: Plus, edit: Pencil, regenerate: RefreshCw, manage: Layers }

/** A chat turn is only an idea. Resolve all file choices from the current, scoped library here. */
export function StudioPreparation({ studio, idea, onManage, onPrepare, onDirty }: Props) {
    const { t } = useTranslation()
    const { visual, readOnly } = studio
    const { library, api, workspaceId } = visual
    const images = resourcesOf(library)
    const templates = [...VISUAL_KINDS.map(kind => preset(kind, t)), ...library.templates ?? []]
    const [key, setKey] = useState<string>(idea.kind)
    const [choice, setChoice] = useState<string>()
    const [picked, setPicked] = useState<string>()
    const [cropRatio, setCropRatio] = useState(1)
    const [gallery, setGallery] = useState(false)
    const [text, setText] = useState(idea.instruction)
    const [number, setNumber] = useState(idea.position?.toString() ?? '')
    const [action, setAction] = useState<StudioOperation | undefined>(idea.position != null ? 'edit' : idea.operation)
    const modified = text !== idea.instruction
    useEffect(() => {
        onDirty(modified)
        return () => onDirty(false)
    }, [modified, onDirty])
    const slot = templates.find(item => slotKey(item) === key)
    if (!slot) return <Callout role="alert">{t('charaStudio.stale')}</Callout>
    const versions = images.filter(item => belongsTo(item, slot))
    const cover = slot.kind === 'portrait' && !slot.id ? assetFromUrl(studio.cover) : undefined
    for (const extra of [cover, picked]) {
        if (extra && !versions.some(v => v.asset_id === extra)) versions.unshift(resource(extra, slot))
    }
    const id = choice ?? cover ?? versions[0]?.asset_id
    const source = versions.find(item => item.asset_id === id)
    const count = source?.cells?.length || slot.columns * slot.rows
    const sheet = count > 1 || !!source?.cells?.length
    const operation = action ?? (source && idea.instruction.trim() ? 'edit' : 'create')
    const needsOriginal = operation === 'edit' || operation === 'regenerate'
    const numbered = sheet && operation === 'edit'
    const position = numbered ? Number(number) : undefined
    const mentions = namedPositions(text)
    const mismatch = mentions.some(m => m.kind && m.kind !== slot.kind || m.position !== position)
    const badPosition = numbered && (!Number.isSafeInteger(position) || !position || position < 1 || position > count)
    const crop = position && !badPosition ? source?.cells?.[position - 1] : undefined
    const disabled = !!(readOnly || studio.submitting || visual.loading || visual.saving || !visual.saved
        || visual.problem || studio.cardId && visual.staged)
    const submit = () => {
        if (disabled) return
        if (operation === 'manage') return onManage()
        if (needsOriginal && !source || mismatch || badPosition) return
        onPrepare({ slot, source: needsOriginal ? source : undefined }, {
            kind: slot.kind, operation, instruction: text.trim(), ...(position && { position }),
        })
    }
    const selectTemplate = (key: string) => {
        setKey(key)
        setChoice(undefined)
        setPicked(undefined)
        setNumber('')
    }
    const title = t('charaStudio.assistant.' + operation)
    return <div className="mx-auto w-full max-w-4xl space-y-4 p-4 sm:p-6">
        <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
                <Eyebrow tone="arcane">{t('charaStudio.assistant.review')}</Eyebrow>
                <span className="text-caption text-parchment-300">· {t(studio.persona ? 'charaStudio.assistant.persona' : 'charaStudio.assistant.character')}</span>
            </div>
            <h2 className="font-display text-h2 font-semibold [overflow-wrap:anywhere]">{studio.name || t('charaStudio.unsaved')}</h2>
            <p className="text-label text-parchment-200">{t('charaStudio.assistant.help')}</p>
        </div>
        <div role="group" aria-label={t('charaStudio.assistant.operation')} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STUDIO_OPERATIONS.map(op => <Button key={op} variant="secondary" size="sm" aria-pressed={operation === op}
                className="min-h-11 whitespace-normal aria-pressed:border-ember-500 aria-pressed:bg-ember-500/10 aria-pressed:text-ember-300"
                iconLeft={<Icon icon={icons[op]} size={16} />} disabled={disabled} onClick={() => setAction(op)}>
                {t('charaStudio.assistant.' + op)}
            </Button>)}
        </div>
        {operation === 'manage' ? <p className="text-body text-parchment-200">{t('charaStudio.assistant.manageHelp')}</p> : <>
            <div className="flex items-start gap-3">
                <Field className="min-w-0 flex-1" label={t('charaStudio.assistant.template')}>
                    <Select value={key} options={templates.map(item => ({ value: slotKey(item), label: item.label }))}
                        disabled={disabled} onChange={selectTemplate} />
                </Field>
                {numbered && <Field className="w-32 sm:w-40" label={t('charaStudio.assistant.position', { count })}>
                    <Input type="number" min={1} max={count} step={1} disabled={disabled} value={number}
                        onChange={e => setNumber(e.target.value)} />
                </Field>}
            </div>
            {needsOriginal && <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Eyebrow tone="muted">{t('charaStudio.original')}</Eyebrow>
                    <Button variant="secondary" size="sm" disabled={disabled || !api || !workspaceId} onClick={() => setGallery(true)}
                        iconLeft={<Icon icon={Images} size={16} />}>{t('charaStudio.gallery')}</Button>
                </div>
                {source ? <>
                    <div className={cx('studio-canvas grid min-w-0 gap-2 rounded-lg border border-line p-2',
                        crop && 'grid-cols-[2fr_1fr]')}>
                        <AuthenticatedImage src={resourceUrl(source)} alt={source.label || slot.label}
                            className="h-32 w-full min-w-0 rounded-md object-contain sm:h-44" />
                        {crop && <figure className="flex min-w-0 flex-col items-center justify-center gap-1 border-l border-line pl-2">
                            <div className="flex h-24 w-full items-center justify-center sm:h-36">
                                <div style={{ aspectRatio: cropRatio }} className={cropRatio >= 1 ? 'w-full max-w-36' : 'h-full max-w-full'}>
                                    <ImageCrop id={source.asset_id} cell={crop} onRatio={setCropRatio}
                                        className="size-full rounded-md ring-2 ring-ember-400" />
                                </div>
                            </div>
                            <figcaption className="text-caption font-semibold text-ember-300">
                                {t('charaStudio.' + figureNumberKey(slot.kind), { n: position })}
                            </figcaption>
                        </figure>}
                    </div>
                    {versions.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">
                        {versions.map((item, i, all) =>
                            <button key={item.asset_id} type="button" aria-pressed={item.asset_id === id} disabled={disabled}
                                onClick={() => setChoice(item.asset_id)}
                                className={cx('flex w-44 shrink-0 items-center gap-2 rounded-lg border border-line bg-ink-700 p-2 text-label text-parchment-200',
                                    'hover:border-ember-400 aria-pressed:border-ember-500 aria-pressed:text-ember-300')}>
                                <AuthenticatedImage src={resourceUrl(item)} alt="" className="size-10 shrink-0 rounded-sm bg-ink-900 object-contain" />
                                <span className="block truncate">{item.asset_id === cover ? t('charaStudio.currentCover') : item.label || slot.label} · {all.length - i}</span>
                            </button>)}
                    </div>}
                </> : <Callout tone="warning">{t('charaStudio.assistant.missingOriginal')}</Callout>}
                {sheet && operation === 'regenerate' && <p role="status" className="text-label text-ember-300">
                    {t('charaStudio.assistant.whole', { count })}
                </p>}
            </section>}
            <Field label={t('charaStudio.art')}>
                <Textarea rows={3} disabled={disabled} value={text} placeholder={t('charaStudio.details')} onChange={e => setText(e.target.value)} />
            </Field>
            {(mismatch || badPosition && !!number) && <Callout tone="warning" role="alert">{t('charaStudio.assistant.checkPosition')}</Callout>}
        </>}
        <div className="flex flex-wrap items-center justify-end gap-3">
            {operation !== 'manage' && <Button variant="ghost" onClick={onManage}>{t('charaStudio.sheet')}</Button>}
            <Button iconRight={<Icon icon={ArrowRight} size={16} />} disabled={disabled || operation !== 'manage' &&
                (needsOriginal && !source || mismatch || badPosition)} onClick={submit}>
                {operation === 'manage' ? t('charaStudio.sheet') : t('charaStudio.assistant.continue', { action: title })}
            </Button>
        </div>
        {gallery && workspaceId && api && <OwnedImagePickerDrawer open purpose="studio" api={api} workspaceId={workspaceId}
            sessionKey={studio.cardId ?? 'new'} initialAssetId={id} onClose={() => setGallery(false)}
            onChoose={id => { setPicked(id); setChoice(id) }} readOnly={disabled} />}
    </div>
}
