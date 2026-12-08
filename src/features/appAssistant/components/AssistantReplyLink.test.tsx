import { beforeEach as beforeEachGrantedFeatures } from 'vitest'
import { setAllTestFeatureFlags as grantFixtureFeatures } from '@/shared/hooks/testing/featureFlagTestUtils'
beforeEachGrantedFeatures(() => grantFixtureFeatures(true))
import { setTestFeatureFlags, setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { availableAssistantSuggestions } from '../assistantSuggestions'
import { isAssistantLinkFeatureEnabled } from '../replyLinks'
import { AssistantReplyLink } from './AssistantReplyLink'

beforeEach(() => { setAllTestFeatureFlags(true) })
afterEach(() => vi.unstubAllEnvs())

describe('assistant availability with mixed product flags', () => {
    it('offers only available product starters while the guide and library stay usable', () => {
        setTestFeatureFlags({ voices: false })
        setTestFeatureFlags({ adventures: false })
        setTestFeatureFlags({ lorebooks: false })
        expect(availableAssistantSuggestions(['guide', 'library', 'lorebooks', 'resources']).map(item => item.key)).toEqual(['tour', 'library'])
    })

    it.each(['#/voices', '#/calls', '#/gallery/adventures?card=old', '#/lorebook?lorebook=old', '#/story?story=old',
        '#/gallery/resources?resource=old', '#/community', '#/assistant'])(
        'keeps historical prose but removes the unavailable link %s', (href) => {
            setAllTestFeatureFlags(false)
            const message = { href, text: 'Stored historical reference' }
            const original = structuredClone(message)
            render(<AssistantReplyLink href={message.href}>{message.text}</AssistantReplyLink>)
            expect(screen.getByText(message.text)).toBeInTheDocument()
            expect(screen.queryByRole('link')).not.toBeInTheDocument()
            expect(message).toEqual(original)
        },
    )

    it('keeps narration-related navigation when voices are on but calls are off', () => {
        setTestFeatureFlags({ calls: false })
        expect(availableAssistantSuggestions(['guide']).map(item => item.key)).toContain('voices')
        expect(isAssistantLinkFeatureEnabled('#/voices')).toBe(true)
        expect(isAssistantLinkFeatureEnabled('#/calls')).toBe(false)
        render(<AssistantReplyLink href="#/voices">Voice studio</AssistantReplyLink>)
        expect(screen.getByRole('link', { name: 'Voice studio' })).toHaveAttribute('href', '#/voices')
    })

    it('checks same-origin absolute links and leaves external and core links intact', () => {
        setTestFeatureFlags({ voices: false })
        expect(isAssistantLinkFeatureEnabled(`${window.location.origin}/#/voices`)).toBe(false)
        expect(isAssistantLinkFeatureEnabled('https://example.com/#/voices')).toBe(true)
        expect(isAssistantLinkFeatureEnabled('#/gallery/characters?card=character')).toBe(true)
    })

    it('blocks disabled public and group routes while keeping ordinary character links', () => {
        setTestFeatureFlags({ communityCards: false })
        setTestFeatureFlags({ groupChats: false })
        expect(isAssistantLinkFeatureEnabled('#/community?card_type=character&character_role=character')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/chatroom?mode=group-chat')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/chatroom')).toBe(true)
        expect(isAssistantLinkFeatureEnabled('#/character-chat?session=7&mode=group-chat')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/character-chat?session=8')).toBe(true)
        expect(isAssistantLinkFeatureEnabled('#/library?card_type=character&character_role=character&reveal=character%3Aold')).toBe(true)
        // A stored reply's retired gallery link is judged as the route it opens now.
        expect(isAssistantLinkFeatureEnabled('#/gallery/characters?view=public')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/gallery/characters?mode=group-chat')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/gallery/characters?card=old')).toBe(true)
    })

    it('blocks adventure cards in the Library and in Community when adventures are off', () => {
        setTestFeatureFlags({ adventures: false })
        expect(isAssistantLinkFeatureEnabled('#/library?card_type=adventure_template')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/library?reveal=adventure_template%3At1')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/community?card=adventure_template%3At1')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/gallery/adventures?card=t1')).toBe(false)
        expect(isAssistantLinkFeatureEnabled('#/library?card_type=world')).toBe(true)
        expect(isAssistantLinkFeatureEnabled('#/community')).toBe(true)
    })
})
