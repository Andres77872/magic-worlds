import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Inbox, Maximize2, RefreshCw } from 'lucide-react'
import { AssistantPageControls } from '@/features/appAssistant/components/AssistantPageControls'
import { useAssistantPages } from '@/features/appAssistant/hooks/useAssistantPages'
import type { ApiService } from '@/infrastructure/api'
import { studioReview } from '@/infrastructure/api/appAssistantToolsContract'
import { useAuthenticatedMediaUrl } from '@/infrastructure/api/useAuthenticatedMediaUrl'
import type { McpOperation } from '@/shared/types/appAssistantTools.types'
import type { VisualKind, VisualResource } from '@/shared/types/characterVisual.types'
import { Button, Callout, Drawer, Icon, IconButton, ImageLightbox, SwitchRow } from '@/ui/primitives'
import { nextSheetLabel } from './editorDraft'
import { belongsTo, canvasRatio, preset, resourcesOf, resourceUrl, withImage, type StudioApi, type StudioProps } from './studioModel'

type PreviewApi = Pick<ApiService, 'getMcpStudioPreview'>

function ImageReview({ src, kind }: { src: string; kind: VisualKind }) {
    const { t } = useTranslation()
    const [expanded, setExpanded] = useState(false)
    const [guides, setGuides] = useState(true)
    const slot = preset(kind, t)
    const { columns, rows, label } = slot
    const sheet = columns * rows > 1
    return <div className="space-y-2">
        <p className="text-caption text-parchment-300">
            {t(sheet ? 'charaStudio.imports.sheet' : 'charaStudio.imports.single', { ratio: canvasRatio(slot), columns, rows })}
        </p>
        <div className="flex justify-center rounded-lg bg-ink-900">
            <button type="button" className="relative overflow-hidden rounded-lg" aria-label={t('charaStudio.imports.enlarge')}
                onClick={() => setExpanded(true)}>
                <img src={src} alt={label} className="block max-h-[50dvh] max-w-full object-contain" />
                {sheet && guides && <span aria-hidden className="pointer-events-none absolute inset-0 grid"
                    style={{ gridTemplateColumns: 'repeat(' + columns + ', 1fr)', gridTemplateRows: 'repeat(' + rows + ', 1fr)' }}>
                    {Array.from({ length: columns * rows }, (_, index) =>
                        <span key={index} className="border border-ink-900/60 p-1 text-left ring-1 ring-inset ring-parchment-50/60">
                            <span className="rounded-xs bg-ink-900/80 px-1 font-mono text-caption text-parchment-50">{index + 1}</span>
                        </span>)}
                </span>}
                <Icon icon={Maximize2} size={18} className="absolute right-2 bottom-2 rounded-xs bg-ink-900/80 text-parchment-50" />
            </button>
        </div>
        {sheet && <SwitchRow label={t('charaStudio.imports.guides')} checked={guides} onChange={setGuides} />}
        <ImageLightbox open={expanded} src={src} alt={label} onClose={() => setExpanded(false)} />
    </div>
}

/** Only the owner's scoped session can read pending bytes. Never render a sender-provided link. */
export function PendingImage({ api, item }: { api: PreviewApi; item: McpOperation }) {
    const { t } = useTranslation()
    const [preview, setPreview] = useState<{ item: McpOperation; url?: string }>()
    const details = studioReview(item)
    useEffect(() => {
        let active = true
        let url: string | undefined
        void api.getMcpStudioPreview(item).then(blob => {
            if (!active) return
            url = URL.createObjectURL(blob)
            setPreview({ item, url })
        }).catch(() => { if (active) setPreview({ item }) })
        return () => {
            active = false
            if (url) URL.revokeObjectURL(url)
        }
    }, [api, item])
    if (!details) return null
    if (preview?.item !== item) return <p role="status">{t('charaStudio.loadingPreview')}</p>
    return preview.url ? <ImageReview src={preview.url} kind={details.kind} />
        : <Callout tone="warning" role="alert">{t('charaStudio.imports.previewFailed')}</Callout>
}

function SavedImage({ draft }: { draft: VisualResource }) {
    const { t } = useTranslation()
    const image = useAuthenticatedMediaUrl(resourceUrl(draft), 'image/*')
    if (image.error) return <Callout tone="warning" role="alert">
        {t('charaStudio.imports.previewFailed')} <Button size="sm" onClick={image.retry}>{t('common.tryAgain')}</Button>
    </Callout>
    return image.src ? <ImageReview src={image.src} kind={draft.kind} /> : <p role="status">{t('charaStudio.loadingPreview')}</p>
}

type Props = { studio: StudioProps; cardId: string }

export function StudioImports({ studio, cardId }: Props) {
    const { t } = useTranslation()
    const [opened, setOpened] = useState(false)
    const { saved, saving, loading, dirty, api } = studio.visual
    const count = saved?.drafts?.length ?? 0
    if (!api) return null
    return <>
        <Button variant="secondary" size="sm" className="min-h-11" iconLeft={<Icon icon={Inbox} />}
            disabled={saving || loading || dirty || !saved} onClick={() => setOpened(true)}>
            {t('charaStudio.imports.title')}{count > 0 && ' (' + count + ')'}
        </Button>
        {opened && <DraftDrawer api={api} studio={studio} cardId={cardId} onClose={() => setOpened(false)} />}
    </>
}

function DraftDrawer({ api, studio, cardId, onClose }: Props & { api: StudioApi; onClose: () => void }) {
    const { visual } = studio
    const { t } = useTranslation()
    const [selection, select] = useState<string>()
    const [busy, setBusy] = useState(false)
    const [notice, setNotice] = useState<string>()
    const [failed, setFailed] = useState(false)
    const load = useCallback((signal: AbortSignal, cursor?: string) => api.listMcpOperations(signal, cursor, cardId), [api, cardId])
    const page = useAssistantPages(load, { immediate: true })
    const queue = page.value?.operations ?? []
    const drafts = visual.saved?.drafts ?? []
    const selected = selection ?? queue[0]?.preparation_id ?? drafts[0]?.asset_id
    const disabled = busy || visual.loading || visual.saving || visual.dirty || page.loading || !visual.saved
    const act = async (action: () => Promise<void>, message: string) => {
        setBusy(true)
        setNotice(undefined)
        setFailed(false)
        try {
            await action()
            select(undefined)
            setNotice(message)
        } catch { setFailed(true) } finally { setBusy(false) }
    }
    const review = (item: McpOperation, keep: boolean) => act(async () => {
        if (keep) {
            await api.saveMcpStudioDraft(item)
            visual.reload()
        } else await api.decideMcpOperation(item, false, false)
        page.update(value => ({ ...value, operations: value.operations.filter(op => op !== item) }))
    }, keep ? 'savedNotice' : 'rejected')
    const change = (draft: VisualResource, keep: boolean) => act(async () => {
        const slot = preset(draft.kind, t)
        const versions = resourcesOf(visual.library).filter(image => belongsTo(image, slot))
        const library = keep
            ? withImage(visual.library, { ...draft, label: nextSheetLabel(slot, versions, t) })
            : { ...visual.library, drafts: drafts.filter(item => item.asset_id !== draft.asset_id) }
        if (!await visual.write(library)) throw new Error('Image draft changed')
    }, keep ? 'added' : 'removed')

    return <Drawer open onClose={() => { if (!busy) onClose() }} title={t('charaStudio.imports.title')}
        eyebrow={studio.name} size="xl" bodyClassName="space-y-4">
        <div className="flex items-start gap-3">
            <p className="flex-1 text-label text-parchment-200">{t('charaStudio.imports.help')}</p>
            <IconButton label={t('charaStudio.imports.refresh')} disabled={busy || page.loading || visual.saving || visual.dirty}
                onClick={() => { select(undefined); page.start(); visual.reload() }}><Icon icon={RefreshCw} /></IconButton>
        </div>
        {notice && <p role="status" className="text-label text-verdant-500">{t('charaStudio.imports.' + notice)}</p>}
        {failed && <Callout tone="warning" role="alert">{t('charaStudio.imports.failed')}</Callout>}
        {page.failed && <Callout tone="warning" role="alert">{t('charaStudio.imports.unavailable')}</Callout>}
        {(page.loading || visual.loading) && <p role="status">{t('common.loading')}</p>}
        {!queue.length && !drafts.length && !page.loading && !visual.loading && !page.failed && !page.next && !page.previous &&
            <p>{t('charaStudio.imports.empty')}</p>}
        {queue.length > 0 && <h3 className="font-semibold">{t('charaStudio.imports.waiting')}</h3>}
        {queue.map(item => {
            const info = studioReview(item)
            if (!info) return null
            const active = item.preparation_id === selected
            return <article key={item.preparation_id} className="space-y-3 rounded-lg bg-ink-700 p-3">
                <Button full variant={active ? 'secondary' : 'ghost'} aria-expanded={active}
                    onClick={() => select(item.preparation_id)}>
                    {t('charaStudio.' + info.kind)} · {info.width} × {info.height}
                </Button>
                {active && <>
                    <PendingImage api={api} item={item} />
                    <div className="flex flex-wrap gap-2">
                        <Button disabled={disabled} onClick={() => void review(item, true)}>{t('charaStudio.imports.accept')}</Button>
                        <Button disabled={disabled} variant="ghost" onClick={() => void review(item, false)}>{t('charaStudio.imports.reject')}</Button>
                    </div>
                </>}
            </article>
        })}
        <AssistantPageControls number={page.number} disabled={disabled}
            previous={page.previous && (() => { select(undefined); page.previous?.() })}
            next={page.next && (() => { select(undefined); page.next?.() })} />
        {drafts.length > 0 && <h3 className="font-semibold">{t('charaStudio.imports.saved')}</h3>}
        {drafts.map((draft, index) => {
            const active = selected === draft.asset_id
            return <article key={draft.asset_id} className="space-y-3 rounded-lg bg-ink-700 p-3">
                <Button full variant={active ? 'secondary' : 'ghost'} aria-expanded={active} onClick={() => select(draft.asset_id)}>
                    {t('charaStudio.' + draft.kind)} · {index + 1}
                </Button>
                {active && <>
                    <SavedImage draft={draft} />
                    <div className="flex flex-wrap gap-2">
                        <Button disabled={disabled} onClick={() => void change(draft, true)}>{t('charaStudio.imports.keep')}</Button>
                        <Button disabled={disabled} variant="ghost" onClick={() => void change(draft, false)}>{t('charaStudio.imports.dismiss')}</Button>
                    </div>
                    <p className="text-caption text-parchment-300">{t('charaStudio.imports.dismissHelp')}</p>
                </>}
            </article>
        })}
    </Drawer>
}
