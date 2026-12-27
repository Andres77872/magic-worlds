/** Workspace-scoped shelf. Keep the same card actions, pagination, search,
 * retained writes and recovery as the other galleries. The most recently
 * changed book can be resumed directly from its saved scene. */
import { useEffect } from 'react'
import { Archive, ArchiveRestore, ArrowRight, Feather } from 'lucide-react'
import { featureArt } from '@/assets/marketing'
import { initialStudioScene } from '@/shared/storyStudioSelection'
import { useWorkspaceStorageScope } from '@/app/hooks/useWorkspace'
import { workspaceStorageKey } from '@/shared/workspaceStorage'
import { readStudioSelection } from '../hooks/useStudioView'
import { DeviceCopies } from './NovelDeviceLibrary'
import { AuthenticatedImage } from '@/ui/primitives'
import { CardOptions } from '@/ui/components'
import { AskAssistantButton } from '@/features/appAssistant/components/AskAssistantButton'
import { useMemo, useState,useRef,useLayoutEffect, type ReactNode } from 'react'
import { BookOpenText, Copy, FileUp, Loader2, Plus, Search, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { StoryCreateRequest,StoryLibraryFilters } from '@/shared'
import { canonicalJson } from '@/utils/json'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY, useWorkspaceReadOnly } from '@/shared/hooks/useWorkspaceReadOnly'
import { CardGrid, GalleryCard, GalleryCardSkeleton, type CardOption } from '@/ui/components'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { Button, Callout, controlClass, Icon, IconButton, PageHeader, Toast,Select } from '@/ui/primitives'
import { getNovelGalleryConfig, type NovelGalleryItem } from '../novelGalleryConfig'
import { useCardGallery } from '@/features/gallery/hooks/useCardGallery'
import { useGalleryView } from '@/features/gallery/hooks/useGalleryView'
import { cardGridDensity, cardGridLayout, galleryCardView } from '@/features/gallery/galleryView'
import { GalleryViewToggle } from '@/features/gallery/components/GalleryViewToggle'
import { NovelCreateDialog as NovelCreateModal } from './NovelCreateDialog'
import { NovelImportDialog } from './NovelImportDialog'
import { NovelPendingLifecycle } from './NovelPendingLifecycle'
import { NovelPendingCreations } from './NovelPendingCreations'
import { NovelCopyModal } from './NovelCopyModal'
import { NovelPendingCopies } from './NovelPendingCopies'
import { useNovelCopies } from '../hooks/useNovelCopies'
import { NovelLibraryFilters } from './NovelLibraryFilters'
import { useNovelErases } from '../hooks/useNovelErases'
import { NovelEraseModal } from './NovelEraseModal'
import { NovelPendingErases } from './NovelPendingErases'
import { useNovelLifecycleRetention } from '../hooks/useNovelLifecycleRetention'
import { apiStorageOrigin } from '@/shared/workspaceStorage'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'

interface ActionNotice {
    tone: 'success' | 'error'
    title: string
    message?: string
}

export function NovelGalleryPage() {
    const { workspaceEpoch } = useWorkspace()
    return <NovelGalleryScope key={workspaceEpoch} />
}

function NovelGalleryScope(){
    const [trashed,setTrashed]=useState(false)
    const [filters,setFilters]=useState<StoryLibraryFilters>({})
    return <NovelGalleryView key={String(trashed)} trashed={trashed} setTrashed={setTrashed} filters={filters} setFilters={(next)=>setFilters((current)=>canonicalJson(current)===canonicalJson(next)?current:next)}/>
}
function NovelGalleryView({trashed,setTrashed,filters,setFilters}:{trashed:boolean;setTrashed:(value:boolean)=>void;filters:StoryLibraryFilters;setFilters:(value:StoryLibraryFilters)=>void}) {
    const { t } = useTranslation()
    const { api,selectedWorkspace,capture,isCurrent:workspaceCurrent }=useWorkspace()
    const mounted=useRef(true)
    useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
    const isCurrent=(scope:Parameters<typeof workspaceCurrent>[0])=>mounted.current&&workspaceCurrent(scope)
    const galleryConfig = useMemo(() => getNovelGalleryConfig(t, api,trashed,filters), [api, t,trashed,filters])
    const { setPage } = useNavigation()
    const auth = useAuth(), { isAuthenticated, openLoginModal } = auth
    const gallery = useCardGallery<NovelGalleryItem>(galleryConfig, undefined, { enabled: isAuthenticated && api !== null,resetKey:canonicalJson(filters) })
    const observedScope = capture(), observedStories = useMemo(() => gallery.items.map((item) => item.source), [gallery.items])
    const retainedLifecycle = useNovelLifecycleRetention({
        key: JSON.stringify([auth.accountKey, auth.authEpoch, observedScope]),
        scope: isAuthenticated && auth.userHash && observedScope?.workspaceId ? { apiOrigin: apiStorageOrigin(API_BASE_URL), userHash: auth.userHash, workspaceId: observedScope.workspaceId } : null,
        current: () => isCurrent(observedScope),
    }, observedStories, null)
    const [layoutView, setLayoutView] = useGalleryView()
    const { createStory,openStory,deleteStory,storyLifecycle,novelCreations,forgetErasedStory,pendingStoryLifecycle }=useData()
    const readOnly = useWorkspaceReadOnly()
    const copies=useNovelCopies(readOnly)
    const [copySource,setCopySource]=useState<{id:string;title:string}|null>(null)
    const [eraseSource,setEraseSource]=useState<{id:string;title:string}|null>(null)
    const searchRef=useRef<HTMLInputElement>(null)
    const erases=useNovelErases(readOnly,(id)=>{forgetErasedStory(id);gallery.removeItem(id)})
    const eraseResolved=()=>{
        const scope=capture(),trigger=document.activeElement
        setEraseSource(null);gallery.refresh()
        requestAnimationFrame(()=>{if(isCurrent(scope)&&(document.activeElement===trigger||document.activeElement===document.body))searchRef.current?.focus()})
    }


    const [createOpen, setCreateOpen] = useState(false)
    const [importOpen, setImportOpen] = useState(false)
    const [creating, setCreating] = useState(false)
    const [openingId, setOpeningId] = useState<string | null>(null)
    const [pendingDelete, setPendingDelete] = useState<NovelGalleryItem | null>(null)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null)

    const requireAuth = (action: () => void) => {
        if (!isAuthenticated) {
            openLoginModal()
            return
        }
        action()
    }

    /** A write: refused with the archived message while the workspace is archived. */
    const requireWritable = (action: () => void) => {
        if (readOnly) {
            setActionNotice({ tone: 'error', title: t(ARCHIVED_WORKSPACE_MESSAGE_KEY) })
            return
        }
        requireAuth(action)
    }

    const openNovel = (item: Pick<NovelGalleryItem, 'id'>) => {
        requireAuth(() => {
            if (openingId) return
            const scope = capture()
            setOpeningId(item.id)
            openStory({ id: item.id })
                .then(() => {
                    if (isCurrent(scope)) setPage('story')
                })
                .catch((error) => {
                    console.error('Failed to open novel:', error)
                    if (!isCurrent(scope)) return
                    setActionNotice({ tone: 'error', title: t('novelGallery.notice.openFailed'), message: t('novelGallery.notice.tryAgain') })
                })
                .finally(() => {
                    if (isCurrent(scope)) setOpeningId(null)
                })
        })
    }

    const handleCreate = async (request: StoryCreateRequest) => {
        if (readOnly) return
        const scope = capture()
        setCreating(true)
        try {
            await createStory(request)
            if (!isCurrent(scope)) return
            setCreateOpen(false)
            setPage('story')
        } catch (error) {
            console.error('Failed to create novel:', error)
            if (!isCurrent(scope)) return
            setActionNotice({ tone: 'error', title: t('novelGallery.notice.createFailed'), message: t('novelGallery.notice.tryAgain') })
            throw error
        } finally {
            if (isCurrent(scope)) setCreating(false)
        }
    }

    const confirmDelete = async () => {
        const target = pendingDelete
        setPendingDelete(null)
        if (!target || readOnly) return
        const scope = capture()
        setDeletingId(target.id)
        try {
            await deleteStory(target.id)
            if (isCurrent(scope)) gallery.removeItem(target.id)
        } catch (error) {
            console.error('Failed to delete novel:', error)
            if (isCurrent(scope)) setActionNotice({ tone: 'error', title: t('novelGallery.notice.deleteFailed'), message: t('novelGallery.notice.tryAgain') })
        } finally {
            if (isCurrent(scope)) setDeletingId(null)
        }
    }

    const [pendingArchive,setPendingArchive]=useState<NovelGalleryItem|null>(null)
    const changeState=async(item:NovelGalleryItem,action:'restore'|'archive'='restore')=>{
        setPendingArchive(null)
        if(readOnly)return
        const owner=capture()
        setDeletingId(item.id)
        try{await storyLifecycle(item.id,action)
            if(isCurrent(owner)) {
                if(trashed) gallery.removeItem(item.id)
                else gallery.refresh()
            }}
        catch{if(isCurrent(owner))setActionNotice({tone:'error',title:t('novelEditor.structure.failed')})}
        finally{if(isCurrent(owner))setDeletingId(null)}
    }
    const optionsFor = (item: NovelGalleryItem): CardOption[] => [
        {
            type: 'custom',
            icon: <Icon icon={BookOpenText} size={15} />,
            label: t('novelGallery.actions.open'),
            onClick: () => openNovel(item),
        },
        {
            type:'custom',icon:<Icon icon={Copy} size={15}/>,label:t('novelEditor.copyNovel.title'),
            onClick:()=>requireWritable(()=>setCopySource({id:item.id,title:item.title})),disabled:readOnly||copies.hasPending(item.id)||erases.hasPending(item.id),
        },
        ...(!trashed?[{
            type:'custom' as const,icon:<Icon icon={item.source.status==='archived'?ArchiveRestore:Archive} size={15}/>,
            label:t('novelWriting.library.'+(item.source.status==='archived'?'restore':'archive')),
            onClick:()=>requireWritable(()=>{if(item.source.status==='archived')void changeState(item);else setPendingArchive(item)}),
            disabled:readOnly||erases.hasPending(item.id)||copies.hasPending(item.id)||!!pendingStoryLifecycle?.some(row=>row.storyId===item.id),
        }]:[]),
        {
            type: 'custom',
            icon: <Icon icon={Trash2} size={15} />,
            label: trashed?t('novelEditor.structure.restore'):t('novelEditor.structure.trash'),
            onClick: () => requireWritable(() => {if(trashed)void changeState(item);else setPendingDelete(item)}),
            disabled: readOnly||erases.hasPending(item.id),
            danger: !trashed,
        },
        ...(trashed?[{
            type:'custom' as const,icon:<Icon icon={Trash2} size={15}/>,label:t('novelEditor.erasure.action'),danger:true,
            onClick:()=>requireWritable(()=>setEraseSource({id:item.id,title:item.title})),
            disabled:readOnly||!forgetErasedStory||erases.hasPending(item.id)||copies.hasPending(item.id)||Boolean(pendingStoryLifecycle?.some((record)=>record.storyId===item.id)),
        }]:[]),
    ]

    const l=(key:string)=>t('novelWriting.library.'+key)
    const hasQuery = gallery.query.trim().length > 0
    const hasFilters=Object.keys(filters).length>0
    const searchLabel=filters.searchIn&&filters.searchIn!=='all'?t('novelEditor.library.search.'+filters.searchIn):galleryConfig.searchPlaceholder

    const books=gallery.items.filter(item=>!erases.isErased(item.id))
    const lead=!trashed&&!hasQuery&&!hasFilters&&!gallery.loading&&!gallery.error ?
        books.find(item=>item.source.status!=='archived') : undefined
    const others=books.filter(item=>item!==lead)
    const emptyAction: ReactNode = hasQuery||hasFilters ? (
        <Button variant="secondary" size="sm" onClick={() => {gallery.setQuery('');setFilters({})}}>
            {hasFilters?t('novelEditor.library.reset'):t('novelGallery.actions.clearSearch')}
        </Button>
    ) : trashed?null:(
        <Button
            variant="primary"
            size="sm"
            iconLeft={<Icon icon={Plus} size={16} />}
            onClick={() => requireWritable(() => setCreateOpen(true))}
            disabled={readOnly}
        >
            {galleryConfig.createLabel}
        </Button>
    )

    return (
        <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6 px-4 pb-20 pt-6 sm:px-8 lg:pt-10">
            <PageHeader
                eyebrow={selectedWorkspace?.name??galleryConfig.eyebrow}
                title={galleryConfig.title}
                size="lg"
                actions={
                    <div className="flex flex-wrap items-center gap-3">
                        <DeviceCopies/>
                        <AskAssistantButton />
                        <Button
                            variant="secondary"
                            iconLeft={<Icon icon={FileUp} size={16} />}
                            onClick={() => requireWritable(() => setImportOpen(true))}
                            disabled={readOnly}
                            className="shrink-0"
                        >
                            {t('novelEditor.import.action')}
                        </Button>
                        <Button
                            variant="primary"
                            iconLeft={<Icon icon={Plus} size={16} />}
                            onClick={() => requireWritable(() => setCreateOpen(true))}
                            disabled={readOnly}
                            className="shrink-0"
                        >
                            {galleryConfig.createLabel}
                        </Button>
                    </div>
                }
            />

            {lead&&<ResumeBook lead={lead} disabled={!!openingId||deletingId===lead.id} readOnly={readOnly}
                optionsFor={optionsFor} onOpen={()=>openNovel(lead)}/>}

            <div className="flex flex-wrap items-center gap-3 border-b border-line-faint pb-5">
                <Select className="w-full sm:w-44" aria-label={t('novelEditor.structure.libraryView')} value={trashed?'trash':'library'} onChange={(value)=>setTrashed(value==='trash')} options={[
                    {value:'library',label:t('novelEditor.structure.library')},{value:'trash',label:t('novelEditor.library.trash')},
                ]}/>
                <GalleryViewToggle value={layoutView} onChange={setLayoutView} className="shrink-0" />
                <NovelLibraryFilters value={filters} onChange={setFilters} disabled={!isAuthenticated||!api}/>
                <div className="relative flex w-full items-center sm:ml-auto sm:w-80 sm:max-w-full">
                    <span className="pointer-events-none absolute left-3 flex items-center text-parchment-400">
                        <Icon icon={Search} size={16} />
                    </span>
                    <input
                        ref={searchRef}
                        type="search"
                        value={gallery.query}
                        onChange={(e) => gallery.setQuery(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') gallery.setQuery('')
                        }}
                        placeholder={searchLabel}
                        aria-label={searchLabel}
                        className={`${controlClass} rounded-full pl-10 ${gallery.searching && hasQuery ? 'pr-16' : 'pr-12'}`}
                        data-testid="gallery-search-input"
                    />
                    {gallery.searching && (
                        <Loader2
                            className={`absolute ${hasQuery ? 'right-12' : 'right-4'} animate-spin text-ember-500`}
                            size={16}
                            aria-hidden="true"
                            data-testid="gallery-search-spinner"
                        />
                    )}
                    {hasQuery && (
                        <IconButton
                            size="sm"
                            onClick={() => gallery.setQuery('')}
                            label={t('novelGallery.actions.clearSearch')}
                            className="absolute right-2"
                            data-testid="gallery-search-clear"
                        >
                            <Icon icon={X} size={16} />
                        </IconButton>
                    )}
                </div>
            </div>

            <NovelPendingLifecycle readOnly={readOnly} onResolved={gallery.refresh}/>
            {!createOpen&&<NovelPendingCreations onResolved={gallery.refresh}/>}
            <NovelPendingCopies copies={copies} onResolved={gallery.refresh}/>
            <NovelPendingErases key={erases.scopeKey} erases={erases} onResolved={eraseResolved}/>
            {gallery.error && (
                <div
                    className="flex items-center justify-between gap-4 rounded-lg border border-blood-500/30 bg-blood-500/10 px-4 py-3 font-ui text-sm text-parchment-200"
                    role="alert"
                >
                    <span>{gallery.error}</span>
                    <Button variant="secondary" size="sm" onClick={gallery.refresh}>
                        {t('novelGallery.actions.retry')}
                    </Button>
                </div>
            )}

            <Toast
                open={Boolean(actionNotice)}
                tone={actionNotice?.tone ?? 'success'}
                title={actionNotice?.title}
                message={actionNotice?.message}
                autoCloseMs={actionNotice?.tone === 'success' ? 3200 : false}
                onClose={() => setActionNotice(null)}
            />

            {retainedLifecycle.failed && <Callout tone="warning" role="status">{t('novelEditor.deviceCache.lifecycleRetentionFailed')}</Callout>}
            {(!gallery.error || books.length > 0) && (!lead||others.length>0||gallery.hasMore) && <CardGrid
                items={others}
                layout={cardGridLayout(layoutView)}
                density={cardGridDensity(layoutView)}
                getItemKey={(item) => item.id}
                loading={gallery.loading}
                renderSkeleton={() => (
                    <GalleryCardSkeleton
                        view={galleryCardView(layoutView)}
                        size={cardGridDensity(layoutView) === 'compact' ? 'compact' : 'default'}
                    />
                )}
                hasMore={gallery.hasMore}
                loadingMore={gallery.loadingMore}
                onLoadMore={gallery.loadMore}
                emptyStateTitle={hasQuery||hasFilters?galleryConfig.noMatchTitle:trashed?t('novelEditor.structure.emptyTrash'):galleryConfig.emptyTitle}
                emptyStateDescription={hasQuery||hasFilters?galleryConfig.noMatchDescription:trashed?t('novelEditor.structure.trashHelp'):galleryConfig.emptyDescription}
                emptyStateAction={emptyAction}
                data-testid="gallery-grid-novel"
                renderCard={(item) => (
                    <GalleryCard
                        id={item.id}
                        view={galleryCardView(layoutView)}
                        title={item.title}
                        badge={item.source.source.kind==='blank'?t('novelEditor.structure.statuses.'+item.source.status):item.badge}
                        tags={item.tags}
                        imageUrl={item.imageUrl}
                        deleting={deletingId === item.id}
                        onClick={() => openNovel(item)}
                        actionLabel={t('novelGallery.actions.openNamed', { title: item.title })}
                        options={optionsFor(item)}
                    />
                )}
            />}

            <ConfirmDialog visible={!!pendingArchive&&!readOnly}
                title={l('archive')} message={t('novelWriting.library.confirmArchive',{title:pendingArchive?.title})}
                confirmLabel={l('archive')} onConfirm={()=>{if(pendingArchive)void changeState(pendingArchive,'archive')}} onCancel={()=>setPendingArchive(null)}/>
            <ConfirmDialog
                visible={pendingDelete !== null && !readOnly}
                title={t('novelEditor.structure.trash')}
                message={pendingDelete ? pendingDelete.title+' · '+t('novelEditor.structure.lifecycleHelp') : ''}
                confirmLabel={t('novelEditor.structure.trash')}
                variant="danger"
                onConfirm={() => void confirmDelete()}
                onCancel={() => setPendingDelete(null)}
            />

            <NovelCreateModal
                open={createOpen && !readOnly}
                creating={creating}
                onClose={() => setCreateOpen(false)}
                onCreate={handleCreate}
                blocked={novelCreations?.items.some((item)=>!item.write.ack&&!item.write.rejected)}
                recovery={<NovelPendingCreations onResolved={gallery.refresh}/>}
            />
            {importOpen&&!readOnly&&<NovelImportDialog open onClose={()=>setImportOpen(false)} onImported={(id)=>{
                setImportOpen(false);gallery.refresh()
                openNovel({id})
            }}/>}
            {eraseSource&&<NovelEraseModal key={eraseSource.id} source={eraseSource} erases={erases} onClose={()=>setEraseSource(null)} onErased={eraseResolved}/>}
            {copySource&&!readOnly&&<NovelCopyModal key={copySource.id} source={copySource} copies={copies} onClose={()=>setCopySource(null)} onCopied={gallery.refresh}/>}
        </div>
    )
}

function ResumeBook({lead,disabled,readOnly,onOpen,optionsFor}:{
    lead:NovelGalleryItem
    disabled:boolean
    readOnly:boolean
    onOpen:()=>void
    optionsFor:(item:NovelGalleryItem)=>CardOption[]
}) {
    const {t}=useTranslation()
    const l=(key:string)=>t('novelWriting.library.'+key)
    return (
    <section className="relative isolate overflow-hidden rounded-xl border border-line bg-ink-900">
        {lead.imageUrl?
            <AuthenticatedImage src={lead.imageUrl} alt={lead.source.details.coverAlt??''}
                className="absolute inset-y-0 right-0 -z-20 h-full w-2/3 object-cover opacity-85"/>:
            <img src={featureArt.novel} alt="" className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-center opacity-55 sm:w-2/3 sm:opacity-95"/>}
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-r from-ink-900 via-ink-900/90 to-ink-900/10 sm:via-ink-900/75"/>
        <div className="flex min-h-60 max-w-2xl flex-col items-start justify-center gap-3 p-6 sm:min-h-72 sm:p-10">
            <div className="flex items-center gap-2 font-ui text-label font-semibold text-ember-300">
                <Icon icon={Feather} size={16}/>{l('recent')}
            </div>
            <h2 className="max-w-full text-balance font-display text-h1 font-semibold leading-tight text-fg [overflow-wrap:anywhere]">
                <button type="button" disabled={disabled} className="text-left enabled:cursor-pointer enabled:hover:text-ember-300" onClick={onOpen} data-testid="gallery-card">{lead.title}</button>
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-fg-muted">
                {lead.source.source.kind!=='blank'&&<span>{lead.badge}</span>}
                {lead.tags.map(tag=><span key={tag}>{tag}</span>)}
            </div>
            <ResumeScene key={lead.id} id={lead.id}/>
            <div className="mt-3 flex items-center gap-3">
                <Button variant="secondary" iconRight={<Icon icon={ArrowRight} size={16}/>} disabled={disabled} onClick={onOpen}>
                    {l(readOnly?'open':'resume')}
                </Button>
                <CardOptions options={optionsFor(lead)} aria-label={t('galleryCard.actions',{title:lead.title})}/>
            </div>
        </div>
    </section>
    )
}

/** Resume from the same scene that DataProvider will open. The list endpoint
 * is metadata-only. Request a single verified excerpt for this book. */
function ResumeScene({id}:{id:string}) {
    const {api}=useWorkspace()
    const scope=useWorkspaceStorageScope()
    const [sample,setSample]=useState<{title:string;text:string}>()
    useEffect(()=>{
        if (!api||!scope) return
        const signal=new AbortController()
        const key=workspaceStorageKey('magic-worlds:novel-view:v1:'+id,scope)
        const load=async()=>{
            const index=await api.getStoryStudioIndex(id,{signal:signal.signal})
            const scene=initialStudioScene(index,readStudioSelection(key))
            if (!scene||signal.signal.aborted) return
            const page=await api.getStoryStudioExcerpts(index,[scene],{signal:signal.signal})
            if (!signal.signal.aborted) setSample({title:scene.title,text:page.items.find(item=>item.sceneId===scene.id)?.text??''})
        }
        void load().catch(()=>{ /* A preview is optional, opening always rechecks the saved book. */ })
        return ()=>signal.abort()
    },[id,scope,api])
    return sample ? <p className="line-clamp-2 max-w-prose font-narrative text-body text-parchment-100 [overflow-wrap:anywhere]">
        <span className="italic text-fg-muted">{sample.title}</span>{sample.text&&' — '+sample.text}
    </p>:null
}
