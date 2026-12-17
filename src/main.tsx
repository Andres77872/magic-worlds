import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import './ui/styles/theme.css'
import { AppEntry } from './app/AppEntry'
import { authRedirectPending, consumeAuthDeepLink } from './app/bootstrap/authDeepLink'

// Turn a provider email link (/auth/password/reset?token=… or
// /auth/email/verify?token=…) into the internal hash route + a stashed token
// BEFORE the navigation provider reads window.location.hash for its first page.
consumeAuthDeepLink()

if (!authRedirectPending()) createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <AppEntry />
    </StrictMode>,
)
