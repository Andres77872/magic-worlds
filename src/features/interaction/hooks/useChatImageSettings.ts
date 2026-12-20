/**
 * The composer's scene image choice for one chat: images on or off, and the
 * image model they run on (null = the account's image default).
 *
 * The two live in different places. On or off is this browser's: stored per
 * chat under `mw:chat-image:<kind>:<sessionId>`, and every change is also
 * remembered as the kind's last-used switch (`mw:chat-image:<kind>:default`),
 * which a chat without its own entry starts from. Images start on. Storage
 * failures (private mode, blocked site data) fall back to memory.
 *
 * The model is the chat's own: the server stores it with the chat and the
 * shared store (`chatModels`) holds it here, so it is the same on every device.
 * A draft chat keeps it in memory until the chat exists.
 */
import { useState } from 'react'
import type { ImageProfile } from '@/shared'
import { chatModels, chatSelection, useChatModels, type ChatModelsStore, type ChatRef } from '@/shared/ai/chatModels'
import type { ChatImageChoice } from './useAdventureChatSocket'

export type ChatImageSessionKind = 'adventure' | 'character'

export interface ChatImageSettings {
    enabled: boolean
    /** The image model this chat keeps; null runs on the account default. */
    profileId: string | null
}

/** Images are drawn unless the player switched them off. */
export const DEFAULT_CHAT_IMAGES_ENABLED = true

const PREFIX = 'mw:chat-image:'

export function chatImageSettingsKey(kind: ChatImageSessionKind, sessionId: string): string {
    return `${PREFIX}${kind}:${sessionId}`
}

function lastUsedKey(kind: ChatImageSessionKind): string {
    return `${PREFIX}${kind}:default`
}

/** The stored switch. A record written before the model moved to the server may also name a profile: it is not read. */
function parse(raw: string | null): boolean | null {
    if (!raw) return null
    try {
        const value: unknown = JSON.parse(raw)
        if (!value || typeof value !== 'object') return null
        const { enabled } = value as Record<string, unknown>
        return typeof enabled === 'boolean' ? enabled : null
    } catch {
        return null
    }
}

function readKey(key: string): boolean | null {
    try {
        return parse(localStorage.getItem(key))
    } catch {
        return null
    }
}

/** The stored switch of a chat, else the kind's last-used one, else on. */
export function readChatImagesEnabled(kind: ChatImageSessionKind, sessionId: string | null): boolean {
    return (sessionId ? readKey(chatImageSettingsKey(kind, sessionId)) : null)
        ?? readKey(lastUsedKey(kind))
        ?? DEFAULT_CHAT_IMAGES_ENABLED
}

export function writeChatImagesEnabled(kind: ChatImageSessionKind, sessionId: string | null, enabled: boolean): void {
    const raw = JSON.stringify({ enabled })
    try {
        if (sessionId) localStorage.setItem(chatImageSettingsKey(kind, sessionId), raw)
        localStorage.setItem(lastUsedKey(kind), raw)
    } catch {
        // Kept in memory for this visit only.
    }
}

/**
 * The image choice new turns are sent with. A chosen profile that is no longer
 * offered (archived, OpenRouter, gone) falls back to the default instead of
 * sending a stale id; while the profiles are not loaded (`null`) the chosen id
 * is sent as it is. A personal (BYOK) profile names its provider: the socket
 * attaches the key held for it as the frame leaves; without one the server
 * answers `provider_credentials_missing` and the turn offers to add the key.
 */
export function chatImageChoice(settings: ChatImageSettings, profiles: readonly ImageProfile[] | null): ChatImageChoice {
    if (!settings.enabled) return { generate: false }
    if (settings.profileId && profiles === null) return { generate: true, image_profile_id: settings.profileId }
    const profile = settings.profileId ? profiles?.find(item => item.profile_id === settings.profileId) : undefined
    if (!profile) return { generate: true }
    return {
        generate: true,
        image_profile_id: profile.profile_id,
        ...(profile.credential_mode === 'user_byok' ? { byok_provider: profile.provider } : {}),
    }
}

export interface ChatImageSettingsState extends ChatImageSettings {
    /** The model is on its way to the server. */
    saving: boolean
    setEnabled: (enabled: boolean) => void
    /**
     * Store the chat's image model, or give it up (`null`). Shown at once; rejects with the server's refusal, or
     * with `PickNotSavedError` when it was not reached, and the previous model is shown again.
     */
    setProfileId: (profileId: string | null) => Promise<void>
}

/**
 * The chat's image choice. `sessionId` keys the switch in this browser; `chat` names the chat whose model the
 * shared store holds (null: a chat the store cannot name, which keeps no model). Unlike a lazy `useState`
 * initializer alone, the switch is read again when the chat changes under a mounted composer.
 */
export function useChatImageSettings(kind: ChatImageSessionKind, sessionId: string | null, chat: ChatRef | null,
    store: ChatModelsStore = chatModels): ChatImageSettingsState {
    const key = `${kind}|${sessionId ?? ''}`
    const [state, setState] = useState(() => ({ key, enabled: readChatImagesEnabled(kind, sessionId) }))
    let current = state
    if (state.key !== key) {
        current = { key, enabled: readChatImagesEnabled(kind, sessionId) }
        setState(current)
    }
    const kept = chatSelection(useChatModels(chat, store), 'image')

    return {
        enabled: current.enabled,
        profileId: kept.profileId,
        saving: kept.saving,
        setEnabled: enabled => {
            writeChatImagesEnabled(kind, sessionId, enabled)
            setState({ key, enabled })
        },
        setProfileId: profileId => chat ? store.pick(chat, 'image', profileId) : Promise.resolve(),
    }
}
