import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Flame, MessageCircle, Moon, Redo2, Undo2 } from 'lucide-react'
import { createImageRequestPool, ImageRequestContext } from '@/infrastructure/api/imageRequestPool'
import { ConfirmDialog } from '@/ui/components'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { ImageKeyDialog } from '@/features/imageProfiles/ImageKeyDialog'
import { useImageGenerationProfile } from '@/features/imageProfiles/useImageGenerationProfile'
import { OwnedImagePickerDrawer } from '@/features/gallery/media/components/OwnedImagePickerDrawer'
import { Button, Callout, Icon, IconButton, cx } from '@/ui/primitives'
import type { ImageJobPublic, VisualResource } from '@/shared'
import { BASICS, assetFromUrl, belongsTo, preset, resource, resourcesOf, templateFor, type StudioProps, type Template } from './studioModel'
import { StudioFooter, VisualSheet } from './VisualSheet'
import { IdentityDialog, ReferenceDialog, StudioHistory, TemplateDialog } from './StudioDialogs'
import { ImageEditor } from './ImageEditor'
import { ScenePreview } from './ScenePreview'
import { defaultIdentity, newDraft, nextSheetLabel, previewId, slotKey, unfinished, type Drafts,
    type EditorTarget as Target, type PatchDraft } from './editorDraft'
import './studio.css'

type Dialog = 'identity' | 'required' | 'gallery' | 'pickIdentity' | 'template' | 'reference' | 'history'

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
    const [imagePool] = useState(createImageRequestPool)
    const [drafts, setDrafts] = useState<Drafts>(() => new Map())
    const [exitAction, setExitAction] = useState<() => void>()
    const [visit, setVisit] = useState(0)
    const [notice, setNotice] = useState<string>()
    const header = useRef<HTMLHeadingElement>(null)
    const { library, workspaceId } = visual
    const images = resourcesOf(library)
    const slots: Template[] = [...BASICS.map(kind => preset(kind, t)), ...library.templates ?? []]
    const findTarget = (slot: Template, chosen?: VisualResource): Target => {
        if (chosen) return { slot, source: chosen }
        const coverId = slot.kind === 'portrait' && !slot.id && assetFromUrl(studio.cover)
        return { slot, source: coverId ? images.find(image => image.asset_id === coverId) ?? resource(coverId, slot)
            : images.find(image => belongsTo(image, slot)) }
    }
    const active = target ?? (suggestion ? findTarget(preset(suggestion.kind, t)) : undefined)
    const editing = !!active && !guided && !scene
    const key = active && slotKey(active.slot)
    const kept = key ? drafts.get(key) : undefined
    const editor = !active ? undefined : kept && suggestion && kept.suggestion !== suggestion && !kept.proposal
        ? { ...kept, text: suggestion.instruction, selected: suggestion.position, suggestion }
        : kept ?? newDraft(active, suggestion)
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
    const hasLocalChanges = [...drafts.values()].some(draft => unfinished(draft) || draft.proposal || draft.retry ||
        draft.source && draft.source.asset_id !== coverId && !images.some(image => image.asset_id === draft.source?.asset_id))
    useEffect(() => {
        onDirty(hasLocalChanges)
        return () => onDirty(false)
    }, [hasLocalChanges, onDirty])
    const locked = busy || studio.submitting || visual.saving
    const leaveEditor = (next: () => void) => {
        if (editing && editor && unfinished(editor)) setExitAction(() => next)
        else next()
    }
    const back = () => {
        setTarget(undefined)
        setScene(false)
        onSuggestion(undefined)
        if (guided) onGuided(false)
    }
    const open = (next: Target, replace = false) => {
        if (replace) setDrafts(current => new Map(current).set(slotKey(next.slot), newDraft(next)))
        setDialog(undefined)
        setNotice(undefined)
        setVisit(v => v + 1)
        setTarget(next)
        onSuggestion(undefined)
        if (guided) onGuided(false)
        setScene(false)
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
        setTarget(undefined)
        setScene(false)
        setNotice(undefined)
        onSuggestion(undefined)
        onGuided(true)
    }
    const { back: canUndo, forward: canRedo, problem, staged, saving } = visual
    const pending = !!(staged && studio.cardId && !saving)
    const conflict = problem === 'loadFailed' || problem === 'conflict'
    const onClose = () => setDialog(undefined)
    useEffect(() => {
        const node = header.current
        const root = node?.closest('[data-app-main]')
        if (root) root.scrollTop = 0
        node?.focus({ preventScroll: true })
    }, [editing, visit, guided, scene])
    const root = !editing && !guided && !scene
    const undo = async (redo: boolean) => {
        const success = await (redo ? visual.redoChange() : visual.undoChange())
        if (success) { clear(key); back(); setNotice(t(redo ? 'charaStudio.redone' : 'charaStudio.undone')) }
    }
    return <ImageRequestContext.Provider value={imagePool}><section className={cx('flex min-w-0 flex-1 flex-col bg-ink-800 font-ui text-parchment-50',
        !root && 'lg:min-h-0')} aria-label={t('charaStudio.title')}>
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-line px-2 py-2 sm:gap-2 sm:px-6 sm:py-3 lg:px-8 lg:py-4">
            <div className="flex min-w-0 items-center gap-1 sm:gap-3">
                {root ? <IconButton label={t('charaStudio.home')} disabled={locked} onClick={studio.onHome}>
                    <span className="relative grid size-9 place-items-center text-arcane-300">
                        <Icon icon={Moon} size={32} strokeWidth={1.25} /><Icon icon={Flame} size={15} className="absolute text-ember-400" />
                    </span></IconButton>
                    : <IconButton label={t('charaStudio.sheet')} disabled={locked} onClick={() => leaveEditor(() => { if (editor && unfinished(editor)) clear(key); back() })}><Icon icon={ArrowLeft} /></IconButton>}
                <h1 tabIndex={-1} ref={header} className="shrink-0 font-display text-h3 font-semibold outline-none sm:text-h2">
                    {t('charaStudio.title')}
                </h1>
                <div className="hidden h-5 w-px bg-line-strong sm:block" />
                {root ? <Button size="sm" className="max-sm:hidden!" variant="ghost" onClick={studio.onBack} disabled={locked}>{t('charaStudio.back')}</Button>
                    : <span className="hidden max-w-48 truncate text-label text-parchment-200 sm:block">
                        {guided ? t('charaStudio.guided') : scene ? t('charaStudio.test') : studio.name || t('charaStudio.unsaved')}
                    </span>}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">
                {canUndo && <IconButton label={t('charaStudio.undo')} onClick={() => leaveEditor(() => void undo(false))} disabled={locked || readOnly}>
                    <Icon icon={Undo2} /></IconButton>}
                {canRedo && <IconButton label={t('charaStudio.redo')} onClick={() => leaveEditor(() => void undo(true))} disabled={locked || readOnly}>
                    <Icon icon={Redo2} /></IconButton>}
                {!guided && !scene && <Button disabled={locked || readOnly} variant="ghost" size="sm" aria-label={t('charaStudio.guided')}
                    className="min-h-11 max-sm:px-2!" iconLeft={<Icon icon={MessageCircle} />} onClick={() => leaveEditor(showChat)}>
                    <span className="hidden sm:inline">{t('charaStudio.guided')}</span>
                </Button>}
                {!scene && <ImageModelPicker variant="chip" priceNote={t('charaStudio.priceAtAction')} disabled={locked || readOnly} value={profile.chosen}
                    onChange={profile.select} className="min-h-10 max-w-36 min-[480px]:max-w-52 sm:max-w-64" />}
            </div>
        </header>
        {!editing && !scene && profile.selected && !profile.selected.supports_character_reference &&
            <p className="px-5 py-2 text-label text-parchment-200" role="status">{t('chatImages.visual.textOnly')}</p>}
        {readOnly && <Callout>{t('charaStudio.readOnly')}</Callout>}
        {(visual.loading || saving || notice || !studio.cardId && visual.dirty) && <p role="status" className="px-5 py-2 text-label text-ember-300">
            {visual.loading ? t('chatImages.visual.loading') : saving ? t('common.saving') : notice ?? t('charaStudio.draftHelp')}
        </p>}
        {studio.error && <Callout role="alert" tone="warning">{studio.error}</Callout>}
        {(problem || pending) && <Callout tone="warning" role="alert">
            <div className="flex flex-wrap items-center gap-3">
                {t('chatImages.visual.' + (problem ?? 'pending'))}
                {conflict ? <Button variant="secondary" size="sm" onClick={visual.reload}>{t('chatImages.visual.reload')}</Button>
                    : pending && <Button size="sm" disabled={readOnly} onClick={() => void visual.retry()}>{t('chatImages.visual.retry')}</Button>}
                {pending && <Button variant="ghost" size="sm" onClick={visual.discard}>{t('chatImages.visual.discard')}</Button>}
            </div>
        </Callout>}
        {editing && active && editor ? <ImageEditor key={visit} studio={studio} profile={profile} slot={active.slot} templates={slots}
            drafts={drafts} editor={editor} patch={patch} onPickIdentity={() => setDialog('pickIdentity')}
            onBusy={setBusy} onLeave={leaveEditor}
            onTemplate={slot => {
                if (slotKey(slot) === key) return
                if (suggestion && editor.suggestion !== kept?.suggestion) patch({})
                open(findTarget(slot))
            }} onAdd={() => setDialog('template')}
            onIdentity={() => setDialog('identity')} onGallery={() => leaveEditor(() => setDialog('gallery'))}
            onHistory={() => leaveEditor(() => setDialog('history'))}
            onSource={image => leaveEditor(() => open({ slot: templateFor(image, library, t), source: image }, true))}
            onReference={() => setDialog('reference')} onSaved={message => { clear(key); back(); setNotice(message) }} />
            : scene ? <ScenePreview studio={studio} profile={profile} onReference={() => setDialog('reference')} onBack={back} />
                : <>
                    <VisualSheet studio={studio} drafts={drafts} templates={slots} onIdentity={() => setDialog('identity')}
                        onOpen={(slot, image) => open(findTarget(slot, image), !!image)} onGallery={() => setDialog('gallery')}
                        onHistory={() => setDialog('history')} onAdd={() => setDialog('template')} />
                    <StudioFooter studio={studio} onReference={() => setDialog('reference')}
                        onTest={() => { if (guided) onGuided(false); setNotice(undefined); setScene(true) }}
                        onSave={() => studio.name.trim() && studio.race.trim() ? studio.onSave() : setDialog('required')} />
                </>}
        <ConfirmDialog visible={!!exitAction} variant="danger"
            title={t('charaStudio.leaveEditor')} message={t('charaStudio.leaveDetail')}
            confirmLabel={t('charaStudio.leaveEdit')} cancelLabel={t('charaStudio.stayEditor')}
            onCancel={() => setExitAction(undefined)} onConfirm={() => { setExitAction(undefined); exitAction?.() }} />
        <ImageKeyDialog provider={profile.keyPrompt} onSubmit={profile.submitKey} onCancel={profile.cancelKey} />
        {dialog === 'reference' && <ReferenceDialog studio={studio} onClose={onClose} onGallery={() => setDialog('gallery')} />}
        {(dialog === 'identity' || dialog === 'required') && <IdentityDialog studio={studio} onClose={onClose} save={dialog === 'required'} />}
        {dialog === 'template' && <TemplateDialog studio={studio} onAdd={slot => open({ slot })} onClose={onClose} />}
        {dialog === 'history' && <StudioHistory studio={studio} onOpen={recover} onClose={onClose} />}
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
    </section></ImageRequestContext.Provider>
}
