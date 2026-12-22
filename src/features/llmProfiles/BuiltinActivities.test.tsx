import { useState, type ComponentProps } from 'react'
import type { StoryStudioIndex } from '@/shared/types/storyStudio.types'
import { NovelAssistantDrawerView } from '@/features/novel/components/NovelAssistantDrawer'
import { newAssistantDraft, type NovelAssistantDraft } from '@/features/novel/persistence/assistantDraftJournal'
import storyWire from '@/test/fixtures/novelAssistantTurn.json'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { i18n } from '@/app/i18n'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { pretendModelApi } from '@/shared/ai/pretendModelServer'
import { builtinText } from '@/test/fixtures/builtinText'
import { AiGeneratePanel } from '@/features/creation/common/components/AiGeneratePanel'
import { AssistantChatbot } from '@/features/creation/common/components/assistant/AssistantChatbot'
import type { CopilotChat } from '@/features/creation/common/components/assistant/assistantModel'
import { cardAssistantAdapter } from '@/features/creation/common/components/assistant/cardAssistantAdapter'
import { LorebookResourcePanel } from '@/features/lorebook/components/LorebookResourcePanel'
import { lorebookAssistantAdapter } from '@/features/lorebook/lorebookAssistantAdapter'
import { DEFAULT_LOREBOOK_SETTINGS } from '@/features/lorebook/lorebookTransforms'

vi.mock('@/app/hooks', async original => ({ ...await original<typeof import('@/app/hooks')>(),
    useNavigation: () => ({ currentHash: '', replaceHash: vi.fn() }),
}))

const context = builtinText()
const input = 'A glass city\nunder an ocean of stars.'
const workspace = () => createWorkspaceTestState({ api: apiService })
beforeEach(async () => {
    await i18n.changeLanguage('en')
    authSession.authenticate('alice', 'FAKE_TOKEN')
    setAllTestFeatureFlags(true)
    const server = pretendModelApi(context)
    vi.spyOn(apiService, 'getAiContext').mockImplementation(server.api.getAiContext)
    vi.spyOn(apiService, 'pickAiModel').mockImplementation(server.api.pickAiModel)
    vi.spyOn(apiService, 'listAssistantConversations').mockResolvedValue({ conversations: [] })
})
afterEach(() => { vi.restoreAllMocks(); authSession.continueSignedOut() })

async function choose(feature: string) {
    fireEvent.click(await screen.findByRole('button', { name: /^Model for .*Lyra/ }))
    const picker = within(await screen.findByRole('dialog', { name: /^Model for / }))
    fireEvent.click(picker.getByRole('option', { name: /Atlas.*Northern Star/ }))
    await waitFor(() => expect(apiService.pickAiModel).toHaveBeenCalledExactlyOnceWith(feature, context.models[1].profile_id))
    expect(await screen.findByRole('button', { name: /^Model for .*Atlas.*Northern Star/ })).toBeInTheDocument()
    expect(apiService.getAiContext).toHaveBeenCalledOnce()
}

it('changes card generation without submitting or replacing the description', async () => {
    const generate = vi.fn()
    render(<AiGeneratePanel noun="world" onGenerate={generate} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: input } })
    await choose('card_generation')
    expect(screen.getByRole('textbox')).toHaveValue(input)
    expect(generate).not.toHaveBeenCalled()
})

it('keeps extraction and the draft resource list intact when changing the text model', async () => {
    const changed = vi.fn(), extraction = vi.fn()
    render(<WorkspaceTestProvider state={workspace()}>
        <LorebookResourcePanel resources={[]} onChange={changed} extractMetadataOnSave onExtractMetadataOnSaveChange={extraction} />
    </WorkspaceTestProvider>)
    await choose('lorebook_extraction')
    expect(changed).not.toHaveBeenCalled()
    expect(extraction).not.toHaveBeenCalled()
})

it.each(['card', 'lorebook'] as const)('changes just the %s assistant preference and retains the current question', async kind => {
    const onTarget = vi.fn()
    const common = { onTarget, isAuthenticated: true, onAuthRequired: vi.fn() }
    const lorebook = { id: '', name: 'Glass', description: '', tags: [], enabled: true, settings: { ...DEFAULT_LOREBOOK_SETTINGS },
        entries: [], attachments: [] }
    const beside: CopilotChat = { onHandle: vi.fn(), onThread: vi.fn(), onProposal: vi.fn(), onNewChat: vi.fn(), intro: null, chips: null,
        placeholder: 'Ask me for entries', take: () => false, takesNext: false, entries: [], footer: () => null, keyFeatures: ['lorebook_assistant'] }
    render(<WorkspaceTestProvider state={workspace()}>{kind === 'card'
        ? <AssistantChatbot {...common} adapter={cardAssistantAdapter}
            binding={{ cardType: 'world', targetId: null, title: 'Sky', current: { name: '' } }} />
        : <AssistantChatbot {...common} adapter={lorebookAssistantAdapter}
            copilot={beside} binding={{ targetId: null, title: 'Glass', current: lorebook, propose: true, draftKey: '00000000-0000-4000-8000-000000000001', draftVersion: 0 }} />
    }</WorkspaceTestProvider>)
    fireEvent.click(screen.getByRole('button', { name: kind === 'card' ? /open card assistant/i : /open the copilot/i }))
    const composer = await screen.findByRole('textbox')
    fireEvent.change(composer, { target: { value: input } })
    await choose(kind + '_assistant')
    expect(screen.getByRole('textbox')).toHaveValue(input)
    expect(onTarget).not.toHaveBeenCalled()
})

it('keeps the writing assistant’s content selection, message and account preference when changing only its draft model', async () => {
    const story = storyWire.index as unknown as StoryStudioIndex
    const scene = story.chapters[0].scenes[0]
    const passage = { sceneId: scene.id, startOffset: 0, endOffset: 5, quote: 'Glass', expectedRevision: 1, expectedContentHash: 'b'.repeat(64) }
    const initial = { ...newAssistantDraft(story.id, scene.id, passage), message: input }
    const save = vi.fn()
    const [target, , current] = context.models
    vi.spyOn(apiService, 'resolveLlmProfile').mockImplementation(async (_, selection) => {
        const model = selection?.mode === 'profile' ? target : current
        return {
            project_hash: 'story', profile_id: model.profile_id, revision_id: model.revision_id,
            profile_scope: 'system', resolution_source: 'explicit', credential_mode: 'platform',
            provider_target_key: 'test', platform_connection_key: 'connection', routing_revision: 'route', policy_revision: 'policy',
            roles: { primary: { catalog_model_key: 'catalog', provider_model_id: model.main_model!, endpoint: 'chat_completions',
                settings: { max_input_tokens: 100_000, max_output_tokens: model === target ? 32_768 : 1_024,
                    max_messages: 1000, timeout_seconds: 120, truncation_strategy: 'token_budget' } } },
        }
    })
    type Drawer = ComponentProps<typeof NovelAssistantDrawerView>
    const source = { key: 'writer', isCurrent: () => true } as Drawer['source']
    function Draft() {
        const [draft, set] = useState(initial)
        const model = { draft, assistant: { status: 'idle', turns: [], conversations: [], ready: true }, valid: true,
            record: { write: draft }, journals: { items: [] }, save: (change: Partial<NovelAssistantDraft>) => {
                save(change)
                set(value => ({ ...value, ...change }))
            } } as unknown as Drawer['model']
        return <NovelAssistantDrawerView open story={story} model={model} source={source} onClose={() => {}} readOnly={false} />
    }
    render(<Draft />)
    const scope = await screen.findByRole('button', { name: /1 word/i })
    const label = scope.textContent
    fireEvent.click(await screen.findByRole('button', { name: /^Model for .*Lyra/ }))
    const picker = within(await screen.findByRole('dialog', { name: /^Model for / }))
    fireEvent.click(picker.getByRole('option', { name: /Atlas.*OpenRouter/ }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ selection: { mode: 'profile', profile_id: target.profile_id } }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ settings: expect.objectContaining({
        selection: passage, scope: 'selection', limits: expect.objectContaining({ outputTokens: '32768' }),
    }) }))
    expect(screen.getByRole('textbox')).toHaveValue(input)
    expect(scope).toHaveTextContent(label!)
    expect(apiService.pickAiModel).not.toHaveBeenCalled()
})
