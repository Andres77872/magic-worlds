import type { PageType } from '@/shared/types'
import { parseCommunityHash } from '@/features/gallery/communityUrl'
import { isGroupChatHash, legacyGalleryRoute, pageFromHash, splitAppHash } from '@/features/gallery/galleryLinks'
import { parseLibraryHash } from '@/features/library/libraryUrl'
import { isAdventuresFeatureEnabled, isGroupChatsFeatureEnabled, isPageFeatureEnabled } from '@/shared/featureFlags'

/**
 * Whether the viewer's plan allows a route. A page's own grant comes first;
 * the hash can then name something with a grant of its own: the Chatroom's
 * group chooser, or adventure cards in the Library and in Community. A route
 * that fails this shows the feature gate and loads nothing.
 */
export function isRouteFeatureEnabled(page: PageType, hash: string): boolean {
    if (!isPageFeatureEnabled(page)) return false
    if (page === 'chatroom') return !isGroupChatHash(hash) || isGroupChatsFeatureEnabled()
    if (page === 'character-chat' && splitAppHash(hash).params.get('mode') === 'group-chat') return isGroupChatsFeatureEnabled()
    if (page === 'library') {
        const route = parseLibraryHash(hash)
        const adventures = route?.typeFilter === 'adventure' || route?.reveal?.cardType === 'adventure_template'
        return !adventures || isAdventuresFeatureEnabled()
    }
    if (page === 'community') {
        const route = parseCommunityHash(hash)
        const adventures = route?.type === 'adventure' || route?.card?.cardType === 'adventure_template'
        return !adventures || isAdventuresFeatureEnabled()
    }
    return true
}

/** History keeps its prose; disabled destinations have no navigation or preview action. */
export function isAppLinkFeatureEnabled(href: string | null | undefined): boolean {
    if (!href) return true
    let hash = href
    if (!href.startsWith('#/')) {
        if (typeof window === 'undefined') return true
        try {
            const url = new URL(href, window.location.href)
            if (url.origin !== window.location.origin) return true
            hash = url.hash
        } catch { return true }
    }
    const page = pageFromHash(hash)
    if (!page) return true
    // An old gallery link is judged as the route it opens now.
    const route = legacyGalleryRoute(hash) ?? { page, hash }
    return isRouteFeatureEnabled(route.page, route.hash)
}
