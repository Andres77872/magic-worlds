/**
 * Main application component - simplified and focused
 */

import { PreviewAllowanceProvider } from '@/features/voices/PreviewAllowanceProvider'
import { CreditsProvider } from '@/features/credits/CreditsProvider'
import { AppProvider } from './providers'
import { AppRouter } from './router/AppRouter'
import { ErrorBoundary } from './ErrorBoundary'

export default function App() {
    return (
        <ErrorBoundary scope="root">
            <AppProvider>
                <CreditsProvider>
                    <PreviewAllowanceProvider><AppRouter /></PreviewAllowanceProvider>
                </CreditsProvider>
            </AppProvider>
        </ErrorBoundary>
    )
}
