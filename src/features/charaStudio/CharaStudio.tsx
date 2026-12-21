import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Flame, MessageCircle, Moon, Redo2, Undo2, X } from 'lucide-react'
import { createImageRequestPool, ImageRequestContext } from '@/infrastructure/api/imageRequestPool'
import { ConfirmDialog } from '@/ui/components'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { ImageKeyDialog } from '@/features/imageProfiles/ImageKeyDialog'
import { useImageGenerationProfile } from '@/features/imageProfiles/useImageGenerationProfile'
import { OwnedImagePickerDrawer } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import { Button, Callout, Icon, IconButton, cx } from '@/ui/primitives'
import type { ImageJobPublic, VisualResource, VisualSuggestion } from '@/shared'
import { IMAGE_UPLOAD_MAX_BYTES } from '@/shared/imageAssets'
import { BASICS, EXTRA, assetFromUrl, belongsTo, preset, readsFaces, resource, resourcesOf, templateFor, type StudioProps, type Template } from './studioModel'
import { StudioDropContext, dropRole, readDrop, useImageDrag, type DropProblem } from './imageDrop'
import { inspectFaceFile } from './faceLayout'
import { StudioFooter, VisualSheet } from './VisualSheet'
import { IdentityDialog, ReferenceDialog, StudioHistory, TemplateDialog } from './StudioDialogs'
import { DraftDrawer } from './StudioImports'
import { ImageEditor } from './ImageEditor'
import { ScenePreview } from './ScenePreview'
import { StudioPreparation } from './StudioPreparation'
import { defaultIdentity, newDraft, nextSheetLabel, previewId, slotKey, unfinished, type Drafts,
    type EditorTarget as Target, type PatchDraft } from './editorDraft'
import './studio.css'

type Dialog = 'identity' | 'required' | 'gallery' | 'pickIdentity' | 'template' | 'reference' | 'history' | { draftId?: string }

export default function CharaStudio(studio: StudioProps) {
    // Retain the local session when the new character receives its first ID.
    // Switching existing characters or workspaces must release all previews.
    const [owner, setOwner] = useState({ id: studio.cardId, workspace: studio.visual.workspaceId, session: 0 })
    if (owner.id !== studio.cardId || owner.workspace !== studio.visual.workspaceId) {
        const created = !owner.id && !!studio.cardId && owner.workspace === studio.visual.workspaceId
        setOwner({ id: studio.cardId, workspace: studio.visual.workspaceId, session: owner.session + (created ? 0 : 1) })
    }
    return <StudioSession key={owner.session} {...studio} />
}

function StudioSession(studio: StudioProps) {
    const { t } = useTranslation()
    const { visual, guided, suggestion, onGuided, onSuggestion, readOnly, onDirty } = studio
    const profile = useImageGenerationProfile(!!visual.api, studio.imageChoice, visual.workspaceId)
    const [target, setTarget] = useState<Target>()
    const [scene, setScene] = useState(false)
    const [dialog, setDialog] = useState<Dialog>()
    const [busy, setBusy] = useState(false)
    const [preparationDirty, setPreparationDirty] = useState(false)
    const [imagePool] = useState(createImageRequestPool)
    const [drafts, setDrafts] = useState<Drafts>(() => new Map())
    const [exitAction, setExitAction] = useState<() => void>()
    const [visit, setVisit] = useState(0)
    const [notice, setNotice] = useState<string>()
    const { drag, over, hover } = useImageDrag()
    const [uploading, setUploading] = useState<{ key: string; preview?: string }>()
    const [dropProblem, setDropProblem] = useState<DropProblem>()
    const dropFlight = useRef<AbortController | null>(null)
    useEffect(() => () => dropFlight.current?.abort(), [])
    const header = useRef<HTMLHeadingElement>(null)
    const { library, workspaceId } = visual
    const images = resourcesOf(library)
    const savedDrafts = studio.cardId && !readOnly && visual.api ? visual.saved?.drafts ?? [] : []
    // A client can send a built-in scene or outfit without a user-defined template.
    const extra = EXTRA.filter(kind => [...images, ...savedDrafts].some(item => !item.template_id && item.kind === kind))
    const slots: Template[] = [...[...BASICS, ...extra].map(kind => preset(kind, t)), ...library.templates ?? []]
    const review = (image?: VisualResource) => setDialog({ draftId: image?.asset_id })
    const findTarget = (slot: Template, chosen?: VisualResource): Target => {
        if (chosen) return { slot, source: chosen }
        const coverId = slot.kind === 'portrait' && !slot.id && assetFromUrl(studio.cover)
        return { slot, source: coverId ? images.find(image => image.asset_id === coverId) ?? resource(coverId, slot)
            : images.find(image => belongsTo(image, slot)) }
    }
    const active = target
    const preparing = !!suggestion && !guided && !scene && !readOnly
    const editing = !!active && !guided && !scene
    const key = active && slotKey(active.slot)
    const kept = key ? drafts.get(key) : undefined
    const editor = !active ? undefined : kept ?? newDraft(active)
    const patch: PatchDraft = change => {
        if (!editor || !key) return
        setDrafts(current => {
            const latest = current.get(key)
            const base = !latest || latest === kept ? editor : latest
            return new Map(current).set(key, { ...base, ...change })
        })
    }
    const clear = (id: string | undefined) => setDrafts(current => {
        if (!id || !current.has(id)) return current
        const copy = new Map(current)
        copy.delete(id)
        return copy
    })
    const coverId = assetFromUrl(studio.cover)
    const hasLocalChanges = preparationDirty || [...drafts.values()].some(draft => unfinished(draft) || draft.proposal || draft.retry ||
        draft.source && draft.source.asset_id !== coverId && !images.some(image => image.asset_id === draft.source?.asset_id))
    const guardNavigation = studio.assistant?.onDirty
    // The dialog's close action must see the saved state as soon as the
    // successful write is visible, including a quick Escape after Apply.
    useLayoutEffect(() => {
        onDirty(hasLocalChanges)
        guardNavigation?.(hasLocalChanges || busy)
        return () => { onDirty(false); guardNavigation?.(false) }
    }, [hasLocalChanges, onDirty, guardNavigation, busy])
    const locked = busy || studio.submitting || visual.saving
    const reportBusy = (next: boolean) => {
        setBusy(next)
        studio.assistant?.onBusy(next)
    }
    const leaveEditor = (next: () => void) => {
        if (preparationDirty || editing && editor && unfinished(editor)) setExitAction(() => next)
        else next()
    }
    const cancelDrop = () => {
        dropFlight.current?.abort()
        dropFlight.current = null
        setUploading(undefined)
        setDropProblem(undefined)
    }
    const back = () => {
        cancelDrop()
        setTarget(undefined)
        setScene(false)
        onSuggestion(undefined)
        if (guided) onGuided(false)
    }
    const open = (next: Target, replace = false) => {
        if (replace) setDrafts(current => new Map(current).set(slotKey(next.slot), newDraft(next)))
        cancelDrop()
        setDialog(undefined)
        setNotice(undefined)
        setVisit(v => v + 1)
        setTarget(next)
        onSuggestion(undefined)
        if (guided) onGuided(false)
        setScene(false)
    }
    const prepare = (next: Target, idea: VisualSuggestion) => {
        const id = slotKey(next.slot)
        const previous = drafts.get(id)
        const start = () => {
            const draft = newDraft(next, idea)
            setDrafts(current => new Map(current).set(id, draft))
            open(next)
        }
        if (previous && (unfinished(previous) || previous.proposal || previous.retry)) setExitAction(() => start)
        else start()
    }
    const recover = (job: ImageJobPublic) => {
        const candidate = job.studio
        if (!candidate || !job.assets[0]) return
        // A saved result has its own current cells and notes. The job's original
        // revision only applies while reviewing an uncommitted proposal.
        const linked = images.find(image => image.asset_id === job.assets[0].asset_id)
        if (linked) {
            const slot = templateFor(linked, library, t)
            open({ slot, source: linked }, true)
            return
        }
        const slot = slots.find(item => item.id === candidate.template_id && item.kind === candidate.kind) ?? preset(candidate.kind, t)
        const source = candidate.source_asset_id ? images.find(r => r.asset_id === candidate.source_asset_id)
            ?? resource(candidate.source_asset_id, slot) : undefined
        const result = { id: job.assets[0].asset_id, candidate }
        const versions = images.filter(r => belongsTo(r, slot))
        const base = source ?? versions[0]
        if (base && slot.columns * slot.rows > 1 && candidate.expected_visual_revision === visual.saved?.revision) {
            const draft = newDraft({ slot, source: base, recovered: result })
            draft.label = nextSheetLabel(slot, versions, t)
            if (!candidate.position) {
                draft.mode = 'proposal'
                draft.previous = newDraft({ slot, source: base })
            }
            setDrafts(current => new Map(current).set(slotKey(slot), draft))
            open({ slot, source: base })
            return
        }
        open({ slot, source, recovered: result }, true)
    }
    const showChat = () => {
        cancelDrop()
        setTarget(undefined)
        setScene(false)
        setNotice(undefined)
        onSuggestion(undefined)
        onGuided(true)
    }
    /** Open a dropped image in the template it landed on. `sheet` is a new file that already shows the eight faces. */
    const settle = (slot: Template, id: string, sheet = false) => {
        const saved = images.find(image => image.asset_id === id)
        const home = saved && templateFor(saved, library, t)
        const role = sheet && !saved ? 'source' : dropRole(slot, saved, home)
        if (!role) {
            // A saved sheet keeps its positions. It opens where it belongs.
            if (home) open({ slot: home, source: saved }, true)
            return
        }
        const next: Target = role === 'source' ? { slot, source: saved ?? resource(id, slot) } : { slot }
        setDrafts(current => new Map(current).set(slotKey(slot),
            { ...newDraft(next), ...(role === 'reference' && { support: id }), ...(!saved && { dropped: id }) }))
        open(next)
    }
    const upload = async (slot: Template, file: File) => {
        const api = visual.api
        if (!api || dropFlight.current) return
        const controller = new AbortController()
        dropFlight.current = controller
        const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined
        setUploading({ key: slotKey(slot), preview })
        try {
            const [result, faces] = await Promise.all([api.uploadCardImage(file, { signal: controller.signal }),
                readsFaces(slot) ? inspectFaceFile(file) : undefined])
            if (controller.signal.aborted) return
            if (typeof result.asset_id !== 'string' || !result.asset_id.trim()) throw new Error('Invalid image upload result')
            settle(slot, result.asset_id, !!faces)
        } catch {
            if (!controller.signal.aborted) setDropProblem('failed')
        } finally {
            if (preview) URL.revokeObjectURL(preview)
            if (dropFlight.current === controller) {
                dropFlight.current = null
                setUploading(undefined)
            }
        }
    }
    const dropImage = (slot: Template, transfer: DataTransfer) => {
        const dropped = readDrop(transfer)
        setDropProblem(undefined)
        if (!dropped) return
        if ('problem' in dropped) {
            setDropProblem(dropped.problem)
            return
        }
        const previous = drafts.get(slotKey(slot))
        const start = () => {
            if ('file' in dropped) void upload(slot, dropped.file)
            else settle(slot, dropped.assetId)
        }
        // Ask before the upload, so a kept edit never costs a file transfer.
        if (previous && (unfinished(previous) || previous.proposal || previous.retry)) setExitAction(() => start)
        else start()
    }
    const dropReady = !readOnly && !locked && !visual.loading && !uploading && !dialog && !exitAction && !profile.keyPrompt
    const roleFor = (slot: Template) => {
        if (!drag || !dropReady) return
        if (drag.kind === 'file') return visual.api ? dropRole(slot) : undefined
        const saved = images.find(image => image.asset_id === drag.assetId)
        return saved ? dropRole(slot, saved, templateFor(saved, library, t)) : undefined
    }
    const { back: canUndo, forward: canRedo, problem, staged, saving } = visual
    const pending = !!(staged && studio.cardId && !saving)
    const conflict = problem === 'loadFailed' || problem === 'conflict'
    const onClose = () => setDialog(undefined)
    const scroll = studio.assistant?.scroll
    useEffect(() => {
        const node = header.current
        const root = scroll?.current ?? node?.closest('[data-app-main]')
        root?.scrollTo?.({ top: 0 })
        if (!scroll || !preparing) node?.focus({ preventScroll: true })
    }, [editing, visit, guided, scene, preparing, scroll])
    const root = !editing && !guided && !scene && !preparing
    const undo = async (redo: boolean) => {
        const success = await (redo ? visual.redoChange() : visual.undoChange())
        if (success) { clear(key); back(); setNotice(t(redo ? 'charaStudio.redone' : 'charaStudio.undone')) }
    }
    return <ImageRequestContext.Provider value={imagePool}><StudioDropContext.Provider
        value={{ drag, over, hover, uploading, role: roleFor, drop: dropImage }}><section className={cx('flex min-w-0 flex-1 flex-col bg-ink-800 font-ui text-parchment-50',
        !root && !preparing && 'lg:min-h-0')} aria-label={t('charaStudio.title')}>
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-line px-2 py-2 sm:gap-2 sm:px-6 sm:py-3 lg:px-8 lg:py-4">
            <div className="flex min-w-0 items-center gap-1 sm:gap-3">
                {root && !studio.assistant && <IconButton label={t('charaStudio.home')} disabled={locked} onClick={studio.onHome}>
                    <span className="relative grid size-9 place-items-center text-arcane-300">
                        <Icon icon={Moon} size={32} strokeWidth={1.25} /><Icon icon={Flame} size={15} className="absolute text-ember-400" />
                    </span></IconButton>}
                {!root && !preparing && <IconButton label={t('charaStudio.sheet')} disabled={locked}
                    onClick={() => leaveEditor(() => { if (editor && unfinished(editor)) clear(key); back() })}><Icon icon={ArrowLeft} /></IconButton>}
                <h1 tabIndex={-1} ref={header} className="shrink-0 font-display text-h3 font-semibold outline-none sm:text-h2">
                    {t('charaStudio.title')}
                </h1>
                {root && !studio.assistant && <Button size="sm" className="max-sm:hidden!" variant="ghost" onClick={studio.onBack} disabled={locked}>{t('charaStudio.back')}</Button>}
                {!root && !preparing && <span className="hidden max-w-48 truncate border-l border-line-strong pl-3 text-label text-parchment-200 sm:block">
                        {guided ? t('charaStudio.guided') : scene ? t('charaStudio.test') : studio.name || t('charaStudio.unsaved')}
                    </span>}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
                {canUndo && <IconButton label={t('charaStudio.undo')} onClick={() => leaveEditor(() => void undo(false))} disabled={locked || readOnly}>
                    <Icon icon={Undo2} /></IconButton>}
                {canRedo && <IconButton label={t('charaStudio.redo')} onClick={() => leaveEditor(() => void undo(true))} disabled={locked || readOnly}>
                    <Icon icon={Redo2} /></IconButton>}
                {!studio.assistant && !guided && !scene && <Button disabled={locked || readOnly} variant="ghost" size="sm" aria-label={t('charaStudio.guided')}
                    className="min-h-11 max-sm:px-2!" iconLeft={<Icon icon={MessageCircle} />} onClick={() => leaveEditor(showChat)}>
                    <span className="hidden sm:inline">{t('charaStudio.guided')}</span>
                </Button>}
                {!scene && !preparing && <ImageModelPicker variant="chip" disabled={locked || readOnly} value={profile.chosen}
                    onChange={profile.select} className="min-h-10 max-w-36 min-[480px]:max-w-52 sm:max-w-64" />}
                {studio.assistant && <Button size="sm" variant="ghost" className="min-h-11 max-sm:px-2!"
                    aria-label={t('charaStudio.assistant.return')} iconLeft={<Icon icon={X} />} disabled={locked}
                    onClick={studio.onBack}><span className="hidden sm:inline">{t('charaStudio.assistant.return')}</span></Button>}
            </div>
        </header>
        {!editing && !scene && profile.selected && !profile.selected.supports_character_reference &&
            <p className="px-5 py-2 text-label text-parchment-200" role="status">{t('chatImages.visual.textOnly')}</p>}
        {readOnly && <Callout>{t('charaStudio.readOnly')}</Callout>}
        {(visual.loading || saving || notice || !studio.cardId && visual.dirty) && <p role="status" className="px-5 py-2 text-label text-ember-300">
            {visual.loading ? t('chatImages.visual.loading') : saving ? t('common.saving') : notice ?? t('charaStudio.draftHelp')}
        </p>}
        {studio.error && <Callout role="alert" tone="warning">{studio.error}</Callout>}
        {dropProblem && <Callout role="alert" tone="warning" action={<IconButton label={t('charaStudio.close')}
            onClick={() => setDropProblem(undefined)}><Icon icon={X} size={16} /></IconButton>}>
            {/* The same limit the upload enforces, in the unit the guide uses. */}
            {t('charaStudio.drop.' + dropProblem, { max: IMAGE_UPLOAD_MAX_BYTES / 1024 / 1024 })}
        </Callout>}
        {(problem || pending) && <Callout tone="warning" role="alert">
            <div className="flex flex-wrap items-center gap-3">
                {t(studio.assistant && problem === 'createdPending' ? 'charaStudio.assistant.linkPending'
                    : 'chatImages.visual.' + (problem ?? 'pending'))}
                {conflict ? <Button variant="secondary" size="sm" onClick={visual.reload}>{t('chatImages.visual.reload')}</Button>
                    : pending && <Button size="sm" disabled={readOnly} onClick={() => void visual.retry()}>{t('chatImages.visual.retry')}</Button>}
                {pending && <Button variant="ghost" size="sm" onClick={visual.discard}>{t('chatImages.visual.discard')}</Button>}
            </div>
        </Callout>}
        {preparing && suggestion ? visual.saved && <StudioPreparation studio={studio} idea={suggestion}
            onManage={() => leaveEditor(back)} onPrepare={prepare} onDirty={setPreparationDirty} />
            : editing && active && editor ? <ImageEditor key={visit} studio={studio} profile={profile} slot={active.slot} templates={slots}
            drafts={drafts} editor={editor} patch={patch} onPickIdentity={() => setDialog('pickIdentity')}
            onBusy={reportBusy} onLeave={leaveEditor}
            onTemplate={slot => {
                if (slotKey(slot) === key) return
                open(findTarget(slot))
            }} onAdd={() => setDialog('template')}
            onIdentity={() => setDialog('identity')} onGallery={() => leaveEditor(() => setDialog('gallery'))}
            onHistory={() => leaveEditor(() => setDialog('history'))}
            onSource={image => leaveEditor(() => open({ slot: templateFor(image, library, t), source: image }, true))}
            onReference={() => setDialog('reference')} onSaved={message => { clear(key); back(); setNotice(message) }} />
            : scene ? <ScenePreview studio={studio} profile={profile} onReference={() => setDialog('reference')} onBack={back} />
                : <>
                    <VisualSheet studio={studio} drafts={drafts} templates={slots} savedDrafts={savedDrafts} onReview={review} onIdentity={() => setDialog('identity')}
                        onOpen={(slot, image) => open(findTarget(slot, image), !!image)} onGallery={() => setDialog('gallery')}
                        onHistory={() => setDialog('history')} onAdd={() => setDialog('template')} />
                    <StudioFooter studio={studio} onReference={() => setDialog('reference')}
                        onTest={() => { cancelDrop(); if (guided) onGuided(false); setNotice(undefined); setScene(true) }}
                        onSave={() => studio.name.trim() && studio.race.trim() && (studio.cardId || studio.description.trim())
                            ? studio.onSave() : setDialog('required')} />
                </>}
        <ConfirmDialog visible={!!exitAction} variant="danger"
            title={t('charaStudio.leaveEditor')} message={t('charaStudio.leaveDetail')}
            confirmLabel={t('charaStudio.leaveEdit')} cancelLabel={t('charaStudio.stayEditor')}
            onCancel={() => setExitAction(undefined)} onConfirm={() => { setExitAction(undefined); exitAction?.() }} />
        <ImageKeyDialog provider={profile.keyPrompt} onSubmit={profile.submitKey} onCancel={profile.cancelKey} />
        {dialog === 'reference' && <ReferenceDialog studio={studio} onClose={onClose} onGallery={() => setDialog('gallery')} />}
        {(dialog === 'identity' || dialog === 'required') && <IdentityDialog studio={studio} onClose={onClose} save={dialog === 'required'} />}
        {dialog === 'template' && <TemplateDialog studio={studio} onAdd={slot => open({ slot })} onClose={onClose} />}
        {dialog === 'history' && <StudioHistory studio={studio} onOpen={recover} onClose={onClose}
            savedDrafts={savedDrafts} onReview={review} onVersion={image => {
                const slot = templateFor(image, library, t)
                const local = drafts.get(slotKey(slot))
                const load = () => open({ slot, source: image }, true)
                if (local && (unfinished(local) || local.proposal || local.retry)) setExitAction(() => load)
                else load()
            }} />}
        {typeof dialog === 'object' && studio.cardId && visual.api && !readOnly &&
            <DraftDrawer studio={studio} api={visual.api} cardId={studio.cardId} initialId={dialog.draftId}
                onCreate={!editing ? image => open(findTarget(templateFor(image, library, t))) : undefined}
                onClose={onClose} onSaved={message => { onClose(); setNotice(message) }} />}
        {workspaceId && visual.api && <OwnedImagePickerDrawer open={dialog === 'gallery' || dialog === 'pickIdentity'} api={visual.api} workspaceId={workspaceId}
            sessionKey={studio.cardId ?? 'new'} purpose="studio" initialAssetId={dialog === 'pickIdentity'
                ? editor?.support ?? defaultIdentity(drafts, images, library.primary_asset_id, coverId) : previewId(editor)}
            readOnly={readOnly} onClose={onClose} onChoose={id => {
                if (dialog === 'pickIdentity') {
                    patch({ support: id })
                    return
                }
                if (id === previewId(editor)) return
                const slot = active?.slot ?? preset('portrait', t)
                const existing = images.find(item => item.asset_id === id)
                open(existing ? { slot: templateFor(existing, library, t), source: existing } : { slot, source: resource(id, slot) }, true)
            }} />}
    </section></StudioDropContext.Provider></ImageRequestContext.Provider>
}
