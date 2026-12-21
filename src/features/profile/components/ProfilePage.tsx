import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * Profile route container. Wires the `/user/me` data hook and auth, and renders
 * the appropriate shell (loading / error / signed-out) around {@link ProfileView}.
 */
import { useEffect } from 'react'
import { UserCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth, useData, useNavigation } from '@/app/hooks'
import { Button, Callout, Icon } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { LoadingSpinner } from '@/ui/components/LoadingSpinner'
import { isCommunityCardsFeatureEnabled } from '@/shared/featureFlags'
import { useCredits } from '@/features/credits/context'
import { ArchivedWorkspaces } from '@/features/workspaces/components/ArchivedWorkspaces'
import { useUserProfile } from '../hooks/useUserProfile'
import { useProfileSharedCards } from '../hooks/useProfileSharedCards'
import { useLlmCapacityUsage } from '../hooks/useLlmCapacityUsage'
import { ProfileView, type ProfileTab } from './ProfileView'

const PROFILE_TABS: readonly ProfileTab[] = ['promotions', 'usage', 'sharing', 'archived', 'account', 'security']

function hasEmailCreditGrantClaimIntent(): boolean {
    if (typeof window === 'undefined') return false
    const [, query = ''] = window.location.hash.split('?')
    return new URLSearchParams(query).get('claimEmailCredits') === '1'
}

/** The active section from `#/profile?tab=…`, or null for the default (Promotions). */
function tabFromHash(hash: string): ProfileTab | null {
    const [, query = ''] = hash.split('?')
    const value = new URLSearchParams(query).get('tab')
    return PROFILE_TABS.includes(value as ProfileTab) ? (value as ProfileTab) : null
}

export function ProfilePage() {
    useFeatureFlags()
    const { t } = useTranslation()
    const { isAuthenticated, logout, openLoginModal, updateUser, authEpoch } = useAuth()
    const { clearAllData } = useData()
    const { currentHash, setPage } = useNavigation()
    const { profile, isLoading, error, isTransientError, refresh } = useUserProfile()
    const sharing = useProfileSharedCards()
    const communityCardsEnabled = isCommunityCardsFeatureEnabled()
    // The active section is derived from the URL hash so it's deep-linkable and the
    // browser Back button steps through sections. Grant links carry no
    // `?tab=`. These and legacy `?tab=credits` links open Promotions by default.
    const requestedTab = tabFromHash(currentHash)
    const activeTab = requestedTab === 'sharing' && !communityCardsEnabled ? 'promotions' : requestedTab ?? 'promotions'
    // Own-key counts load only while the Usage tab is open and re-load with /user/me.
    const llmUsage = useLlmCapacityUsage(profile?.user_hash ?? null, isAuthenticated && activeTab === 'usage', profile)
    const handleTabChange = (tab: ProfileTab) => {
        if (tab === 'sharing' && !communityCardsEnabled) return
        setPage('profile', { hash: `#/profile?tab=${tab}` })
    }
    const autoClaimEmailCreditGrants = hasEmailCreditGrantClaimIntent()
    const { reload } = useCredits()

    useEffect(() => {
        if (!isAuthenticated && autoClaimEmailCreditGrants) {
            openLoginModal()
        }
    }, [autoClaimEmailCreditGrants, isAuthenticated, openLoginModal])

    // Patch the auth context (updates the sidebar label + localStorage instantly),
    // then re-fetch /user/me so the hero reflects server truth.
    const handleDisplayNameUpdated = (displayName: string | null) => {
        updateUser({ display_name: displayName })
        refresh()
    }

    const handleAvatarVariantUpdated = (updatedProfile: { avatar_url?: string | null }) => {
        updateUser({ avatar_url: updatedProfile.avatar_url ?? null })
        refresh()
    }

    // Wipe all content server-side (and reset DataProvider caches), then re-fetch
    // /user/me so the profile's stat counts drop to zero. Rejection propagates so
    // the confirm dialog can surface the failure.
    const handleDeleteAllData = async () => {
        await clearAllData()
        refresh()
    }

    // Signed out — invite a login rather than fetching.
    if (!isAuthenticated) {
        return (
            <div className="mx-auto flex w-full max-w-[960px] px-5 py-10 sm:px-8">
                <EmptyState
                    icon={<Icon icon={UserCircle} size={44} />}
                    message={t('profilePage.signedOutTitle')}
                    secondaryText={t('profilePage.signedOutBody')}
                    button={{ label: t('sidebar.login'), onClick: openLoginModal }}
                />
            </div>
        )
    }

    if (isLoading && !profile) {
        return <LoadingSpinner message={t('profilePage.loading')} />
    }

    // A transient backend outage (5xx) is shown gently — a neutral empty state
    // with a retry — rather than an alarming red error banner.
    if (error && !profile && isTransientError) {
        return (
            <div className="mx-auto flex w-full max-w-[960px] px-5 py-10 sm:px-8">
                <EmptyState
                    icon={<Icon icon={UserCircle} size={44} />}
                    message={t('profilePage.transientTitle')}
                    secondaryText={t('profilePage.transientBody')}
                    button={{ label: t('common.tryAgain'), onClick: refresh }}
                />
            </div>
        )
    }

    if (error && !profile) {
        return (
            <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 px-5 py-10 sm:px-8">
                <Callout tone="danger" role="alert">
                    {error}
                </Callout>
                <div>
                    <Button variant="secondary" size="sm" onClick={refresh}>
                        {t('common.tryAgain')}
                    </Button>
                </div>
            </div>
        )
    }

    if (!profile) {
        return null
    }

    return (
        <ProfileView
            profile={profile}
            sharing={sharing}
            archived={<ArchivedWorkspaces />}
            llmUsage={llmUsage}
            onLogout={logout}
            authEpoch={authEpoch}
            onReauthenticate={() => openLoginModal()}
            onDeleteAllData={handleDeleteAllData}
            onDisplayNameUpdated={handleDisplayNameUpdated}
            onAvatarVariantUpdated={handleAvatarVariantUpdated}
            onRedeemed={reload}
            autoClaimEmailCreditGrants={autoClaimEmailCreditGrants}
            sharingEnabled={communityCardsEnabled}
            activeTab={activeTab}
            onTabChange={handleTabChange}
        />
    )
}
