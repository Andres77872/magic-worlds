/**
 * Root's "App image models" console. State and API calls live in
 * `useImageProfilesConsole`, layout in `ImageProfilesView`. A player's own
 * image models are in **AI settings**.
 */
import { useTranslation } from 'react-i18next'
import { Crown } from 'lucide-react'
import { useAuth } from '@/app/hooks'
import { Button, IconTile, PageHeader } from '@/ui/primitives'
import { ImageProfilesView } from './ImageProfilesView'
import { useImageProfilesConsole } from './useImageProfilesConsole'

export function AdminImageProfilesPage() {
    const { t } = useTranslation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const { authorized, ...state } = useImageProfilesConsole(true)

    if (!authorized) return <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8 sm:px-8">
        <PageHeader title={t('imageProfiles.rootTitle')} subtitle={t(isAuthenticated ? 'imageProfiles.rootOnly' : 'imageProfiles.loginRequired')}
            icon={<IconTile icon={Crown} tone="arcane" />} />
        {!isAuthenticated && <div><Button onClick={() => openLoginModal()}>{t('admin.common.logIn')}</Button></div>}
    </div>

    return <ImageProfilesView state={state} />
}
