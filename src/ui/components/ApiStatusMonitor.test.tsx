import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ApiDependencyService } from '@/infrastructure/api'
import { ApiStatusMonitor } from './ApiStatusMonitor'

const services: ApiDependencyService[] = [
    { id: 'mysql', label: 'MySQL', status: 'ok', latency_ms: 3 },
    { id: 'api_auth', label: 'API Auth', status: 'offline', message: 'Connection timed out.' },
]

function stubRect(element: Element) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
        x: 32,
        y: 80,
        top: 80,
        left: 32,
        right: 72,
        bottom: 120,
        width: 40,
        height: 40,
        toJSON: () => ({}),
    } as DOMRect)
}

/** The status each listed capability shows, in order. */
function shownCapabilities() {
    return [...document.querySelectorAll('[data-capability]')].map((row) => [
        row.getAttribute('data-capability'),
        row.getAttribute('data-status'),
    ])
}

describe('ApiStatusMonitor', () => {
    it('opens the status panel from the trigger and says what people can and cannot do', () => {
        render(<ApiStatusMonitor status="offline" services={services} />)

        expect(screen.queryByRole('dialog')).toBeNull()

        const trigger = screen.getByRole('button', { name: 'Service offline' })
        expect(trigger).toHaveAttribute('aria-expanded', 'false')
        fireEvent.click(trigger)

        const dialog = within(screen.getByRole('dialog', { name: 'Service status' }))
        expect(trigger).toHaveAttribute('aria-expanded', 'true')
        expect(shownCapabilities()).toEqual([['account', 'offline'], ['saving', 'ok']])
        expect(dialog.getByText('Sign-in and account')).toBeInTheDocument()
        expect(dialog.getByText('Signing in and account changes are unavailable.')).toBeInTheDocument()
        expect(dialog.getByText('Saving and loading')).toBeInTheDocument()
        expect(dialog.getByText('1 area has a problem.')).toBeInTheDocument()
    })

    it('keeps the names, messages and timings of the dependencies out of the panel', () => {
        render(<ApiStatusMonitor status="offline" services={services} defaultOpen />)

        const dialog = within(screen.getByRole('dialog'))
        expect(dialog.queryByText('MySQL')).toBeNull()
        expect(dialog.queryByText('API Auth')).toBeNull()
        expect(dialog.queryByText('Connection timed out.')).toBeNull()
        expect(dialog.queryByText('3ms')).toBeNull()
        expect(dialog.queryByText('Backend dependencies')).toBeNull()
    })

    it('lists the dependencies for an operator, open while one of them has a problem', () => {
        const { rerender } = render(<ApiStatusMonitor status="offline" services={services} showDependencies defaultOpen />)

        const details = screen.getByText('Backend dependencies').closest('details')!
        expect(details).toHaveAttribute('open')
        expect(within(details).getByText('API Auth')).toBeInTheDocument()
        expect(within(details).getByText('Connection timed out.')).toBeInTheDocument()
        expect(within(details).getByText('3ms')).toBeInTheDocument()
        expect(within(details).getByText('1 dependency offline')).toBeInTheDocument()

        rerender(
            <ApiStatusMonitor
                status="online"
                services={services.map((service) => ({ ...service, status: 'ok' }))}
                showDependencies
                defaultOpen
            />,
        )
        expect(screen.getByText('Backend dependencies').closest('details')).not.toHaveAttribute('open')
        expect(screen.getByText('Everything is working.')).toBeInTheDocument()
    })

    it('gives each capability the worst status among the dependencies behind it', () => {
        render(
            <ApiStatusMonitor
                status="degraded"
                defaultOpen
                services={[
                    {
                        id: 'magic_worlds_api',
                        label: 'Magic Worlds API',
                        status: 'degraded',
                        components: [
                            { id: 'llm_proxy', label: 'LLM Proxy', status: 'ok' },
                            { id: 'image_engine', label: 'Image Engine', status: 'ok' },
                            { id: 'tts_engine', label: 'TTS Engine', status: 'ok' },
                            { id: 'voice_call', label: 'Voice Call', status: 'ok' },
                            {
                                id: 'speech_providers',
                                label: 'Speech Providers',
                                status: 'degraded',
                                components: [
                                    { id: 'narration', label: 'Narration', status: 'degraded' },
                                    { id: 'call', label: 'Voice Call', status: 'ok' },
                                ],
                            },
                        ],
                    },
                    { id: 'llm_providers', label: 'LLM Providers / Agent AI', status: 'offline' },
                    {
                        id: 'user_providers',
                        label: 'User / Auth Providers',
                        status: 'degraded',
                        components: [
                            { id: 'database', label: 'Database', status: 'ok' },
                            { id: 'redis', label: 'Redis', status: 'degraded' },
                        ],
                    },
                ]}
            />,
        )

        expect(shownCapabilities()).toEqual([
            // The sign-in service's own parts are a sign-in problem.
            ['account', 'degraded'],
            ['text', 'offline'],
            ['images', 'ok'],
            ['narration', 'degraded'],
            ['calls', 'ok'],
        ])
        expect(screen.getByText('3 areas have a problem.')).toBeInTheDocument()
        expect(screen.getByText('Narration and voice previews may be slow or fail.')).toBeInTheDocument()
    })

    it('reports a dependency it does not know as another service with a problem, never as silence', () => {
        const unknown = (status: string): ApiDependencyService[] => [
            { id: 'mysql', label: 'MySQL', status: 'ok' },
            { id: 'new_engine', label: 'New Engine', status },
        ]
        const { rerender } = render(<ApiStatusMonitor status="online" services={unknown('ok')} defaultOpen />)
        expect(shownCapabilities()).toEqual([['saving', 'ok']])

        rerender(<ApiStatusMonitor status="degraded" services={unknown('degraded')} defaultOpen />)
        expect(shownCapabilities()).toEqual([['saving', 'ok'], ['other', 'degraded']])
        expect(screen.getByText('Other services')).toBeInTheDocument()
    })

    it('says so when the status of each feature is not available', () => {
        const { rerender } = render(<ApiStatusMonitor status="online" services={[]} defaultOpen />)

        expect(screen.getByText('The service is reachable, but the status of each feature is not available yet.')).toBeInTheDocument()
        expect(shownCapabilities()).toEqual([])

        rerender(<ApiStatusMonitor status="offline" services={[]} defaultOpen />)
        expect(screen.getByText('The service is not responding. Saving and other actions may fail until it returns.')).toBeInTheDocument()
    })

    it('closes on Escape', () => {
        render(<ApiStatusMonitor status="online" services={services} defaultOpen />)

        const trigger = screen.getByRole('button')
        expect(trigger).toHaveAttribute('aria-expanded', 'true')
        fireEvent.keyDown(window, { key: 'Escape' })
        expect(trigger).toHaveAttribute('aria-expanded', 'false')
    })

    it('shows the collapsed status tooltip in a body portal', () => {
        render(<ApiStatusMonitor status="online" services={services} collapsed />)

        const trigger = screen.getByRole('button', { name: 'Service online' })
        const wrapper = trigger.parentElement as HTMLElement
        stubRect(wrapper)
        fireEvent.mouseEnter(wrapper)

        const tooltip = screen.getByRole('tooltip', { name: 'Service online' })
        expect(tooltip.parentElement).toBe(document.body)
        expect(wrapper).not.toContainElement(tooltip)
    })
})
