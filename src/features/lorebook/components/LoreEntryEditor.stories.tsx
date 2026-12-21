import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { LoreActivationPreviewRequest, LoreActivationPreviewResponse, Lorebook, LorebookEntry } from '@/shared'
import { WorkspaceTestProvider, createWorkspaceTestState } from '@/shared/hooks/testing/workspaceTestUtils'
import { DEFAULT_LOREBOOK_SETTINGS, blankEntryDraft, validateLorebookLocally } from '../lorebookTransforms'
import { LoreEntryEditor } from './LoreEntryEditor'

const entry: LorebookEntry = {
    ...blankEntryDraft(0),
    id: 'moonwell',
    lorebookId: 'silverwood',
    title: 'The moonwell',
    entryType: 'place',
    content: 'At the heart of Silverwood, a still pool reflects constellations that have vanished from the sky. The keeper welcomes anyone who brings a memory to trade.',
    keys: ['moonwell', 'Silverwood'],
    secondaryKeys: ['keeper'],
}

/** The notices the studio would show for this entry, from the same local check. */
function noticesFor(draft: LorebookEntry) {
    const other = { ...entry, id: 'keeper', title: 'The keeper', keys: ['keeper', 'Silverwood'] }
    return validateLorebookLocally({ name: 'Silverwood', description: '', tags: [], enabled: true, metadata: {},
        settings: { scanDepth: 2, tokenBudget: 1200, recursiveScanning: false, matchWholeWords: true, caseSensitive: false },
        entries: [other, draft] }).filter((issue) => issue.entryId === draft.id)
}

function EditorDemo({ initialEntry, withNotices = false }: { initialEntry?: LorebookEntry; withNotices?: boolean }) {
    const [draft, setDraft] = useState(initialEntry)
    return (
        <LoreEntryEditor
            entry={draft}
            issues={withNotices && draft ? noticesFor(draft) : undefined}
            onChange={setDraft}
            onDelete={() => setDraft(undefined)}
        />
    )
}

/** A stand-in for the server in this story only: an entry activates when the line contains one of its keywords. */
async function previewLoreActivation(request: LoreActivationPreviewRequest): Promise<LoreActivationPreviewResponse> {
    const line = request.messages.map((message) => message.content.toLowerCase()).join('\n')
    const results = (request.overrides?.lorebooks ?? []).flatMap((book) => book.entries.map((row) => {
        const matchedKeys = row.keys.filter((key) => line.includes(key.toLowerCase()))
        return {
            entryId: row.id, lorebookId: book.id, title: row.title, matchedKeys, estimatedTokens: 30,
            insertionOrder: row.insertionOrder, priority: row.priority,
            ...(matchedKeys.length ? { status: 'activated' as const } : { status: 'skipped' as const, reasonCode: 'no_match' }),
        }
    }))
    return { targetKind: 'global', activeAttachments: [], results, totalEstimatedTokens: 0, tokenBudget: 1200, promptPreview: null, issues: [] }
}

function TestDemo({ initialEntry, readOnly = false }: { initialEntry: LorebookEntry; readOnly?: boolean }) {
    const [workspace] = useState(() => createWorkspaceTestState({ api: { previewLoreActivation } }))
    const [draft, setDraft] = useState(initialEntry)
    const book: Lorebook = {
        id: 'silverwood', name: 'Silverwood', description: '', tags: [], enabled: true, settings: DEFAULT_LOREBOOK_SETTINGS,
        entries: [draft], attachments: [], metadata: {},
    }
    return (
        <WorkspaceTestProvider state={workspace}>
            <LoreEntryEditor entry={draft} onChange={setDraft} onDuplicate={() => {}} onDelete={() => {}} readOnly={readOnly} test={{ book }} />
        </WorkspaceTestProvider>
    )
}

const meta = {
    title: 'Lorebook/EntryEditor',
    component: LoreEntryEditor,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: { description: { component: 'The editor of one lorebook entry, in two layers. The title, the text the AI receives and the keywords are always on screen; the conditions, the matching rules and the placement sit in two folded rows that say in one line what they hold. A notice shows beside the field it is about, with its fix when there is one.' } },
    },
    decorators: [(Story) => <div className="max-w-2xl"><Story /></div>],
    args: { entry, onChange: () => {} },
    argTypes: { entry: { control: false }, onChange: { control: false }, onDelete: { control: false } },
    render: (args) => <EditorDemo initialEntry={args.entry} />,
} satisfies Meta<typeof LoreEntryEditor>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** A short keyword, a keyword shared with another entry and a condition that lacks its extra word. */
export const WithNotices: Story = {
    args: { entry: { ...entry, keys: ['mw', 'Silverwood'], secondaryKeys: [], selectiveLogic: 'and_any' } },
    render: (args) => <EditorDemo initialEntry={args.entry} withNotices />,
}

/** A new entry states what it still needs as plain hints, and its title suggests keywords once written. */
export const NewEntry: Story = {
    args: { entry: { ...blankEntryDraft(0), id: 'new', lorebookId: 'silverwood' } },
    render: (args) => <EditorDemo initialEntry={args.entry} withNotices />,
}

export const Empty: Story = { args: { entry: undefined } }

/**
 * The studio's editor: a line from the chat tells whether this entry would activate on it, once the typing pauses.
 * Here a stand-in answers for the server; Duplicate sits beside Delete.
 */
export const WithTest: Story = {
    render: (args) => <TestDemo initialEntry={args.entry ?? entry} />,
}

/** An archived workspace: the fields are disabled, the test still runs. */
export const ReadOnlyWithTest: Story = {
    render: (args) => <TestDemo initialEntry={args.entry ?? entry} readOnly />,
}
