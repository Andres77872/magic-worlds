import { setTestFeatureFlags } from '@/shared/hooks/testing/featureFlagTestUtils'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LoreActivationPreviewResponse, Lorebook } from '@/shared'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { ActivationPreviewPanel } from './ActivationPreviewPanel'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const previewLoreActivation = vi.fn()

const book: Lorebook = {
    id: '',
    name: 'Glass court',
    description: null,
    tags: [],
    enabled: true,
    settings: { scanDepth: 4, tokenBudget: 200, recursiveScanning: false, matchWholeWords: true, caseSensitive: false },
    attachments: [],
    metadata: {},
    entries: [{
        id: 'entry-1', lorebookId: '', title: 'Glass pact', entryType: 'rule', content: 'The pact binds the mirror court.',
        keys: ['pact'], secondaryKeys: ['oath'], selectiveLogic: 'and_any', enabled: true, caseSensitive: false,
        matchWholeWords: true, regex: false, insertionOrder: 0, priority: 0, insertionPosition: 'before_context', tokenBudget: null,
    }],
}

function response(overrides: Partial<LoreActivationPreviewResponse> = {}): LoreActivationPreviewResponse {
    return {
        targetKind: 'global',
        activeAttachments: [],
        results: [{
            entryId: 'entry-1', lorebookId: 'draft', title: 'Glass pact', matchedKeys: [], status: 'skipped',
            reason: 'Secondary keys did not match.', estimatedTokens: 8, insertionOrder: 0, priority: 0,
        }],
        totalEstimatedTokens: 0,
        tokenBudget: 200,
        promptPreview: null,
        issues: [],
        ...overrides,
    }
}

function renderPanel(lorebook: Lorebook, unchanged: boolean) {
    const workspace = createWorkspaceTestState({ api: { previewLoreActivation } })
    const view = (next: Lorebook) => <WorkspaceTestProvider state={workspace}><ActivationPreviewPanel lorebook={next} unchanged={unchanged} /></WorkspaceTestProvider>
    const result = render(view(lorebook))
    return { ...result, rerenderWith: (next: Lorebook) => result.rerender(view(next)) }
}

function runWith(sample: string) {
    fireEvent.change(screen.getByPlaceholderText('lorebookStudio.activationPreview.samplePlaceholder'), { target: { value: sample } })
    fireEvent.click(screen.getByRole('button', { name: 'lorebookStudio.activationPreview.run' }))
}

describe('ActivationPreviewPanel', () => {
    beforeEach(() => {
        previewLoreActivation.mockReset()
        setTestFeatureFlags({ lorebooks: true, lorebookResources: true })
    })

    it('shows only the server trace for the draft being edited', async () => {
        previewLoreActivation.mockResolvedValueOnce(response())
        renderPanel(book, false)
        expect(screen.queryByText('lorebookStudio.activationPreview.traceTitle')).toBeNull()

        runWith('They speak of the pact.')

        // The server's verdict stands, even where a key of the entry appears in the sample.
        expect(await screen.findByText('Secondary keys did not match.')).toBeInTheDocument()
        expect(screen.getByText('lorebookStudio.activationPreview.statusSkipped')).toBeInTheDocument()
        expect(previewLoreActivation).toHaveBeenCalledWith({
            targetKind: 'global',
            messages: [{ role: 'user', content: 'They speak of the pact.' }],
            includePromptPreview: true,
            // A book never saved is previewed as a draft under a stand-in id.
            overrides: { lorebooks: [{ ...book, id: 'draft' }] },
        })
    })

    it('previews a saved book with no edits from its stored copy, and drops the trace after an edit', async () => {
        const saved = { ...book, id: 'book-1' }
        previewLoreActivation.mockResolvedValueOnce(response({
            results: [{ ...response().results[0], lorebookId: 'book-1', status: 'activated', matchedKeys: ['pact', 'oath'], reason: undefined }],
            totalEstimatedTokens: 8,
            promptPreview: 'The pact binds the mirror court.',
        }))
        const { rerenderWith } = renderPanel(saved, true)

        runWith('The pact and the oath.')

        expect(await screen.findByText('lorebookStudio.activationPreview.statusActivated')).toBeInTheDocument()
        expect(screen.getByText('oath')).toBeInTheDocument()
        expect(screen.getByText('The pact binds the mirror court.')).toBeInTheDocument()
        expect(previewLoreActivation.mock.calls[0][0].overrides).toEqual({ lorebookIds: ['book-1'] })

        rerenderWith({ ...saved, name: 'Glass court, revised' })
        expect(screen.queryByText('lorebookStudio.activationPreview.statusActivated')).toBeNull()
    })

    it('sends an edited saved book without the shared resources the server linked to it', async () => {
        previewLoreActivation.mockResolvedValueOnce(response())
        const shared = { id: 'res-1', title: 'Archive' }
        const edited = { ...book, id: 'book-1', metadata: { resources: [], sharedResources: [shared], resourceIds: ['res-1'] } }
        renderPanel(edited, false)

        runWith('They speak of the pact.')

        await screen.findByText('Secondary keys did not match.')
        // The server adds the book's linked resources itself.
        expect(previewLoreActivation.mock.calls[0][0].overrides).toEqual({ lorebooks: [{ ...edited, metadata: { resources: [] } }] })
    })

    it('reports a failed preview without computing one itself', async () => {
        previewLoreActivation.mockRejectedValueOnce(new Error('Lorebook activation is unavailable.'))
        renderPanel(book, false)

        runWith('They speak of the pact.')

        expect(await screen.findByRole('alert')).toHaveTextContent('Lorebook activation is unavailable.')
        expect(screen.queryByText('lorebookStudio.activationPreview.traceTitle')).toBeNull()
        expect(screen.queryByText('Glass pact')).toBeNull()
    })
})

it('compares without writing and prepares a question without the prompt, sample or another book’s entries', async () => {
    const data = { ...response(), promptPreview:'Private context', sources:[],
        results: [{...response().results[0], reasonCode:'missing_secondary'}, {...response().results[0], entryId:'foreign',lorebookId:'other'}] }
    const simulateLore = vi.fn().mockResolvedValue({version:2, before:data, after:data, frozen:false, hypothetical:false})
    const onEvidence = vi.fn()
    const workspace = createWorkspaceTestState({ api:{simulateLore} })
    render(<WorkspaceTestProvider state={workspace}><ActivationPreviewPanel unchanged={false} lorebook={book} onEvidence={onEvidence} /></WorkspaceTestProvider>)
    fireEvent.change(screen.getByPlaceholderText('lorebookStudio.activationPreview.samplePlaceholder'), {target:{value:'Private sample'}})
    fireEvent.click(screen.getByText('lorePlan.compare'))
    fireEvent.click(screen.getByRole('button',{name:'lorePlan.run'}))
    fireEvent.click(await screen.findByRole('button',{name:'lorePlan.ask'}))
    expect(simulateLore).toHaveBeenCalledWith(expect.objectContaining({id:'draft'}), 'Private sample', 'isolated', null)
    const [text] = onEvidence.mock.calls[0]
    expect(text).toContain('missing_secondary')
    expect(text).not.toMatch(/Private|foreign/)
})
