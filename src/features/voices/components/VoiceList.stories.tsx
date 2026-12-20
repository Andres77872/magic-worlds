import { useState, type ComponentProps } from 'react'
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import type { StoredCharacterVoice } from '@/shared'
import { voiceDisplayName } from '@/shared/voice'
import { VoiceStoryProviders } from '../storybook/VoiceStoryProviders'
import { installVoiceStoryApi, type VoiceStoryApiOptions } from '../storybook/voiceStoryApi'
import { voiceFromCatalog } from '../voiceFromCatalog'
import { voiceFromPreset } from '../voiceFromPreset'
import {
    ELDRIN,
    IDRIS_SPANISH,
    LIST_CATALOG,
    LIST_SAVED,
    MAREN,
    ORRIN_NARRATION_ONLY,
    SAVED_FIRESIDE,
    SAVED_HARBOUR,
    SELA_LEAVING,
    TOBIAS_RESTRICTED,
    PROVISIONAL_LANGUAGE,
    STORED_ONLY,
    listVoice,
    refusedEverywhere,
} from '../voiceListFixtures'
import type { VoiceListSide } from '../voiceListMemory'
import { VoiceList } from './VoiceList'

/** The account's two saved voices and the whole harbour catalog. */
const SAVED_API: VoiceStoryApiOptions = { presets: [SAVED_HARBOUR, SAVED_FIRESIDE], catalog: LIST_CATALOG }

/** A catalog with a row for each reason the server gives a call. */
const UNUSABLE_CATALOG = [
    ELDRIN,
    ORRIN_NARRATION_ONLY,
    TOBIAS_RESTRICTED,
    listVoice({ voice_key: 'vk_c0c0c0c0d1d1d1d1e2e2e2e2f3f3f3f3', display_name: 'Wren', description: 'A voice that left the catalog.', status: 'removed', usable: refusedEverywhere('voice_removed') }),
    listVoice({ voice_key: 'vk_a4a4a4a4b5b5b5b5c6c6c6c6d7d7d7d7', display_name: 'Calder', description: 'A storm-weathered sailor, on a provider that is down.', provider: 'fish_audio', usable: refusedEverywhere('provider_unavailable') }),
]

const withProviders: Decorator = function WithVoiceProviders(Story) {
    return (
        <VoiceStoryProviders>
            <div className="w-[min(560px,calc(100vw-3rem))] rounded-xl border border-line-faint bg-ink-800 p-4">
                <Story />
            </div>
        </VoiceStoryProviders>
    )
}

type ListDemoProps = Omit<ComponentProps<typeof VoiceList>, 'onPick'> & {
    /** The side the list opens on. */
    initialSide?: VoiceListSide
}

/** The list with the voice it hands back shown above it, as a host would write it. */
function ListDemo({ initialSide, currentVoice = null, ...props }: ListDemoProps) {
    const [voice, setVoice] = useState<StoredCharacterVoice | null>(currentVoice)
    const [side, setSide] = useState<VoiceListSide | undefined>(initialSide)
    return (
        <div className="flex flex-col gap-3">
            <p className="font-ui text-sm text-parchment-300" role="status">
                Voice: <span className="text-parchment-50">{voice ? voiceDisplayName(voice, null) ?? 'Unnamed voice' : 'None chosen yet'}</span>
            </p>
            <VoiceList {...props} currentVoice={voice} side={side} onSideChange={setSide} onPick={pick => setVoice(pick.voice)} />
        </div>
    )
}

const meta = {
    title: 'Voices/VoiceList',
    component: ListDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The one list of voices, used wherever a voice is chosen. A switch between your saved voices and all voices; the search and filters are remembered for the place the list is used, so closing and reopening returns to the same spot. Every row has a play button for the voice’s own sample (free), and the player sits in a slot at the bottom that is always there, so starting a sample moves nothing. A row the server says cannot be used on this surface stays reachable, its “Use” is disabled, and it says why in the server’s terms, naming the voice heard instead when there is one. Ember marks the voice in use. Every story runs against local fakes; Storybook plays no audio, so a sample says it could not load.',
            },
        },
    },
    beforeEach: (context) => installVoiceStoryApi(context.parameters.voiceApi as VoiceStoryApiOptions | undefined),
    decorators: [withProviders],
    argTypes: {
        surface: { control: 'inline-radio', options: ['narration', 'call'], description: 'What the voice is picked for: decides which of the server’s answers disables a row.' },
        sides: { control: 'inline-radio', options: ['both', 'voices'] },
        initialSide: { control: 'inline-radio', options: ['saved', 'all'] },
        language: { control: 'text' },
        currentVoice: { control: false },
        player: { control: false },
        searchRef: { control: false },
        recommendedFor: { control: false },
        onManageVoice: { control: false },
    },
    args: {
        surface: 'narration',
        memoryKey: 'story',
        manageHref: '#voice-studio?view=saved',
        slotClassName: 'bg-ink-800',
    },
} satisfies Meta<typeof ListDemo>

export default meta
type Story = StoryObj<typeof meta>

export const SavedVoices: Story = {
    name: 'Saved voices',
    parameters: { voiceApi: SAVED_API },
}

export const AllVoices: Story = {
    name: 'All voices',
    args: { initialSide: 'all' },
    parameters: { voiceApi: SAVED_API },
}

export const VoiceInUse: Story = {
    name: 'The voice in use is marked',
    args: { currentVoice: voiceFromCatalog(MAREN) },
    parameters: { voiceApi: SAVED_API },
}

export const SavedVoiceInUse: Story = {
    name: 'A saved voice in use is marked',
    args: { currentVoice: voiceFromPreset(SAVED_HARBOUR) },
    parameters: { voiceApi: SAVED_API },
}

export const SavedVoicesRefusedForCalls: Story = {
    name: 'Saved voices a call cannot use',
    args: { surface: 'call' },
    parameters: { voiceApi: { presets: LIST_SAVED, catalog: LIST_CATALOG } satisfies VoiceStoryApiOptions },
}

export const VoicesRefusedForCalls: Story = {
    name: 'All voices a call cannot use',
    args: { surface: 'call', initialSide: 'all' },
    parameters: { voiceApi: { presets: [SAVED_HARBOUR], catalog: UNUSABLE_CATALOG } satisfies VoiceStoryApiOptions },
}

export const SpanishCard: Story = {
    name: 'For a Spanish card',
    args: { language: 'es', initialSide: 'all' },
    parameters: { voiceApi: { presets: [SAVED_HARBOUR], catalog: [ELDRIN, IDRIS_SPANISH, MAREN, SELA_LEAVING] } satisfies VoiceStoryApiOptions },
}

export const PublishedNarration: Story = {
    name: 'Narration · saved access, provisional language and pending check',
    args: { initialSide: 'all', surface: 'narration', currentVoice: voiceFromCatalog(STORED_ONLY) },
    parameters: { voiceApi: { presets: [SAVED_FIRESIDE],
        catalog: [STORED_ONLY, PROVISIONAL_LANGUAGE, { ...MAREN, usable: undefined }] } satisfies VoiceStoryApiOptions },
}

export const NoSavedVoices: Story = {
    name: 'No saved voices yet',
    parameters: { voiceApi: { presets: [], catalog: LIST_CATALOG } satisfies VoiceStoryApiOptions },
}

export const NoVoicesMatch: Story = {
    name: 'No voices match',
    args: { initialSide: 'all' },
    parameters: { voiceApi: { presets: [SAVED_HARBOUR], catalog: [] } satisfies VoiceStoryApiOptions },
}

export const Loading: Story = {
    name: 'Loading',
    parameters: { voiceApi: { context: 'loading', catalog: 'loading' } satisfies VoiceStoryApiOptions },
}

export const SavedVoicesFailed: Story = {
    name: 'Saved voices could not be loaded',
    parameters: { voiceApi: { context: 'fail' } satisfies VoiceStoryApiOptions },
}

export const CatalogUnavailable: Story = {
    name: 'All voices unavailable',
    args: { initialSide: 'all' },
    parameters: { voiceApi: { presets: [SAVED_HARBOUR], catalog: 'unavailable' } satisfies VoiceStoryApiOptions },
}

export const CatalogOnly: Story = {
    name: 'The catalog alone (Voice Studio)',
    args: { sides: 'voices', allLanguagesInitially: true, manageHref: null },
    parameters: { voiceApi: SAVED_API },
}
