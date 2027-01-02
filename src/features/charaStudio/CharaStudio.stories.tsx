import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { i18n } from '@/app/i18n'
import { useTranslation } from 'react-i18next'
import { CreditsContext } from '@/features/credits/context'
import { creditFixture } from '@/features/credits/credit.fixtures'
import { gptProfile, imageList } from '@/features/imageProfiles/imageProfileFixtures'
import { apiService } from '@/infrastructure/api'
import { imageModels } from '@/shared/ai/imageModels'
import { ownedImageUrl } from '@/shared/imageAssets'
import { mediaQuote } from '@/test/fixtures/mediaQuote'
import { maraArtwork } from './maraArtwork'
import CharaStudio from './CharaStudio'
import AssistantStudioDialog from './AssistantStudioDialog'
import { AssistantStudioButton } from './AssistantStudioButton'
import { createWorkspaceTestState, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { grid, type Identity, type Library, type StudioApi, type VisualState } from './studioModel'

const artwork: Record<string, string> = {
    cover: maraArtwork('portrait').src, blue: maraArtwork('blue').src, body: maraArtwork('body').src,
    faces: maraArtwork('expressions').src, poses: maraArtwork('poses').src, received: maraArtwork('poses').src,
    angles: maraArtwork('angles').src, outfits: maraArtwork('outfits').src,
    scene: maraArtwork('scene').src, custom: maraArtwork('custom').src,
}
const balance = creditFixture()
balance.prices.images[gptProfile.model_id].reference_prices = {
    scene: [2, 3, 4], '16:9': [4, 5, 6], '3:4': [4, 5, 6], '1:1': [4, 5, 6],
}
const workspaceId = '11111111-1111-4111-8111-111111111111'
const unavailable = async () => { throw new Error('No connected account in this story.') }
const api: StudioApi = {
    listMcpOperations: async () => ({ operations: [], next_cursor: null }),
    getMcpStudioPreview: unavailable, decideMcpOperation: unavailable, saveMcpStudioDraft: unavailable,
    listImageJobs: async () => ({ items: [], limit: 24, offset: 0 }),
    listWorkspaceMedia: async () => ({
        items: Object.keys(artwork).map(asset_id => ({
            media_kind: 'image', asset_id, job_id: null, organization: { workspace_id: workspaceId },
            asset: { asset_id, url: ownedImageUrl(asset_id) },
        })), total: Object.keys(artwork).length, limit: 24, offset: 0,
    }),
    generateCardPortrait: async input => ({
        job_id: 'test', status_url: '', result_url: '', status: 'completed', studio: input.studio,
        assets: [{ asset_id: 'blue', url: ownedImageUrl('blue'), content_type: 'image/webp' }],
    }),
    uploadCardImage: async () => ({ asset_id: 'blue', url: ownedImageUrl('blue'), content_type: 'image/webp' }),
    getImageJob: unavailable, getCreditReceipt: unavailable, waitForImageJob: unavailable, getCharacterChatMessages: unavailable,
    refreshCharacterChatImages: unavailable, generateChatMessageImage: unavailable, listChatMessageImages: unavailable,
}

function initial(): Library {
    return {
        primary_asset_id: 'cover',
        resources: [
            { asset_id: 'cover', label: i18n.t('charaStudio.portraitHelp'), kind: 'portrait' },
            { asset_id: 'body', label: '', kind: 'body' },
            { asset_id: 'faces', label: '', kind: 'expressions', cells: grid(4, 2) },
            { asset_id: 'poses', label: '', kind: 'poses', cells: grid(3, 1),
                markers: [{ position: 3, x: .59, y: .58, intent: 'keep', note: 'Keep the compass.' }] },
        ],
    }
}

function Demo({ state }: { state: 'empty' | 'ready' | 'busy' | 'readOnly' | 'failed' | 'conflict' | 'assistant' | 'imports' | 'privateDrafts' }) {
    const { t, i18n: locale } = useTranslation()
    const [open, setOpen] = useState(true)
    const [workspace] = useState(() => createWorkspaceTestState({ api: apiService, selectedWorkspaceId: workspaceId }))
    const [identity, setIdentity] = useState<Identity>({ name: 'Mara', race: 'Cartographer', description: '' })
    const [library, setLibrary] = useState<Library>(() => state === 'empty' ? { primary_asset_id: null }
        : state === 'imports' ? { ...initial(), drafts: [{ asset_id: 'received', kind: 'poses', label: '', cells: grid(3, 1) }] }
        : state === 'privateDrafts' ? { primary_asset_id: null, drafts: [
            { asset_id: 'cover', kind: 'portrait', label: '' },
            { asset_id: 'faces', kind: 'expressions', label: '', cells: grid(4, 2) },
            { asset_id: 'poses', kind: 'poses', label: '', cells: grid(3, 1) },
        ] } : initial())
    const cardId = state === 'imports' || state === 'privateDrafts' ? 'mara' : null
    const [url, setUrl] = useState<string | undefined>(state === 'empty' || state === 'privateDrafts' ? undefined : ownedImageUrl('cover'))
    const [pending, setPending] = useState(true)
    const noop = () => {}
    const clear = () => setPending(false)
    const visual: VisualState = {
        id: cardId, api, workspaceId, library, saved: { ...library, revision: 0 },
        saving: state === 'busy', loading: false, dirty: false, pending: undefined, undo: undefined,
        problem: !pending ? undefined : state === 'conflict' ? 'conflict' : state === 'failed' ? 'loadFailed' : undefined,
        reload: clear, discard: clear, choose: noop, retry: async () => true, attach: async () => true,
        undoChange: async () => false, redoChange: async () => false,
        write: async (next, coverUrl) => {
            setLibrary({ ...next, drafts: (next.drafts ?? library.drafts)?.filter(draft => !next.resources?.some(r => r.asset_id === draft.asset_id)) })
            if (coverUrl !== undefined) setUrl(coverUrl ?? undefined)
            return true
        },
    }
    const idea = { operation: 'edit' as const, kind: 'expressions' as const, position: 5, instruction: t('charaStudio.smilePrompt') }
    return <WorkspaceTestProvider state={workspace}><CreditsContext.Provider value={{ balance, failed: false, reload: noop }}>
        <main className="flex h-dvh flex-col overflow-auto">
            {state === 'assistant' ? <div className="m-auto">
                <AssistantStudioButton idea={idea} disabled={false} onPrepare={() => setOpen(true)} />
                {open && <AssistantStudioDialog key={locale.language} character={{ ...identity, visual: { ...visual, id: 'mara' }, cardId: 'mara', cover: url,
                    readOnly: false, persona: false, submitting: false, onIdentity: noop, onSave: noop }}
                    idea={idea} onClose={() => setOpen(false)} />}
            </div> : <CharaStudio {...identity} visual={visual} cardId={cardId} cover={url} readOnly={state === 'readOnly'}
                persona={false} submitting={false} guided={false} onGuided={noop} onChatHost={noop} onIdentity={setIdentity}
                onBack={noop} onHome={noop} onSave={noop} onDirty={noop} onSuggestion={noop} />}
        </main>
    </CreditsContext.Provider></WorkspaceTestProvider>
}

const meta = {
    title: 'Creation/Character/Chara Studio',
    component: Demo,
    tags: ['autodocs'],
    args: { state: 'ready' },
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'The private visual sheet and editor. Ember marks the current choice, violet the image action. The original Mara illustrations, model and estimate are local fixtures. The proposal uses a prepared blue coat.' } },
    },
    beforeEach() {
        const fetchBlob = apiService.fetchProtectedMediaBlob
        const quote = apiService.quoteMedia
        const read = imageModels.getSnapshot
        const snapshot = { ...read(), status: 'ready' as const,
            list: imageList([gptProfile], { system: gptProfile.profile_id }) }
        imageModels.getSnapshot = () => snapshot
        apiService.fetchProtectedMediaBlob = async url => {
            const file = artwork[url.split('/').pop() ?? '']
            if (!file) throw new Error('No local artwork.')
            return (await fetch(file)).blob()
        }
        apiService.quoteMedia = async input => mediaQuote(input, balance)
        return () => {
            apiService.fetchProtectedMediaBlob = fetchBlob
            apiService.quoteMedia = quote
            imageModels.getSnapshot = read
        }
    },
} satisfies Meta<typeof Demo>
export default meta
type Story = StoryObj<typeof meta>

export const VisualSheet: Story = {}
export const PrivateDrafts: Story = { args: { state: 'privateDrafts' } }
export const ClientDrafts: Story = {
    args: { state: 'imports' },
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement)
        await userEvent.click(canvas.getByRole('button', { name: i18n.t('charaStudio.imports.title') + ' (1)' }))
    },
}
/** A file held over the sheet. Each template says what it would do with it, and the one under the pointer lights up. */
export const DropTargets: Story = {
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement)
        const tile = canvas.getByRole('button', { name: i18n.t('charaStudio.openTemplate', { label: i18n.t('charaStudio.expressions') }) })
        // A browser only accepts its own transfer object on a drag event.
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File(['pixels'], 'mara.png', { type: 'image/png' }))
        const box = tile.getBoundingClientRect()
        const at = { bubbles: true, cancelable: true, dataTransfer, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }
        tile.dispatchEvent(new DragEvent('dragenter', at))
        await canvas.findByText(i18n.t('charaStudio.drop.face'))
        tile.dispatchEvent(new DragEvent('dragover', at))
    },
}
export const AssistantReview: Story = { args: { state: 'assistant' } }
export const Empty: Story = { args: { state: 'empty' } }
export const Busy: Story = { args: { state: 'busy' } }
export const ReadOnly: Story = { args: { state: 'readOnly' } }
export const Failed: Story = { args: { state: 'failed' } }
export const Conflict: Story = { args: { state: 'conflict' } }
export const Proposal: Story = {
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement)
        await userEvent.click(canvas.getByRole('button', { name: i18n.t('charaStudio.openTemplate', { label: i18n.t('charaStudio.portrait') }) }))
        await userEvent.click(canvas.getByRole('button', { name: i18n.t('charaStudio.costume') }))
        const order = await canvas.findByRole('button', { name: new RegExp(i18n.t('charaStudio.tryEdit')) })
        // The price arrives first; then the review says what is sent before anything is.
        await waitFor(() => expect(order).toBeEnabled())
        await userEvent.click(order)
        const review = within(await within(document.body).findByRole('dialog', { name: i18n.t('imageProfiles.portrait.title') }))
        await userEvent.click(review.getByRole('button', { name: i18n.t('imageProfiles.portrait.send') }))
        await canvas.findByRole('slider', { name: i18n.t('charaStudio.compare') })
    },
}
export const NumberedSheet: Story = {
    play: async ({ canvasElement }) => {
        const canvas = within(canvasElement)
        await userEvent.click(canvas.getByRole('button', { name: i18n.t('charaStudio.openTemplate', { label: i18n.t('charaStudio.poses') }) }))
        await userEvent.click(canvas.getByRole('button', { name: i18n.t('charaStudio.poseNumber', { n: 3 }) }))
    },
}
