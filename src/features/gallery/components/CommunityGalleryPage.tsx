import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Community — public cards. The route decides the view (`communityUrl.ts`):
 * the index shows one shelf per card type, `card_type=` browses every public
 * card of one type with search and paging, and `card=` opens one card's
 * preview over either. Nothing here reads the workspace: an import asks
 * `useCardImport` for its destination when the viewer chooses one.
 */
import { useEffect, useEffectEvent, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Gem, Globe, Import, Loader2, RefreshCw, Search, Swords, UserCircle, Users, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useNavigation } from '@/app/hooks'
import { apiService } from '@/infrastructure/api'
import { CardGrid, GalleryCard, GalleryCardSkeleton } from '@/ui/components'
import { Button, Callout, Chip, controlClass, cx, Icon, IconButton, PageHeader, SectionHeader, Toast } from '@/ui/primitives'
import { isAdventuresFeatureEnabled } from '@/shared/featureFlags'
import { buildCommunityHash, COMMUNITY_INDEX, parseCommunityHash } from '../communityUrl'
import { publicConfigFor, publicItems, type GalleryItem, type GalleryType } from '../galleryConfig'
import { cardGridDensity, cardGridLayout, galleryCardView, type GalleryView } from '../galleryView'
import { useCardGallery } from '../hooks/useCardGallery'
import { useCardImport, useGalleryCardPreview } from '../hooks/useCardImport'
import { useGalleryView } from '../hooks/useGalleryView'
import { CardImportOverlays } from './CardImportOverlays'
import { GalleryViewToggle } from './GalleryViewToggle'

interface CommunitySectionMeta {
    type: GalleryType
    icon: LucideIcon
}

const COMMUNITY_SECTIONS: CommunitySectionMeta[] = [
    { type: 'character', icon: Users },
    { type: 'persona', icon: UserCircle },
    { type: 'world', icon: Globe },
    { type: 'item', icon: Gem },
    { type: 'adventure', icon: Swords },
]

function playlistCardType(type: GalleryType) {
    return type === 'adventure' ? 'adventure_template' : type === 'persona' ? 'character' : type
}

export function CommunityGalleryPage() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { currentHash, setPage, replaceHash } = useNavigation()
    const route = parseCommunityHash(currentHash) ?? COMMUNITY_INDEX
    const importHook = useCardImport()
    const preview = useGalleryCardPreview()
    const { setActionNotice } = importHook
    const { open: openPreview, close: closePreview } = preview
    const sections = COMMUNITY_SECTIONS.filter((section) => section.type !== 'adventure' || isAdventuresFeatureEnabled())

    // A linked card is public content: it is read from the public catalog, whatever the workspace.
    const linkedType = route.card?.cardType ?? null
    const linkedId = route.card?.cardId ?? null
    const showLinked = useEffectEvent((item: GalleryItem) => openPreview(item))
    const failLinked = useEffectEvent(() => {
        setActionNotice({
            tone: 'error',
            title: t('gallery.action.sharedOpenFailed'),
            message: t('gallery.action.sharedOpenBody'),
        })
        // Nothing opened: the link is dropped so a reload does not fail again.
        replaceHash(buildCommunityHash({ type: route.type }))
    })
    useEffect(() => {
        if (!linkedType || !linkedId) return
        let cancelled = false
        void apiService.getPublicCard(linkedType, linkedId).then(
            (raw) => {
                if (cancelled) return
                const item = publicItems(raw)[0]
                if (item) showLinked(item)
                else failLinked()
            },
            (error) => {
                if (cancelled) return
                console.error('Failed to open public card:', error)
                failLinked()
            },
        )
        return () => {
            cancelled = true
        }
    }, [linkedId, linkedType])

    const browse = (type: GalleryType | null) => setPage('community', { hash: buildCommunityHash({ type }) })
    const closeLinkedPreview = () => {
        closePreview()
        // The link is spent: a reload or Back must not open the preview again.
        if (route.card) replaceHash(buildCommunityHash({ type: route.type }))
    }
    const onImport = (item: GalleryItem) => void importHook.requestImport({ kind: 'clone', item })

    return (
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-8 px-5 py-8 sm:px-8 sm:py-10">
            <PageHeader
                eyebrow={t('gallery.community')}
                title={route.type ? t(`gallery.type.${route.type}.title`) : t('gallery.communityTitle')}
                subtitle={t('gallery.communitySubtitle')}
                size="lg"
            />

            <nav className="flex flex-wrap gap-2" aria-label={t('library.type.label')}>
                <Chip active={route.type === null} aria-pressed={route.type === null} onClick={() => browse(null)}>
                    {t('library.type.all')}
                </Chip>
                {sections.map((section) => (
                    <Chip
                        key={section.type}
                        active={route.type === section.type}
                        aria-pressed={route.type === section.type}
                        icon={<Icon icon={section.icon} size={13} />}
                        onClick={() => browse(section.type)}
                    >
                        {t(`gallery.type.${section.type}.title`)}
                    </Chip>
                ))}
            </nav>

            <Toast
                open={Boolean(importHook.actionNotice)}
                tone={importHook.actionNotice?.tone ?? 'success'}
                title={importHook.actionNotice?.title}
                message={importHook.actionNotice?.message}
                autoCloseMs={importHook.actionNotice?.tone === 'success' ? 3200 : false}
                onClose={() => importHook.setActionNotice(null)}
            />

            {route.type ? (
                <CommunityTypeBrowse
                    key={route.type}
                    type={route.type}
                    importingKey={importHook.importingKey}
                    onImport={onImport}
                    onPreview={preview.open}
                />
            ) : (
                <div className="flex flex-col gap-9">
                    {sections.map((section) => (
                        <CommunityGallerySection
                            key={section.type}
                            section={section}
                            importingKey={importHook.importingKey}
                            onImport={onImport}
                            onPreview={preview.open}
                            onViewAll={() => browse(section.type)}
                        />
                    ))}
                </div>
            )}

            <CardImportOverlays
                importHook={importHook}
                previewItem={preview.previewItem}
                onClosePreview={closeLinkedPreview}
            />
        </div>
    )
}

interface PublicCardProps {
    item: GalleryItem
    view?: GalleryView
    importingKey: string | null
    onImport: (item: GalleryItem) => void
    onPreview: (item: GalleryItem) => void
    onTagClick?: (tag: string) => void
}

/** One public card: opens its preview, and offers the import in its footer. */
function PublicCard({ item, view, importingKey, onImport, onPreview, onTagClick }: PublicCardProps) {
    const { t } = useTranslation()
    const importing = importingKey === `${item.backendType}:${item.id}`
    const alreadyImported = Boolean(item.resource?.already_imported)
    return (
        <GalleryCard
            id={item.id}
            view={view ? galleryCardView(view) : undefined}
            title={item.title}
            badge={alreadyImported ? t('gallery.alreadyImported') : item.badge ?? item.originalCreatorName ?? undefined}
            eyebrow={item.eyebrow}
            description={item.description}
            tags={item.tags}
            imageUrl={item.imageUrl}
            themeSongUrl={item.themeSongUrl}
            cardType={playlistCardType(item.galleryType)}
            cardId={item.id}
            onClick={() => onPreview(item)}
            actionLabel={t('gallery.preview.previewAction', { title: item.title })}
            onTagClick={onTagClick}
            footer={
                <Button
                    variant={alreadyImported ? 'secondary' : 'primary'}
                    size="sm"
                    full
                    iconLeft={
                        importing ? (
                            <Icon icon={Loader2} size={15} className="animate-spin" />
                        ) : (
                            <Icon icon={Import} size={15} />
                        )
                    }
                    disabled={importingKey !== null}
                    onClick={() => onImport(item)}
                >
                    {importing
                        ? t('gallery.importing')
                        : alreadyImported
                          ? t('gallery.preview.importCopy')
                          : t('gallery.import')}
                </Button>
            }
        />
    )
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
    const { t } = useTranslation()
    return (
        <Callout
            tone="danger"
            role="alert"
            action={
                <Button variant="secondary" size="sm" iconLeft={<Icon icon={RefreshCw} size={14} />} onClick={onRetry}>
                    {t('gallery.retry')}
                </Button>
            }
        >
            {message}
        </Callout>
    )
}

type CardHandlers = Pick<PublicCardProps, 'importingKey' | 'onImport' | 'onPreview'>

/** Every public card of one type: server search and paging. */
function CommunityTypeBrowse({ type, ...handlers }: { type: GalleryType } & CardHandlers) {
    useFeatureFlags()
    const { t } = useTranslation()
    const config = useMemo(() => publicConfigFor(type), [type])
    const gallery = useCardGallery(config)
    const [layoutView, setLayoutView] = useGalleryView()
    const hasQuery = gallery.query.trim().length > 0
    const searchPlaceholder = t(`gallery.type.${type}.publicSearch`)
    const emptyAction: ReactNode = hasQuery ? (
        <Button variant="secondary" size="sm" onClick={() => gallery.setQuery('')}>
            {t('gallery.clearSearch')}
        </Button>
    ) : (
        <Button variant="secondary" size="sm" onClick={gallery.refresh}>
            {t('gallery.refresh')}
        </Button>
    )

    return (
        <section className="flex flex-col gap-6" aria-label={t(`gallery.type.${type}.title`)}>
            <div className="flex flex-wrap items-center gap-3 border-b border-line-faint pb-5">
                <div className="relative flex w-full items-center sm:w-80 sm:max-w-full">
                    <span className="pointer-events-none absolute left-3 flex items-center text-parchment-400">
                        <Icon icon={Search} size={16} />
                    </span>
                    <input
                        type="search"
                        value={gallery.query}
                        onChange={(event) => gallery.setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') gallery.setQuery('')
                        }}
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        className={cx(controlClass, 'rounded-full pl-10', gallery.searching && hasQuery ? 'pr-16' : 'pr-12')}
                        data-testid="community-search-input"
                    />
                    {gallery.searching && (
                        <Loader2
                            className={cx('absolute animate-spin text-ember-500', hasQuery ? 'right-12' : 'right-4')}
                            size={16}
                            aria-hidden="true"
                        />
                    )}
                    {hasQuery && (
                        <IconButton size="sm" onClick={() => gallery.setQuery('')} label={t('gallery.clearSearch')} className="absolute right-2">
                            <Icon icon={X} size={16} />
                        </IconButton>
                    )}
                </div>
                <GalleryViewToggle value={layoutView} onChange={setLayoutView} className="shrink-0 sm:ml-auto" />
            </div>

            {gallery.error && <LoadError message={gallery.error} onRetry={gallery.refresh} />}

            <CardGrid
                items={gallery.items}
                layout={cardGridLayout(layoutView)}
                density={cardGridDensity(layoutView)}
                getItemKey={(item) => item.id}
                loading={gallery.loading}
                renderSkeleton={() => <GalleryCardSkeleton view={galleryCardView(layoutView)} />}
                hasMore={gallery.hasMore}
                loadingMore={gallery.loadingMore}
                onLoadMore={gallery.loadMore}
                emptyStateTitle={t(`gallery.type.${type}.${hasQuery ? 'publicNoMatchTitle' : 'publicEmptyTitle'}`)}
                emptyStateDescription={hasQuery ? t('gallery.noMatchDescription') : t('gallery.publicEmptyDescription')}
                emptyStateAction={emptyAction}
                showEmptyState={!gallery.error}
                data-testid={`community-browse-${type}`}
                renderCard={(item) => <PublicCard item={item} view={layoutView} onTagClick={gallery.setQuery} {...handlers} />}
            />
            {/* Explicit paging next to the scroll trigger (keyboard and screen-reader users). */}
            {gallery.hasMore && gallery.items.length > 0 && (
                <div className="flex justify-center">
                    <Button variant="secondary" onClick={gallery.loadMore} disabled={gallery.loadingMore}>
                        {gallery.loadingMore ? t('library.loadingMore') : t('library.loadMore')}
                    </Button>
                </div>
            )}
        </section>
    )
}

/** The index shelf of one type: its newest public cards and the way into the full browse. */
function CommunityGallerySection({
    section,
    onViewAll,
    ...handlers
}: { section: CommunitySectionMeta; onViewAll: () => void } & CardHandlers) {
    useFeatureFlags()
    const { t } = useTranslation()
    const config = useMemo(() => publicConfigFor(section.type), [section.type])
    const gallery = useCardGallery(config, 10)
    const sectionLabel = t(`gallery.type.${section.type}.title`)

    return (
        <section className="flex flex-col gap-3" aria-labelledby={`community-${section.type}`}>
            <SectionHeader
                icon={section.icon}
                title={<span id={`community-${section.type}`}>{sectionLabel}</span>}
                right={
                    <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={onViewAll} aria-label={`${t('gallery.viewAll')}: ${sectionLabel}`}>
                            {t('gallery.viewAll')}
                        </Button>
                    </div>
                }
            />
            {gallery.error && <LoadError message={gallery.error} onRetry={gallery.refresh} />}
            <CardGrid
                items={gallery.items}
                layout="rail"
                fadeEdges
                loading={gallery.loading}
                loadingComponent={<div className="w-full max-w-xs"><GalleryCardSkeleton /></div>}
                showEmptyState={!gallery.loading && !gallery.error}
                emptyStateTitle={t(`gallery.type.${section.type}.publicEmptyTitle`)}
                emptyStateDescription={t('gallery.publicEmptyDescription')}
                getItemKey={(item) => item.id}
                data-testid={`community-gallery-${section.type}`}
                renderCard={(item) => <PublicCard item={item} {...handlers} />}
            />
        </section>
    )
}
