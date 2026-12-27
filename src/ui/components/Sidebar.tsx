import { readPreference, writePreference } from '@/utils/browserPreferences'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * App sidebar — Reverie. A slim, full-height rail (replaces the top header):
 * brand, workspace and the collapse toggle in one header row (fixed), primary
 * nav + collapsible groups in the middle (the only scrolling zone), and the
 * account's utilities at the bottom (fixed): notifications, tasks, service
 * status and the account menu.
 *
 * The ember fill means one thing here: the page you are on. Menus that are open
 * and a healthy service stay neutral.
 *
 * The inner `SidebarShell` renders the three zones and is shared by two hosts:
 * the docked `<Sidebar/>` (responsive rail, `hidden lg:flex`) and the mobile
 * `SidebarNavDrawer` (`variant="panel"` — always labelled/expanded).
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
    AudioLines,
    BookOpen,
    BookOpenText,
    Bell,
    ChevronDown,
    FileText,
    Flame,
    House,
    Images,
    Palette,
    Library,
    ListChecks,
    MessageCircle,
    MessageSquareText,
    PanelLeftClose,
    PanelLeftOpen,
    Phone,
    Swords,
    Users,
    LogIn,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PageType } from '../../shared'
import { isPageFeatureEnabled } from '../../shared/featureFlags'
import { useNavigation, useAuth, useBackgroundTasks, useApiStatus } from '../../app/hooks'
import { WorkspaceSwitcher } from '../../features/workspaces/components/WorkspaceSwitcher'
import { useNotificationBadge } from '@/features/notifications/useNotificationBadge'
import { pageHash } from '@/features/gallery/galleryLinks'
import { modifierKeyLabel } from '@/features/docs/hooks/useDocsSearch'
import { Button, Eyebrow, Icon, Tooltip, cx, useIsDesktop } from '../primitives'
import { ApiStatusMonitor } from './ApiStatusMonitor'
import { SidebarAccountMenu } from './SidebarAccountMenu'
import { RAIL_CONTROL, railCount, railLabel, railLayout, railSlot, railTone } from './sidebarRail'

interface RailItem {
    page: PageType
    labelKey: string
    icon: LucideIcon
}

interface NavGroup {
    /** stable id — keys the collapse state in localStorage + the aria-controls target */
    id: string
    labelKey: string
    items: RailItem[]
}

// Always-visible top anchors: discovery entry points with no group header.
// Library is globally available; product previews have their own active guards.
const NAV_PRIMARY: RailItem[] = [
    { page: 'landing', labelKey: 'sidebar.nav.landing', icon: House },
    { page: 'library', labelKey: 'library.nav', icon: Library },
    { page: 'community', labelKey: 'sidebar.nav.community', icon: Users },
    { page: 'assistant', labelKey: 'sidebar.nav.assistant', icon: MessageSquareText },
]

// Collapsible sections, one per job: sessions to resume, tools that make
// things, and stored material. The creators stay reachable from the dashboard
// AccessMenu and each gallery's "New …" button. Guests don't see these groups:
// every entry lists the visitor's own sessions or work.
const NAV_GROUPS: NavGroup[] = [
    {
        id: 'play',
        labelKey: 'sidebar.group.play',
        items: [
            { page: 'chatroom', labelKey: 'sidebar.nav.chatroom', icon: MessageCircle },
            { page: 'active-adventures', labelKey: 'sidebar.nav.activeAdventures', icon: Swords },
            { page: 'calls', labelKey: 'sidebar.nav.calls', icon: Phone },
        ],
    },
    {
        id: 'create',
        labelKey: 'sidebar.group.create',
        items: [
            { page: 'gallery-stories', labelKey: 'sidebar.nav.stories', icon: BookOpenText },
            { page: 'chara-studio', labelKey: 'charaStudio.title', icon: Palette },
            { page: 'voice-studio', labelKey: 'sidebar.nav.voices', icon: AudioLines },
        ],
    },
    {
        id: 'assets',
        labelKey: 'sidebar.group.assets',
        items: [
            { page: 'gallery-lorebooks', labelKey: 'sidebar.nav.lorebooks', icon: BookOpen },
            { page: 'gallery-resources', labelKey: 'sidebar.nav.resources', icon: FileText },
            { page: 'gallery-media', labelKey: 'sidebar.nav.media', icon: Images },
        ],
    },
]

// The account's inbox. It sits in the footer beside Tasks: both report what
// happened while the visitor was elsewhere, neither is a session to resume.
const NOTIFICATIONS: RailItem = { page: 'notifications', labelKey: 'sidebar.nav.notifications', icon: Bell }

/** Items hidden behind a feature flag are filtered out before render. */
function isItemVisible(item: RailItem): boolean {
    return isPageFeatureEnabled(item.page)
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'magic-worlds-sidebar-collapsed'
const SIDEBAR_GROUPS_STORAGE_KEY = 'magic-worlds-sidebar-groups'
const BRAND = 'Reverie'

function scrollMainToTop() {
    document.querySelector<HTMLElement>('[data-app-main]')?.scrollTo({ top: 0, left: 0, behavior: 'auto' })
}

/** Cross-axis alignment for a zone/group — stretched in `panel`, centered/stretched on the rail. */
function zoneAlign(panel: boolean, collapsed: boolean): string {
    return panel ? 'items-stretch' : cx('items-center', collapsed ? 'lg:items-center' : 'lg:items-stretch')
}

/**
 * A plain left click navigates in place. A modified or middle click stays with
 * the browser, so a destination opens in a new tab or copies as a link.
 */
function isPlainClick(event: MouseEvent): boolean {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

function RailButton({
    label,
    collapsed = false,
    panel = false,
    onClick,
    children,
    trailing,
}: {
    label: string
    collapsed?: boolean
    panel?: boolean
    onClick: () => void
    children: ReactNode
    /** Shown after the label, e.g. a count. */
    trailing?: ReactNode
}) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onClick}
            className={cx(RAIL_CONTROL, railLayout(panel, collapsed), railTone('idle'))}
        >
            {children}
            <span className={railLabel(panel, collapsed)}>{label}</span>
            {trailing}
        </button>
    )
}

function NavItemLink({
    item,
    unread = 0,
    active,
    collapsed,
    panel,
    tooltipOnDesktop,
    onNavigate,
}: {
    item: RailItem
    unread?: number
    active: boolean
    collapsed: boolean
    panel: boolean
    tooltipOnDesktop: boolean
    onNavigate: () => void
}) {
    useFeatureFlags()
    const { t } = useTranslation()
    const label = unread > 0 ? t(item.labelKey) + ' · ' + t('sidebar.notifications.unreadCount', { count: unread }) : t(item.labelKey)
    return (
        <Tooltip label={label} disabled={!tooltipOnDesktop} wrapperClassName={railSlot(panel)}>
            <a
                href={pageHash(item.page)}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                    if (!isPlainClick(event)) return
                    event.preventDefault()
                    onNavigate()
                }}
                className={cx(RAIL_CONTROL, railLayout(panel, collapsed), railTone(active ? 'current' : 'idle'))}
            >
                {/* Active-location indicator bar — reads in both expanded and collapsed states. */}
                {active && (
                    <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 h-4.5 w-0.5 -translate-y-1/2 rounded-full bg-ember-400"
                    />
                )}
                <Icon icon={item.icon} size={18} className="shrink-0" />
                <span className={railLabel(panel, collapsed)}>{t(item.labelKey)}</span>
                {unread > 0 && (
                    <span aria-hidden="true" className={railCount('unread', panel, collapsed)}>
                        {unread > 9 ? '9+' : unread}
                    </span>
                )}
            </a>
        </Tooltip>
    )
}

/**
 * Guest invitation in place of the account-only groups: a small card on the
 * labelled rail/panel, a single "create account" icon button on the icon rail.
 */
function GuestNavPrompt({
    collapsed,
    panel,
    tooltipOnDesktop,
    onNavigate,
}: {
    collapsed: boolean
    panel: boolean
    tooltipOnDesktop: boolean
    onNavigate?: () => void
}) {
    const { t } = useTranslation()
    const { openLoginModal } = useAuth()
    const open = (mode: 'login' | 'register') => {
        openLoginModal(mode)
        onNavigate?.()
    }
    return (
        <>
            {(panel || !collapsed) && (
                <div
                    data-testid="sidebar-guest-prompt"
                    className={cx(
                        'mt-3 w-full flex-col gap-2 rounded-lg border border-ember-500/20 bg-ember-500/[.06] p-3',
                        panel ? 'flex' : 'hidden lg:flex',
                    )}
                >
                    <p className="m-0 font-display text-[17px] font-semibold leading-tight text-parchment-50">
                        {t('sidebar.guest.title')}
                    </p>
                    <p className="m-0 font-ui text-caption leading-snug text-parchment-300">{t('sidebar.guest.body')}</p>
                    <Button variant="secondary" size="sm" full iconLeft={<Icon icon={LogIn} size={15} />} onClick={() => open('login')}>
                        {t('guestGate.signIn')}
                    </Button>
                    <Button variant="ghost" size="sm" full onClick={() => open('register')}>
                        {t('guestGate.signUp')}
                    </Button>
                </div>
            )}
            {!panel && (
                <Tooltip
                    label={t('guestGate.signIn')}
                    disabled={!tooltipOnDesktop}
                    wrapperClassName={cx('mt-1', railSlot(panel), !collapsed && 'lg:hidden')}
                >
                    <RailButton label={t('guestGate.signIn')} collapsed={collapsed} onClick={() => open('login')}>
                        <Icon icon={LogIn} size={18} />
                    </RailButton>
                </Tooltip>
            )}
        </>
    )
}

export interface SidebarShellProps {
    /** Responsive rail (`rail`) or the always-expanded mobile drawer (`panel`). */
    variant?: 'rail' | 'panel'
    collapsed?: boolean
    onToggleCollapsed?: () => void
    /** Called after any navigation — lets an open mobile drawer close itself. */
    onNavigate?: () => void
    /**
     * Footer tasks control. When provided (desktop rail), it replaces the legacy
     * button → drawer entry with a host-supplied node (the anchored tasks popover).
     * Omitted on the mobile panel, which falls back to opening the full drawer.
     */
    renderTasks?: (ctx: { collapsed: boolean; panel: boolean }) => ReactNode
}

/** The three-zone shell (header / scrolling nav / footer). Shared by both hosts. */
export function SidebarShell({
    variant = 'rail',
    collapsed = false,
    onToggleCollapsed,
    onNavigate,
    renderTasks,
}: SidebarShellProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const { currentPage, setPage } = useNavigation()
    const activeDestination = currentPage === 'story' ? 'gallery-stories' : currentPage
    const { isAuthenticated, user, accountKey } = useAuth()
    const { activeCount, openDrawer } = useBackgroundTasks()
    const { status: apiStatus, services, checkedAt } = useApiStatus()

    const panel = variant === 'panel'
    const desktop = useIsDesktop()
    const unread = useNotificationBadge(isAuthenticated && desktop && !panel && currentPage !== 'notifications' ? accountKey : null)
    // Tooltips only earn their keep on the collapsed rail (icon-only, no labels).
    const tooltipOnDesktop = !panel && collapsed
    const align = zoneAlign(panel, collapsed)
    const navRef = useRef<HTMLElement>(null)

    // Keep the active item in view when navigating (no-op when already visible).
    useEffect(() => {
        navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' })
    }, [currentPage])

    // Per-group fold state (true = collapsed); empty default = every group expanded.
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
        if (typeof window === 'undefined') return {}
        try {
            const parsed = JSON.parse(readPreference(SIDEBAR_GROUPS_STORAGE_KEY) ?? '{}')
            return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {}
        } catch {
            return {}
        }
    })

    useEffect(() => {
        writePreference(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(collapsedGroups))
    }, [collapsedGroups])

    const toggleGroup = (id: string) => {
        setCollapsedGroups((current) => ({ ...current, [id]: !current[id] }))
    }

    const go = (item: RailItem) => {
        setPage(item.page)
        onNavigate?.()
    }

    const goHome = (event: MouseEvent) => {
        if (!isPlainClick(event)) return
        event.preventDefault()
        setPage('landing')
        window.requestAnimationFrame(scrollMainToTop)
        onNavigate?.()
    }

    const tasksLabel = activeCount > 0 ? t('sidebar.activeTasks', { count: activeCount }) : t('sidebar.tasks')
    const toggleLabel = collapsed ? t('sidebar.expand') : t('sidebar.collapse')
    // A fault is said in words at the head of the footer. While the service is
    // fine the control is a quiet icon beside the account.
    const statusProblem = apiStatus === 'degraded' || apiStatus === 'offline'
    const statusMonitor = (
        <ApiStatusMonitor
            status={apiStatus}
            services={services}
            checkedAt={checkedAt}
            collapsed={collapsed}
            panel={panel}
            showDependencies={isAuthenticated && user?.user_type === 'root'}
        />
    )

    return (
        <>
            {/* HEADER zone — fixed. One row on the expanded rail: home, workspace, collapse. */}
            <div
                className={cx(
                    'flex shrink-0 px-3',
                    panel
                        ? 'flex-col gap-2 pb-2 pt-4'
                        : cx('flex-col items-center gap-0.5 pb-1.5 pt-2.5', !collapsed && 'lg:h-14 lg:flex-row lg:py-0 lg:pr-2.5'),
                )}
            >
                {panel ? (
                    <a
                        href={pageHash('landing')}
                        aria-label={t('sidebar.homeButton')}
                        onClick={goHome}
                        className="inline-flex h-10 w-full items-center gap-3 rounded-md px-3 font-display text-xl font-semibold leading-none text-parchment-50 transition-colors hover:bg-parchment-50/[.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                    >
                        <Icon icon={Flame} size={20} className="shrink-0 text-ember-400" />
                        <span>{BRAND}</span>
                    </a>
                ) : (
                    <Tooltip
                        label={t('sidebar.homeButton')}
                        disabled={!tooltipOnDesktop}
                        wrapperClassName="flex h-9 w-9 shrink-0 items-center justify-center"
                    >
                        <a
                            href={pageHash('landing')}
                            aria-label={t('sidebar.homeButton')}
                            onClick={goHome}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ember-400 transition-colors hover:bg-parchment-50/[.05] hover:text-ember-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                        >
                            <Icon icon={Flame} size={20} />
                        </a>
                    </Tooltip>
                )}

                {/* Workspace switcher. On the rail it carries the brand above the workspace
                    name; with no workspace to switch, the wordmark stands alone. */}
                {panel ? (
                    <WorkspaceSwitcher panel onNavigate={onNavigate} />
                ) : (
                    <div className={cx('min-w-0', !collapsed && 'lg:flex-1')}>
                        <WorkspaceSwitcher
                            collapsed={collapsed}
                            masthead={BRAND}
                            onNavigate={onNavigate}
                            fallback={
                                // The flame beside it is the keyboard and screen-reader home link.
                                <a
                                    href={pageHash('landing')}
                                    tabIndex={-1}
                                    aria-hidden="true"
                                    onClick={goHome}
                                    className={cx(
                                        'hidden px-2 font-display text-xl font-semibold leading-none text-parchment-50',
                                        !collapsed && 'lg:block',
                                    )}
                                >
                                    {BRAND}
                                </a>
                            }
                        />
                    </div>
                )}

                {!panel && onToggleCollapsed && (
                    <Tooltip
                        label={`${toggleLabel} (${modifierKeyLabel()}+B)`}
                        wrapperClassName="hidden h-9 w-9 shrink-0 items-center justify-center lg:flex"
                    >
                        <button
                            type="button"
                            aria-label={toggleLabel}
                            aria-expanded={!collapsed}
                            aria-keyshortcuts="Control+B Meta+B"
                            onClick={onToggleCollapsed}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-parchment-300 transition-colors hover:bg-parchment-50/[.05] hover:text-parchment-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
                        >
                            <Icon icon={collapsed ? PanelLeftOpen : PanelLeftClose} size={18} />
                        </button>
                    </Tooltip>
                )}
            </div>

            {/* NAV zone — the only scroller; header + footer stay pinned. */}
            <nav
                ref={navRef}
                className={cx(
                    'flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain px-3 [scrollbar-width:thin]',
                    panel ? 'gap-1.5 py-1' : 'gap-0.5 pb-2 pt-1',
                    align,
                )}
                aria-label={t('sidebar.primaryNav')}
            >
                {NAV_PRIMARY.filter(isItemVisible).map((item) => (
                    <NavItemLink
                        key={item.page}
                        item={item}
                        active={activeDestination === item.page}
                        collapsed={collapsed}
                        panel={panel}
                        tooltipOnDesktop={tooltipOnDesktop}
                        onNavigate={() => go(item)}
                    />
                ))}

                {!isAuthenticated && (
                    <GuestNavPrompt
                        collapsed={collapsed}
                        panel={panel}
                        tooltipOnDesktop={tooltipOnDesktop}
                        onNavigate={onNavigate}
                    />
                )}

                {(isAuthenticated ? NAV_GROUPS : []).map((group) => {
                    const items = group.items.filter(isItemVisible)
                    if (items.length === 0) return null
                    const groupCollapsed = Boolean(collapsedGroups[group.id])
                    const groupLabel = t(group.labelKey)
                    const regionId = `sidebar-group-${group.id}`
                    // The icon rail has no group headers, so it always shows every item.
                    const folded = groupCollapsed && (panel || (desktop && !collapsed))
                    const holdsCurrent = items.some((item) => item.page === activeDestination)
                    const foldClass = panel
                        ? groupCollapsed
                            ? 'grid-rows-[0fr]'
                            : 'grid-rows-[1fr]'
                        : !collapsed && groupCollapsed
                          ? 'grid-rows-[1fr] lg:grid-rows-[0fr]'
                          : 'grid-rows-[1fr]'
                    return (
                        <div key={group.id} className={cx('mt-1 flex w-full flex-col', panel ? 'gap-1.5' : 'gap-0.5', align)}>
                            {/* Icon-rail separator — shown only where the header is hidden. */}
                            <div
                                aria-hidden="true"
                                className={cx(
                                    panel
                                        ? 'hidden'
                                        : cx(
                                              'mx-auto my-1 h-px w-6 rounded-full bg-parchment-50/[.13]',
                                              !collapsed && 'lg:hidden',
                                          ),
                                )}
                            />
                            {/* Group header — toggles the fold (always shown in the panel). */}
                            <button
                                type="button"
                                onClick={() => toggleGroup(group.id)}
                                aria-expanded={!groupCollapsed}
                                aria-controls={regionId}
                                className={cx(
                                    'items-center gap-1.5 rounded-md text-left transition-colors hover:bg-parchment-50/[.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500',
                                    panel ? 'flex h-8 px-3' : cx('hidden h-7 px-2.5', !collapsed && 'lg:flex'),
                                )}
                            >
                                <Eyebrow tone="muted">{groupLabel}</Eyebrow>
                                <Icon
                                    icon={ChevronDown}
                                    size={12}
                                    className={cx('shrink-0 text-parchment-300 transition-transform', groupCollapsed && '-rotate-90')}
                                />
                                {/* A folded group still says it holds the page you are on. */}
                                {groupCollapsed && holdsCurrent && (
                                    <span aria-hidden="true" className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-ember-400" />
                                )}
                            </button>
                            {/* Animated items region. Folded items leave the tab order with the view. */}
                            <div
                                id={regionId}
                                inert={folded}
                                className={cx(
                                    'grid overflow-hidden transition-[grid-template-rows] duration-200 ease-out',
                                    foldClass,
                                )}
                            >
                                <div className={cx('flex min-h-0 flex-col', panel ? 'gap-1.5' : 'gap-0.5', align)}>
                                    {items.map((item) => (
                                        <NavItemLink
                                            key={item.page}
                                            item={item}
                                            active={activeDestination === item.page}
                                            collapsed={collapsed}
                                            panel={panel}
                                            tooltipOnDesktop={tooltipOnDesktop}
                                            onNavigate={() => go(item)}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    )
                })}
            </nav>

            {/* FOOTER zone — fixed; the account's utilities, anchored by a hairline. */}
            <div
                className={cx(
                    'flex shrink-0 flex-col border-t border-parchment-50/[.08] px-3',
                    panel ? 'gap-1.5 pb-4 pt-2' : 'gap-0.5 pb-2.5 pt-2',
                    align,
                )}
            >
                {statusProblem && statusMonitor}

                {isAuthenticated && isItemVisible(NOTIFICATIONS) && (
                    <NavItemLink
                        item={NOTIFICATIONS}
                        unread={unread}
                        active={currentPage === 'notifications'}
                        collapsed={collapsed}
                        panel={panel}
                        tooltipOnDesktop={tooltipOnDesktop}
                        onNavigate={() => go(NOTIFICATIONS)}
                    />
                )}

                {isAuthenticated &&
                    (renderTasks ? (
                        renderTasks({ collapsed, panel })
                    ) : (
                        <Tooltip label={tasksLabel} disabled={!tooltipOnDesktop} wrapperClassName={railSlot(panel)}>
                            <RailButton
                                label={tasksLabel}
                                collapsed={collapsed}
                                panel={panel}
                                onClick={openDrawer}
                                trailing={
                                    activeCount > 0 && (
                                        <span aria-hidden="true" className={railCount('running', panel, collapsed)}>
                                            {activeCount > 9 ? '9+' : activeCount}
                                        </span>
                                    )
                                }
                            >
                                <Icon icon={ListChecks} size={18} className="shrink-0" />
                            </RailButton>
                        </Tooltip>
                    ))}

                {/* Account lives in the top bar on mobile, so the drawer footer omits it. */}
                {panel ? (
                    !statusProblem && statusMonitor
                ) : (
                    <div className={cx('flex w-full flex-col-reverse items-center gap-0.5', !collapsed && 'lg:flex-row')}>
                        <div className={cx('min-w-0', !collapsed && 'lg:flex-1')}>
                            <SidebarAccountMenu collapsed={collapsed} placement="rise" onNavigate={onNavigate} />
                        </div>
                        {!statusProblem && statusMonitor}
                    </div>
                )}
            </div>
        </>
    )
}

/** Docked, responsive rail. AppRouter passes `className="hidden lg:flex"`. */
export function Sidebar({
    className = 'flex',
    renderTasks,
}: {
    className?: string
    renderTasks?: SidebarShellProps['renderTasks']
}) {
    useFeatureFlags()
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        if (typeof window === 'undefined') return false
        return readPreference(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true'
    })

    useEffect(() => {
        writePreference(SIDEBAR_COLLAPSED_STORAGE_KEY, sidebarCollapsed ? 'true' : 'false')
    }, [sidebarCollapsed])

    // Ctrl/Cmd+B folds the rail. A rich-text editor keeps the key for bold: it
    // either handles the event first or holds the focus.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key.toLowerCase() !== 'b' || !(event.ctrlKey || event.metaKey)) return
            if (event.altKey || event.shiftKey || event.repeat || event.defaultPrevented) return
            if (event.target instanceof HTMLElement && event.target.isContentEditable) return
            // Below `lg` the rail is not on screen; the drawer has no collapsed state.
            if (typeof window.matchMedia === 'function' && !window.matchMedia('(min-width: 1024px)').matches) return
            event.preventDefault()
            setSidebarCollapsed((current) => !current)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [])

    return (
        <aside
            className={cx(
                'sticky top-0 z-40 h-screen w-16 shrink-0 flex-col border-r border-parchment-50/[.08] bg-ink-900/80 backdrop-blur-md transition-[width]',
                className,
                sidebarCollapsed ? 'lg:w-16' : 'lg:w-62',
            )}
            data-sidebar-collapsed={sidebarCollapsed}
        >
            <SidebarShell
                variant="rail"
                collapsed={sidebarCollapsed}
                onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
                renderTasks={renderTasks}
            />
        </aside>
    )
}
