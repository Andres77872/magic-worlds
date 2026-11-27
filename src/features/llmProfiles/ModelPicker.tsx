/**
 * The model picker for one activity, connected to the shared model context.
 * Any number of these on a page read the same document and none fetches.
 *
 * By default a pick is the caller's saved choice for the activity. A host that
 * keeps the model itself (a draft that carries its own) passes `selection` and
 * `onSelectionChange`; nothing is saved to the account then. A chat passes
 * `chat`: a pick is then that chat's own model, and the panel also offers the
 * choice for every chat of its kind.
 */
import { useCallback, useContext, useMemo } from 'react'
import { AuthContext } from '@/app/providers/AuthProvider'
import { aiSettingsHash } from '@/features/aiSettings/aiSettingsLinks'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { authSession } from '@/infrastructure/api/authSession'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { forgetLlmKey, hasLlmKey, providerKeyVault, rememberLlmKey, textKeyEndpoint } from '@/infrastructure/api/providerKeyVault'
import type { ChatRef } from '@/shared/ai/chatModels'
import { modelContext } from '@/shared/ai/modelContext'
import { useResolvedProfile } from '@/shared/ai/resolvedProfile'
import { useChatModelChoice, useHeldModelChoice, useModelChoice, type ModelChoice } from '@/shared/ai/useModelChoice'
import { useKeyVaultVersion } from '@/shared/ai/useProviderKey'
import type { LlmFeature, LlmSelection } from '@/shared/types/llm.types'
import { ModelPickerView, type ModelPickerChatKind, type ModelPickerVariant, type ModelPickerViewProps } from '@/ui/components/ai/ModelPickerView'

interface ModelPickerProps {
    feature: LlmFeature
    requiresTools?: boolean
    variant?: ModelPickerVariant
    /** Changing is off (a reply is being written). The panel still opens, read-only. */
    disabled?: boolean
    /** The model a host keeps itself. With `onSelectionChange`, the picker reads and changes that instead of the saved choice. */
    selection?: LlmSelection
    onSelectionChange?: (selection: LlmSelection) => void
    /** The chat this control belongs to: a pick is the chat's own model, stored with the chat. */
    chat?: ChatRef
    className?: string
}

/** The activities that are chats, each named as the panel's switch names it. */
const CHAT_KINDS: Partial<Record<LlmFeature, ModelPickerChatKind>> = {
    chat_adventure: 'adventure', chat_character: 'character', chat_group: 'group',
}

type Shared = Pick<ModelPickerProps, 'feature' | 'variant' | 'disabled' | 'className' | 'requiresTools'>

function Connected({ choice, feature, variant, disabled, className, held, scope }: Shared
    & { choice: ModelChoice; held?: LlmSelection; scope?: ModelPickerViewProps['scope'] }) {
    // Both optional: a generator also renders outside the app shell (tests, stories), where there is nowhere to navigate.
    const navigation = useContext(NavigationContext)
    const isRoot = useContext(AuthContext)?.user?.user_type === 'root'
    // Only a model on the viewer's own key has a key to show: an app model reads nothing more.
    const profile = useResolvedProfile(feature, held, choice.current?.credential_mode === 'user_byok')
    useKeyVaultVersion()
    const assign = useCallback((profileId: string) => modelContext.assign(feature, profileId), [feature])
    const endpoint = choice.current?.key_endpoint
    // The key is entered here, when the model is picked, so that sending never has to stop for it.
    const ownKey = profile?.credential_mode === 'user_byok' ? {
        held: hasLlmKey(profile),
        canHold: endpoint ? providerKeyVault.canHold(textKeyEndpoint(endpoint)) : true,
        provider: endpoint?.label,
        local: API_BASE_URL.startsWith('http://'),
        onEnter: (key: string) => rememberLlmKey(profile, key),
        onForget: () => forgetLlmKey(profile),
    } : undefined
    return <ModelPickerView choice={choice} variant={variant} disabled={disabled} isRoot={isRoot} className={className}
        onAssign={isRoot ? assign : undefined} ownKey={ownKey} scope={scope}
        onManage={navigation ? () => navigation.setPage(isRoot ? 'admin-llm-profiles' : 'ai-settings', isRoot ? undefined : { hash: aiSettingsHash('text') }) : undefined} />
}

function SavedPicker(props: Shared) {
    return <Connected {...props} choice={useModelChoice(props.feature, modelContext, props.requiresTools)} />
}

function HeldPicker({ selection, onSelectionChange, ...props }: Shared & { selection: LlmSelection; onSelectionChange: (selection: LlmSelection) => void }) {
    return <Connected {...props} held={selection} choice={useHeldModelChoice(props.feature, selection, onSelectionChange)} />
}

/** A chat's control: it names what this chat runs on, and a pick is this chat's unless the panel says "all". */
function ChatPicker({ chat, ...props }: Shared & { chat: ChatRef }) {
    const choice = useChatModelChoice(props.feature, chat)
    const all = useModelChoice(props.feature)
    const kind = CHAT_KINDS[props.feature]
    // The chat's own model is what a key is shown and entered for.
    const pickedId = choice.pickedId
    const held = useMemo((): LlmSelection | undefined => pickedId ? { mode: 'profile', profile_id: pickedId } : undefined, [pickedId])
    const scope = useMemo(() => kind ? { kind, all } : undefined, [kind, all])
    return <Connected {...props} held={held} choice={choice} scope={scope} />
}

export function ModelPicker({ selection, onSelectionChange, chat, ...props }: ModelPickerProps) {
    // Signed out there is no account to read a choice for.
    if (authSession.getSnapshot().sessionPhase !== 'authenticated') return null
    if (chat) return <ChatPicker {...props} chat={chat} />
    return selection && onSelectionChange
        ? <HeldPicker {...props} selection={selection} onSelectionChange={onSelectionChange} />
        : <SavedPicker {...props} />
}
