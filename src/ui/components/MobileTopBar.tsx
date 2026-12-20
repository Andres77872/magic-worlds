/**
 * Mobile top bar — the sticky chrome shown below the `lg` breakpoint where the
 * docked rail is hidden. Layout: hamburger (opens the SidebarNavDrawer) · brand
 * (home) · account menu. Keeps the page width free for content (no permanent
 * rail) while still surfacing navigation, identity and the background-task count.
 */
import { useTranslation } from 'react-i18next'
import { Bell, Flame, Menu } from 'lucide-react'
import { useAuth, useBackgroundTasks, useNavigation } from '../../app/hooks'
import { useNotificationBadge } from '@/features/notifications/useNotificationBadge'
import { Button, Icon, IconButton, useIsDesktop } from '../primitives'
import { SidebarAccountMenu } from './SidebarAccountMenu'

function scrollMainToTop() {
    document.querySelector<HTMLElement>('[data-app-main]')?.scrollTo({ top: 0, left: 0, behavior: 'auto' })
}

interface MobileTopBarProps {
    onOpenNav: () => void
}

export function MobileTopBar({ onOpenNav }: MobileTopBarProps) {
    const { t } = useTranslation()
    const { currentPage, setPage } = useNavigation()
    const { activeCount } = useBackgroundTasks()
    const { isAuthenticated, openLoginModal, accountKey } = useAuth()
    const desktop = useIsDesktop()
    const inInbox = currentPage === 'notifications'
    const unread = useNotificationBadge(isAuthenticated && !desktop && !inInbox ? accountKey : null)

    return (
        <div className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-parchment-50/[.08] bg-ink-900/80 px-3 backdrop-blur-md lg:hidden">
            <div className="relative">
                <IconButton label={t('sidebar.openNav')} onClick={onOpenNav}>
                    <Menu size={20} strokeWidth={1.75} />
                </IconButton>
                {activeCount > 0 && (
                    <span className="pointer-events-none absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-arcane-500 px-1 font-ui text-micro font-bold leading-none text-ink-900 ring-2 ring-ink-900">
                        {activeCount > 9 ? '9+' : activeCount}
                    </span>
                )}
            </div>

            <button
                type="button"
                onClick={() => {
                    setPage('landing')
                    window.requestAnimationFrame(scrollMainToTop)
                }}
                aria-label={t('sidebar.homeButton')}
                title="Reverie"
                className="inline-flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 font-ui text-sm font-semibold text-ember-400 transition-colors hover:text-ember-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
            >
                <Icon icon={Flame} size={20} />
                <span className="truncate">Reverie</span>
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
                {isAuthenticated && !inInbox && <IconButton
                    label={t('sidebar.nav.notifications') + (unread ? ' · ' + t('sidebar.notifications.unreadCount', { count: unread }) : '')}
                    onClick={() => { setPage('notifications'); window.requestAnimationFrame(scrollMainToTop) }}>
                    <Icon icon={Bell} size={20} />
                    {unread > 0 && <span aria-hidden className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-ember-400 px-1 text-center text-micro leading-4 font-bold text-ink-900">
                        {unread > 9 ? '9+' : unread}
                    </span>}
                </IconButton>}
                {/* Guests get a visible way in; the account menu keeps language and legal links. */}
                {!isAuthenticated && (
                    <Button variant="secondary" size="sm" onClick={() => openLoginModal('login')}>
                        {t('guestGate.signIn')}
                    </Button>
                )}
                <SidebarAccountMenu placement="drop" />
            </div>
        </div>
    )
}
