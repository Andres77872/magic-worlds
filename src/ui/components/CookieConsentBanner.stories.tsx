import type { Meta, StoryObj } from '@storybook/react-vite'
import { CookieConsentProvider } from '@/app/providers/CookieConsentProvider'
import { useCookieConsent } from '@/app/hooks/useCookieConsent'
import { Button } from '../primitives'
import { CookieConsentBanner } from './CookieConsentBanner'

function StorageDemo() {
    const { openPreferences } = useCookieConsent()
    return <><Button variant="secondary" onClick={openPreferences}>Cookies and storage</Button><CookieConsentBanner /></>
}

const meta = {
    title: 'Components/Cookies and storage',
    component: CookieConsentBanner,
    tags: ['autodocs'],
    parameters: { docs: { description: { component: 'The footer opens a storage explanation on request. Existing optional preferences can be withdrawn.' } } },
    decorators: [Story => <CookieConsentProvider><Story /></CookieConsentProvider>],
} satisfies Meta<typeof CookieConsentBanner>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { render: () => <StorageDemo /> }
