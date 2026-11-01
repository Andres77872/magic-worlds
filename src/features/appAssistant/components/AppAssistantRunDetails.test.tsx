import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { setAllTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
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
})
