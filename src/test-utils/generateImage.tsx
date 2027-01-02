import type { ReactElement } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { CreditsContext } from '@/features/credits/context'
import { fixtureContext } from '@/features/credits/credit.fixtures'

/** Renders with an account balance: an app image model only runs at a price it can show. */
export const renderWithCredits = (node: ReactElement) =>
    render(<CreditsContext.Provider value={fixtureContext}>{node}</CreditsContext.Provider>)

/** Accepts the review an app image model shows first. Nothing is sent before it. */
export async function acceptImageReview() {
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Review image' })).getByRole('button', { name: 'Generate' }))
}

/** Presses the named generate button once the model and its price are in, and accepts the review. */
export async function generateImage(name: RegExp) {
    await screen.findByRole('button', { name: /^Image model: / })
    const button = await screen.findByRole('button', { name })
    await waitFor(() => { if ((button as HTMLButtonElement).disabled) throw new Error('The image cannot be generated yet.') })
    fireEvent.click(button)
    await acceptImageReview()
}
