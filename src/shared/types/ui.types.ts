/**
 * UI and component-related types
 */

import type { ReactNode } from 'react'

export interface CardOption {
    type: 'custom' | 'edit' | 'delete' | 'start' | 'open'
    icon?: ReactNode
    label?: string
    onClick: () => void
    disabled?: boolean
    danger?: boolean
}

export type ThemeOption = 'light' | 'dark' | 'system'

export type PageType =
    | 'landing'
    | 'library'
    | 'character'
    | 'chara-studio'
    | 'world'
    | 'item'
    | 'adventure'
    | 'lorebook'
    | 'interaction'
    | 'character-chat'
    | 'chatroom'
    | 'active-adventures'
    | 'notifications'
    | 'calls'
    | 'community'
    | 'assistant'
    | 'shared-card'
    | 'profile'
    | 'ai-settings'
    | 'admin-llm-profiles'
    | 'admin-image-profiles'
    | 'voice-studio'
    | 'admin-voices'
    | 'admin-credit-codes'
    | 'admin-accounts'
    | 'admin-moderation'
    | 'docs'
    | 'about'
    | 'contact'
    | 'privacy'
    | 'disclaimer'
    | 'terms'
    | 'gallery-lorebooks'
    | 'gallery-resources'
    | 'gallery-media'
    | 'gallery-stories'
    | 'story'
    | 'password-reset'
    | 'verify-email'
    | 'google-callback'
    | 'not-found'

export interface NavigationState {
    currentPage: PageType
    previousPage?: PageType
}

export interface LoadingState {
    isLoading: boolean
    error?: string
}
