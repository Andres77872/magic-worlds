import { act, fireEvent, render, screen } from '@testing-library/react'
import { createContext, useContext, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Adventure, Lorebook, Story } from '@/shared'
import { TEST_WORKSPACE_ID } from '@/shared/hooks/testing/workspaceTestUtils'

const setPage = vi.fn()
const openLoginModal = vi.fn()
let authed = true
let hash = ''
let workspaceStatus = 'ready'
const api = { getAdventureTemplate: vi.fn(), getLorebookDraft: vi.fn() }

interface FakeData {
    templateAdventures: Adventure[]
    lorebooks: Lorebook[]
    editingTemplate: Adventure | null
    editTemplate: (adventure: Adventure | null) => void
    editingLorebook: Lorebook | null
    editLorebook: (lorebook: Lorebook | null) => void
    stories: Story[]
    activeStory: Story | null
    openStory: (story: Pick<Story, 'id'>, sceneId?: string) => Promise<void>
}

const DataContext = createContext<FakeData | null>(null)

vi.mock('../hooks', () => ({
    useAuth: () => ({ isAuthenticated: authed, openLoginModal }),
    useNavigation: () => ({ currentHash: hash, setPage }),
    useData: () => useContext(DataContext),
    useWorkspace: () => ({
        status: workspaceStatus,
        api: workspaceStatus === 'ready' ? api : null,
        capture: () => ({ workspaceId: TEST_WORKSPACE_ID }),
        isCurrent: () => true,
    }),
}))

import { LinkedEditorGate } from './LinkedEditorGate'

const ADVENTURE = { id: 'a-conclave', scenario: 'A grand gathering of wizards.' } as Adventure
const LOREBOOK = { id: 'l-resonance', name: 'Aetheric Resonance' } as Lorebook
const STORY = { id: 's-tides', title: 'The tide archive' } as Story
/** Records beyond the first loaded page, as the API returns them by id. */
const SAVED_ADVENTURE = { id: 'a-archive', name: 'Archive heist', description: 'Steal the ledger.' }
const SAVED_LOREBOOK = {
    id: 'l-archive', writeStamp: 'a'.repeat(64), name: 'Archive lore', description: null, tags: [], enabled: true,
    settings: {}, entries: [], attachments: [], metadata: {},
}
const notFound = () => Promise.reject(Object.assign(new Error('Not found'), { status: 404 }))

type Page = 'adventure' | 'lorebook' | 'story'
let loadStory: (story: Pick<Story, 'id'>, sceneId?: string) => Promise<Story> = async (story) => story as Story

/** Reads its record once, at mount, the way the real editors seed their form state. */
function Editor({ page }: { page: Page }) {
    const data = useContext(DataContext)!
    const editing = page === 'adventure' ? data.editingTemplate : page === 'lorebook' ? data.editingLorebook : data.activeStory
    const [mountedWith] = useState(() => editing?.id ?? 'new')
    const startNew = () => (page === 'adventure' ? data.editTemplate(null) : data.editLorebook(null))
    return (
        <div>
            <p>mounted with {mountedWith}</p>
            <p>editing {editing?.id ?? 'nothing'}</p>
            <button type="button" onClick={startNew}>New</button>
        </div>
    )
}

function Harness({ page, initialStory = null }: { page: Page; initialStory?: Story | null }) {
    const [editingTemplate, editTemplate] = useState<Adventure | null>(null)
    const [editingLorebook, editLorebook] = useState<Lorebook | null>(null)
    const [activeStory, setActiveStory] = useState<Story | null>(initialStory)
    const openStory = async (story: Pick<Story, 'id'>, sceneId?: string) => setActiveStory(await loadStory(story, sceneId))
    const data: FakeData = {
        templateAdventures: [ADVENTURE], lorebooks: [LOREBOOK], stories: [STORY],
        editingTemplate, editTemplate, editingLorebook, editLorebook, activeStory, openStory,
    }
    return (
        <DataContext.Provider value={data}>
            <LinkedEditorGate page={page}>
                <Editor page={page} />
            </LinkedEditorGate>
        </DataContext.Provider>
    )
}

describe('LinkedEditorGate', () => {
    beforeEach(() => {
        setPage.mockReset()
        openLoginModal.mockReset()
        authed = true
        hash = ''
        workspaceStatus = 'ready'
        loadStory = async (story) => story as Story
        api.getAdventureTemplate.mockReset().mockImplementation(notFound)
        api.getLorebookDraft.mockReset().mockImplementation(notFound)
    })

    it('hands the linked adventure to the editor before it mounts', () => {
        hash = '#/adventure?card=a-conclave'
        render(<Harness page="adventure" />)
        expect(screen.getByText('mounted with a-conclave')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('opens a link to a past adventure version on its template (the editor picks the version)', async () => {
        hash = '#/adventure?card=a-archive&version=2'
        api.getAdventureTemplate.mockResolvedValue({ ...SAVED_ADVENTURE, latest_version_id: 'v-3', latest_version_number: 3, has_draft: true })
        render(<Harness page="adventure" />)
        await act(async () => {})
        expect(api.getAdventureTemplate).toHaveBeenCalledExactlyOnceWith('a-archive')
        expect(screen.getByText('mounted with a-archive')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('hands the linked lorebook to the studio before it mounts', () => {
        hash = '#/lorebook?lorebook=l-resonance'
        render(<Harness page="lorebook" />)
        expect(screen.getByText('mounted with l-resonance')).toBeInTheDocument()
    })

    it('reads the link only once, so a new record inside the editor does not snap back', () => {
        hash = '#/adventure?card=a-conclave'
        render(<Harness page="adventure" />)
        fireEvent.click(screen.getByRole('button', { name: 'New' }))
        expect(screen.getByText('editing nothing')).toBeInTheDocument()
        expect(screen.getByText('mounted with a-conclave')).toBeInTheDocument()
    })

    it('opens the editor untouched without a link', () => {
        hash = '#/adventure'
        render(<Harness page="adventure" />)
        expect(screen.getByText('mounted with new')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('reads a linked adventure beyond the loaded page by its id', async () => {
        hash = '#/adventure?card=a-archive'
        api.getAdventureTemplate.mockResolvedValue(SAVED_ADVENTURE)
        render(<Harness page="adventure" />)
        expect(screen.queryByText(/mounted with/)).not.toBeInTheDocument()
        await act(async () => {})
        expect(api.getAdventureTemplate).toHaveBeenCalledExactlyOnceWith('a-archive')
        expect(screen.getByText('mounted with a-archive')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('reads a linked lorebook beyond the loaded page by its id', async () => {
        hash = '#/lorebook?lorebook=l-archive'
        api.getLorebookDraft.mockResolvedValue(SAVED_LOREBOOK)
        render(<Harness page="lorebook" />)
        await act(async () => {})
        expect(api.getLorebookDraft).toHaveBeenCalledExactlyOnceWith('l-archive')
        expect(screen.getByText('mounted with l-archive')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })

    it('waits for the workspace before reading a linked record', async () => {
        hash = '#/lorebook?lorebook=l-archive'
        workspaceStatus = 'loading'
        api.getLorebookDraft.mockResolvedValue(SAVED_LOREBOOK)
        const { rerender } = render(<Harness page="lorebook" />)
        await act(async () => {})
        expect(api.getLorebookDraft).not.toHaveBeenCalled()
        expect(setPage).not.toHaveBeenCalled()
        workspaceStatus = 'ready'
        rerender(<Harness page="lorebook" />)
        await act(async () => {})
        expect(screen.getByText('mounted with l-archive')).toBeInTheDocument()
    })

    it('falls back to the lorebook list when the linked lorebook cannot be read', async () => {
        hash = '#/lorebook?lorebook=l-gone'
        render(<Harness page="lorebook" />)
        await act(async () => {})
        expect(api.getLorebookDraft).toHaveBeenCalledExactlyOnceWith('l-gone')
        expect(setPage).toHaveBeenCalledWith('gallery-lorebooks')
    })

    it('falls back to the Library filtered to adventures when the linked adventure is gone', async () => {
        hash = '#/adventure?card=t-gone'
        render(<Harness page="adventure" />)
        await act(async () => {})
        expect(setPage).toHaveBeenCalledWith('library', { hash: '#/library?card_type=adventure_template' })
    })

    it('loads the linked story before the studio mounts', async () => {
        hash = '#/story?story=s-tides'
        let finish: () => void = () => {}
        loadStory = (story) => new Promise((resolve) => {
            finish = () => resolve(story as Story)
        })
        render(<Harness page="story" />)
        expect(screen.queryByText(/mounted with/)).not.toBeInTheDocument()
        await act(async () => finish())
        expect(screen.getByText('mounted with s-tides')).toBeInTheDocument()
    })

    it('waits for a cited scene even when the same novel is already active', async () => {
        hash = `#/story?workspace=${TEST_WORKSPACE_ID}&story=s-tides&scene=second-scene`
        let finish: () => void = () => {}
        const loadScene = vi.fn((story: Pick<Story, 'id'>) => new Promise<Story>((resolve) => {
            finish = () => resolve(story as Story)
        }))
        loadStory = loadScene
        render(<Harness page="story" initialStory={STORY} />)
        expect(loadScene).toHaveBeenCalledExactlyOnceWith({ id: 's-tides' }, 'second-scene')
        expect(screen.queryByText(/mounted with/)).not.toBeInTheDocument()
        await act(async () => finish())
        expect(screen.getByText('mounted with s-tides')).toBeInTheDocument()
    })

    it('falls back to the stories gallery when the story cannot load', async () => {
        hash = '#/story?story=s-tides'
        loadStory = async () => {
            throw new Error('gone')
        }
        render(<Harness page="story" />)
        await act(async () => {})
        expect(setPage).toHaveBeenCalledWith('gallery-stories')
    })

    it('asks a signed-out reader to sign in', () => {
        authed = false
        hash = '#/adventure?card=a-conclave'
        render(<Harness page="adventure" />)
        expect(openLoginModal).toHaveBeenCalledTimes(1)
        expect(screen.getByText('mounted with new')).toBeInTheDocument()
        expect(setPage).not.toHaveBeenCalled()
    })
})
