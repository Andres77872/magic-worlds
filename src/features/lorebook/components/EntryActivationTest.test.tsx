import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { LoreActivationPreviewResponse, LoreActivationResult, Lorebook, LorebookEntry } from '@/shared'
import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { DEFAULT_LOREBOOK_SETTINGS, normalizeLorebookEntry } from '../lorebookTransforms'
import { ENTRY_TEST_WAIT_MS } from './EntryActivationTest'
import { LoreEntryEditor } from './LoreEntryEditor'

const previewLoreActivation = vi.fn()
const market = normalizeLorebookEntry({
    id: 'market', title: 'Glass Market', entryType: 'place', content: 'A bazaar under the bridge.', keys: ['glass market', 'bazaar'],
}, 'book-1')
const guild = normalizeLorebookEntry({ id: 'guild', title: 'Harbor guild', content: 'They tax every ship.', keys: ['guild'] }, 'book-1')
const book = (entry: LorebookEntry, changes: Partial<Lorebook> = {}): Lorebook => ({
    id: 'book-1', name: 'Harbor', description: '', tags: [], enabled: true, settings: DEFAULT_LOREBOOK_SETTINGS,
    entries: [entry, guild], attachments: [], metadata: { resources: [] }, ...changes,
})

function answer(row: Partial<LoreActivationResult> & { reasonCode?: string }): LoreActivationPreviewResponse {
    return {
        targetKind: 'global', activeAttachments: [], totalEstimatedTokens: 0, tokenBudget: 1200, promptPreview: null, issues: [],
        results: [{
            entryId: 'market', lorebookId: 'draft', title: '', matchedKeys: [], status: 'skipped', estimatedTokens: 6,
            insertionOrder: 0, priority: 0, ...row,
        }],
    }
}

function editor(entry: LorebookEntry = market, options: { readOnly?: boolean; book?: Partial<Lorebook> } = {}) {
    const state = createWorkspaceTestState({ api: { previewLoreActivation } })
    const view = (next: LorebookEntry) => (
        <WorkspaceTestProvider state={state}>
            <LoreEntryEditor entry={next} onChange={vi.fn()} readOnly={options.readOnly} test={{ book: book(next, options.book) }} />
        </WorkspaceTestProvider>
    )
    const result = render(view(entry))
    return { ...result, rerenderWith: (next: LorebookEntry) => result.rerender(view(next)) }
}
const line = () => screen.getByRole('textbox', { name: 'Test' })
const type = (value: string) => fireEvent.change(line(), { target: { value } })
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const status = () => screen.getByRole('status')

beforeEach(() => {
    vi.useFakeTimers()
    previewLoreActivation.mockReset()
    setTestFeatureFlags({ lorebooks: true, lorebookResources: false })
})
afterEach(() => vi.useRealTimers())

it('asks once the typing pauses, about this entry alone, and names the keyword that activates it', async () => {
    previewLoreActivation.mockResolvedValue(answer({ status: 'activated', matchedKeys: ['bazaar'] }))
    editor()
    expect(status()).toHaveTextContent('Type a line and you will see whether this entry would activate.')

    type('Meet me at the baz')
    type('Meet me at the bazaar')
    expect(status()).toHaveTextContent('Checking…')
    await wait(ENTRY_TEST_WAIT_MS - 1)
    expect(previewLoreActivation).not.toHaveBeenCalled()

    await wait(1)
    expect(previewLoreActivation).toHaveBeenCalledTimes(1)
    const request = previewLoreActivation.mock.calls[0][0]
    expect(request.messages).toEqual([{ role: 'user', content: 'Meet me at the bazaar' }])
    // A copy of the book that holds only this entry, as the editor has it now.
    expect(request.overrides.lorebooks).toHaveLength(1)
    expect(request.overrides.lorebooks[0]).toMatchObject({ id: 'draft', enabled: true, settings: DEFAULT_LOREBOOK_SETTINGS })
    expect(request.overrides.lorebooks[0].entries).toEqual([{ ...market, lorebookId: 'draft' }])
    expect(status()).toHaveTextContent('It would activate on “bazaar”.')
})

it.each([
    [{ reasonCode: 'no_match' }, 'It would not activate on this line.'],
    [{ reasonCode: 'missing_secondary', matchedKeys: ['bazaar'] }, 'It found “bazaar”, but the condition also asks for its extra words.'],
    [{ reasonCode: 'blocked_secondary', matchedKeys: ['bazaar', 'closed'] }, 'It found “bazaar”, “closed”, but its extra words block it.'],
    [{ reasonCode: 'entry_budget', matchedKeys: ['bazaar'] }, 'The words match, but its text is over the entry token cap.'],
    [{ reasonCode: 'book_budget', matchedKeys: ['bazaar'] }, 'The words match, but its text does not fit in the space for this book in each reply.'],
    [{ reasonCode: 'invalid_pattern' }, 'One of its keywords is not a valid regular expression.'],
    [{ reasonCode: 'a_reason_added_later' }, 'It would not activate on this line.'],
])('says in a sentence why the server leaves it out (%o)', async (row, sentence) => {
    previewLoreActivation.mockResolvedValue(answer(row))
    editor()
    type('the bazaar is closed')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(status()).toHaveTextContent(sentence)
})

it.each([
    ['an entry turned off', { ...market, enabled: false }, {}, 'It is turned off: it will not activate even when it matches.'],
    ['an entry without keywords', { ...market, keys: [] }, {}, 'Without keywords it never activates. Add at least one.'],
    ['a book turned off', market, { enabled: false }, 'The book is turned off: none of its entries activate.'],
])('answers without asking for %s', async (_, entry, changes, sentence) => {
    editor(entry, { book: changes })
    type('the glass market')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(status()).toHaveTextContent(sentence)
    expect(previewLoreActivation).not.toHaveBeenCalled()
})

it('fills an example line from the first keyword', () => {
    editor()
    fireEvent.click(screen.getByRole('button', { name: 'Use an example line' }))
    expect(line()).toHaveValue('Last night someone asked about glass market.')
})

it('keeps the answer on screen while it asks again after an edit that does not change the keywords', async () => {
    previewLoreActivation.mockResolvedValue(answer({ status: 'activated', matchedKeys: ['bazaar'] }))
    const view = editor()
    type('the bazaar')
    await wait(ENTRY_TEST_WAIT_MS)

    previewLoreActivation.mockResolvedValue(answer({ reasonCode: 'book_budget', matchedKeys: ['bazaar'] }))
    view.rerenderWith({ ...market, content: 'A bazaar under the bridge, open every night of the year.' })
    expect(status()).toHaveTextContent('It would activate on “bazaar”.')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(previewLoreActivation).toHaveBeenCalledTimes(2)
    expect(status()).toHaveTextContent('The words match, but its text does not fit in the space for this book in each reply.')

    // A new keyword changes what decides the match: the old answer no longer stands.
    view.rerenderWith({ ...market, keys: ['bazaar'] })
    expect(status()).toHaveTextContent('Checking…')
})

it('says when it could not test, and tries again on request', async () => {
    previewLoreActivation
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(answer({ status: 'activated', matchedKeys: ['bazaar'] }))
    editor()
    type('the bazaar')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(status()).toHaveTextContent('It could not be tested right now.')

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(status()).toHaveTextContent('Checking…')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(previewLoreActivation).toHaveBeenCalledTimes(2)
    expect(status()).toHaveTextContent('It would activate on “bazaar”.')
})

it('keeps the test usable when the workspace is read-only', async () => {
    previewLoreActivation.mockResolvedValue(answer({ status: 'activated', matchedKeys: ['bazaar'] }))
    editor(market, { readOnly: true })
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Text the AI receives' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Activation options' })).toBeDisabled()

    expect(line()).toBeEnabled()
    type('the bazaar')
    await wait(ENTRY_TEST_WAIT_MS)
    expect(status()).toHaveTextContent('It would activate on “bazaar”.')
})
