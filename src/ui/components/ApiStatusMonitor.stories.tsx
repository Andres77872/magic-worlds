import type { Meta, StoryObj } from '@storybook/react-vite'
import type { Decorator } from '@storybook/react-vite'
import type { ApiDependencyService } from '@/infrastructure/api'
import { ApiStatusMonitor } from './ApiStatusMonitor'

// The ids the API reports (`GET /health/dependencies`); the monitor reads them to
// tell which capability each dependency carries.
const services: ApiDependencyService[] = [
    { id: 'mysql', label: 'MySQL', status: 'ok', latency_ms: 3 },
    { id: 'api_auth', label: 'API Auth', status: 'ok', latency_ms: 52 },
    { id: 'llm_proxy', label: 'LLM Proxy', status: 'ok', latency_ms: 5 },
    { id: 'image_engine', label: 'Image Engine', status: 'ok' },
    { id: 'theme_song_engine', label: 'Theme Song Engine', status: 'ok' },
    { id: 'content_generation', label: 'Content Generation', status: 'ok', latency_ms: 3 },
    { id: 'tts_engine', label: 'TTS Engine', status: 'ok' },
    { id: 'voice_call', label: 'Voice Call', status: 'ok' },
]

const servicesWithOutage: ApiDependencyService[] = services.map((service) =>
    service.id === 'api_auth'
        ? { ...service, status: 'offline', latency_ms: undefined, message: 'Connection timed out after 3s.' }
        : service,
)

const servicesWithDegradation: ApiDependencyService[] = services.map((service) =>
    service.id === 'image_engine'
        ? { ...service, status: 'degraded', message: 'Provider latency is elevated; generation may take longer.' }
        : service,
)

const CHECKED_AT = '2026-06-15T05:29:03.000Z'

// The popover is anchored bottom-left of the rail button and grows up/right, so
// give the canvas room and pin the trigger to the bottom of the frame.
const railFrame: Decorator = (Story) => (
    <div className="relative flex min-h-[34rem] w-[15rem] items-end">
        <Story />
    </div>
)

const meta = {
    title: 'Components/ApiStatusMonitor',
    component: ApiStatusMonitor,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The floating service-status monitor opened from the sidebar status control. The control reports by exception: a quiet icon with a status dot while the service is fine, a coloured row that says so in words once something is degraded or down. Anchored to the rail (not a modal), the panel rises in with the app overlay motion and lists what people can do (sign in, save, chat, images, voice), each with a status badge and, when it has a problem, what that means for them. Verdant reads working, amber degraded, blood down, and the initial poll shows a parchment "checking" pulse. `showDependencies` adds the dependencies behind those rows, with messages and latency, for root.',
            },
        },
    },
    decorators: [railFrame],
    argTypes: {
        status: { control: 'inline-radio', options: ['checking', 'online', 'degraded', 'offline'] },
        collapsed: { control: 'boolean' },
        panel: { control: 'boolean', description: 'Inside the mobile drawer: always a labelled row.' },
        showDependencies: { control: 'boolean', description: 'Also list the dependencies behind each capability. Root only.' },
        defaultOpen: { control: 'boolean' },
        services: { control: false },
        checkedAt: { control: false },
    },
    args: {
        status: 'online',
        services,
        checkedAt: CHECKED_AT,
        collapsed: false,
        panel: false,
        showDependencies: false,
        defaultOpen: true,
    },
} satisfies Meta<typeof ApiStatusMonitor>

export default meta
type Story = StoryObj<typeof meta>

export const AllOnline: Story = {}

export const SignInOffline: Story = {
    args: { status: 'offline', services: servicesWithOutage },
}

export const ImagesDegraded: Story = {
    args: { status: 'degraded', services: servicesWithDegradation },
}

/** What root sees: the same rows, then the dependencies, open while one has a problem. */
export const RootWithDependencies: Story = {
    args: { status: 'offline', services: servicesWithOutage, showDependencies: true },
}

export const Checking: Story = {
    args: { status: 'checking', services: [], checkedAt: undefined },
}

export const DetailsUnavailable: Story = {
    args: { status: 'online', services: [], checkedAt: undefined },
}

/** The control at rest: an icon and a dot. Its name is in the tooltip. */
export const QuietWhileOnline: Story = {
    args: { defaultOpen: false },
}

/** A fault takes a row and says what is wrong in words, not only in colour. */
export const FaultRow: Story = {
    args: { status: 'degraded', services: servicesWithDegradation, defaultOpen: false },
}

/** The drawer has no account row to sit beside, so the control keeps its label. */
export const InDrawer: Story = {
    args: { panel: true, defaultOpen: false },
}
