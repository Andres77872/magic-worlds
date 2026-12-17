/**
 * Main application component - simplified and focused
 */

import { useMemo } from 'react'
import { PublicLinkContext, publicLinkResult } from '@/features/auth/publicLinkResult'
import { useNavigation } from './hooks'
import { PreviewAllowanceProvider } from '@/features/voices/PreviewAllowanceProvider'
import { CreditsProvider } from '@/features/credits/CreditsProvider'
import { AppProvider } from './providers'
import { AppRouter } from './router/AppRouter'
import { ErrorBoundary } from './ErrorBoundary'

function AccountViews() {
    const { currentPage } = useNavigation()
    const result = useMemo(() => publicLinkResult(currentPage), [currentPage])
    return (
        <PublicLinkContext.Provider value={result}>
            <CreditsProvider>
                <PreviewAllowanceProvider><AppRouter /></PreviewAllowanceProvider>
            </CreditsProvider>
        </PublicLinkContext.Provider>
    )
}

export default function App() {
    return (
        <ErrorBoundary scope="root">
            <AppProvider>
                <AccountViews />
            </AppProvider>
        </ErrorBoundary>
    )
}
