import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { TEST_WORKSPACE_ID } from '@/shared/hooks/testing/workspaceTestUtils'
import { savedRun } from '../appAssistantTools.fixtures'
import { AppAssistantRunDetails } from './AppAssistantRunDetails'

beforeEach(() => setAllTestFeatureFlags(true))
describe('checked app run details', () => {
    it('keeps source quotes, map relationships and saved receipts with their reply', () => {
        render(<AppAssistantRunDetails run={savedRun} />)
        expect(screen.getByText('Saved')).toBeInTheDocument()
        expect(screen.getByRole('link', { name: savedRun.actions[0].title })).toHaveAttribute('href', savedRun.actions[0].href)
        fireEvent.click(screen.getByText('Sources · 1'))
        expect(screen.getByText('She heard the bells beneath the harbor.')).toBeVisible()
        fireEvent.click(screen.getByText('Content map · The drowned bells'))
        expect(screen.getByText('The drowned bells · contains · Arrival')).toBeVisible()
    })
    it('marks incomplete reads without claiming a saved mutation', () => {
        render(<AppAssistantRunDetails run={{ ...savedRun, actions: [], coverage: { complete: false } }} />)
        expect(screen.getByText('Partial coverage')).toBeInTheDocument()
        expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    })
    it('opens the cited scene from an existing manuscript quote in its workspace', () => {
        const source = { ...savedRun.evidence[0], href: `#/story?workspace=${TEST_WORKSPACE_ID}&story=novel-1` }
        render(<AppAssistantRunDetails run={{ ...savedRun, evidence: [source] }} />)
        fireEvent.click(screen.getByText('Sources · 1'))
        expect(screen.getByRole('link', { name: source.title })).toHaveAttribute('href', source.href + '&scene=scene-1')
    })
    it('shows the saved message position and opens the source chat', () => {
        const href = '#/character-chat?session=7'
        render(<AppAssistantRunDetails run={{ ...savedRun, evidence: [{
            ...savedRun.evidence[0], ref: { kind: 'character_chat', id: '7' },
            title: 'Harbor chat', href, section: '20', sequence: 6, message_role: 'assistant',
        }] }} />)
        fireEvent.click(screen.getByText('Sources · 1'))
        expect(screen.getByText('Message 6 · Assistant')).toBeVisible()
        expect(screen.getByRole('link', { name: 'Harbor chat' })).toHaveAttribute('href', href)
    })
    it('labels a matching participant and opens their group conversation', () => {
        const href = `#/character-chat?workspace=${TEST_WORKSPACE_ID}&session=7&mode=group-chat`
        render(<AppAssistantRunDetails run={{ ...savedRun, evidence: [{
            id: 'a'.repeat(64), ref: { kind: 'group_chat', id: '7' }, title: 'Night watch',
            text: 'Kai', revision: '1', href, basis: 'conversation_participant',
        }] }} />)
        fireEvent.click(screen.getByText('Sources · 1'))
        expect(screen.getByText('Participant')).toBeVisible()
        expect(screen.getByText('Kai')).toBeVisible()
        expect(screen.getByRole('link', { name: 'Night watch' })).toHaveAttribute('href', href)
    })
})
