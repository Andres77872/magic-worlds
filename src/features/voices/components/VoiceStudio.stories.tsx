import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import type { VoicePresetV2 } from '@/shared'
import {
    CAPABILITIES_EL_PLUS,
    CATALOG_ELDRIN,
    PRESET_V2_GLOBAL,
    PRESET_V2_USER,
    VOICE_KEY_SELA,
} from '../fixtures'
import { VoiceStoryProviders } from '../storybook/VoiceStoryProviders'
import { installVoiceStoryApi, type VoiceStoryApiOptions } from '../storybook/voiceStoryApi'
import { VoiceStudio } from './VoiceStudio'
import { CAPABILITIES_FISH, CATALOG_FISH, PRESET_FISH } from '../fishFixtures'

/** A saved voice on a leaving voice: its card offers "Switch to Maren" (05 §7.8). */
const PRESET_LEAVING: VoicePresetV2 = {
    ...PRESET_V2_USER,
    preset_id: 'user-night-ferry',
    name: 'Night ferry',
    description: 'Calls the last crossing.',
    voice_key: VOICE_KEY_SELA,
    voice_name: 'Sela',
}

const STUDIO_API: VoiceStoryApiOptions = {
    capabilities: CAPABILITIES_EL_PLUS,
    presets: [PRESET_V2_USER, PRESET_LEAVING, PRESET_V2_GLOBAL],
    catalog: [CATALOG_ELDRIN, CATALOG_FISH],
}

const withProviders: Decorator = function WithVoiceProviders(Story) {
    return (
        <VoiceStoryProviders>
            <div className="mx-auto max-w-5xl p-6">
                <Story />
            </div>
        </VoiceStoryProviders>
    )
}

const meta = {
    title: 'Voices/VoiceStudio',
    component: VoiceStudio,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        voiceApi: STUDIO_API,
        docs: {
            description: {
                component:
                    'Explore distinct voices first, listen, and save a voice for your characters. Saved voices have their own tab. The page shows at once and reads its voice data (capabilities, saved voices, the account’s language) in one shared read; one preview plays at a time and one credit confirmation serves the page. Every story uses local API fixtures.',
            },
        },
    },
    beforeEach: (context) => installVoiceStoryApi(context.parameters.voiceApi as VoiceStoryApiOptions | undefined),
    decorators: [withProviders],
    argTypes: {
        initialTab: { control: 'inline-radio', options: ['catalog', 'saved'] },
        onTabChange: { control: false },
        onCreateVoice: { control: false, description: 'Root only: open the console on voice creation.' },
        onManageVoices: { control: false, description: 'Root only: open the console catalog.' },
        onManageVoice: { control: false, description: 'Root only: open one catalog voice in the console.' },
    },
} satisfies Meta<typeof VoiceStudio>

export default meta
type Story = StoryObj<typeof meta>

/** The account's saved voices (one on a leaving voice) and a recommended one. */
export const Default: Story = {}

export const SavedVoices: Story = { args: { initialTab: 'saved' } }

/** Fish uses the shared studio with curated moods and narration-only eligibility. */
export const FishAudio: Story = {
    parameters: { voiceApi: { capabilities: CAPABILITIES_FISH, presets: [PRESET_FISH], catalog: [CATALOG_FISH] } },
}

/**
 * A root account: the header opens the voice console (manage the catalog,
 * create a voice), and each catalog voice has a "Manage" shortcut to its
 * console drawer. Consumers see none of these.
 */
export const RootTools: Story = {
    args: { onCreateVoice: fn(), onManageVoices: fn(), onManageVoice: fn(), onTabChange: fn() },
}

export const Empty: Story = {
    args: { initialTab: 'saved' },
    parameters: { voiceApi: { capabilities: CAPABILITIES_EL_PLUS, presets: [] } },
}

/** The voice data has not answered yet: the studio and its tabs show, the saved list is a placeholder. */
export const VoiceDataLoading: Story = {
    args: { initialTab: 'saved' },
    parameters: { voiceApi: { ...STUDIO_API, context: 'loading' } },
}

/** The voice data could not be read: the saved list says so, with a retry. */
export const VoiceDataUnavailable: Story = {
    args: { initialTab: 'saved' },
    parameters: { voiceApi: { ...STUDIO_API, context: 'fail' } },
}

/** No capabilities in the voice data: the editor's settings show read-only with a retry. */
export const CapabilitiesUnavailable: Story = {
    args: { initialTab: 'saved' },
    parameters: { voiceApi: { ...STUDIO_API, capabilities: 'fail' } },
}

/**
 * AC-S3 / AC-P5: the usage strip (previews, narration characters, call minutes left
 * today) and a Plus account past its 3 free renders: tuned saved voices read
 * "Preview · 1 credit" and the first paid render asks once per session.
 */
export const UsageAndCredits: Story = {
    args: { initialTab: 'saved' },
    parameters: {
        voiceApi: {
            ...STUDIO_API,
            membership: {
                plan_code: 'plus',
                previews_left: 6,
                limits: { voice_preview: { daily_limit: 10, used_today: 4, max_in_flight: 1, in_flight: 0, credit_cost: 1 } },
                narration_chars_used: 7_250,
                narration_chars_limit: 20_000,
                call_seconds_used: 420,
                call_seconds_limit: 1_800,
            },
        },
    },
}

/** 05 §7.7: no narration left today, so the usage strip carries the danger `daily_limit` badge. */
export const NarrationSpent: Story = {
    args: { initialTab: 'saved' },
    parameters: {
        voiceApi: {
            ...STUDIO_API,
            membership: {
                plan_code: 'plus',
                previews_left: 6,
                narration_chars_used: 20_000,
                narration_chars_limit: 20_000,
                call_seconds_used: 420,
                call_seconds_limit: 1_800,
            },
        },
    },
}
