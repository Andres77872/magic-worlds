import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataContext } from '@/app/providers/DataProvider'
import { NavigationContext } from '@/app/providers/NavigationProvider'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { createWorkspaceTestState, TEST_WORKSPACE_ID, WorkspaceTestProvider } from '@/shared/hooks/testing/workspaceTestUtils'
import { testUser } from '@/test-utils/authSession'
import type { Character } from '@/shared'
import CharaStudioHome from './CharaStudioHome'

type DataValue = NonNullable<ComponentProps<typeof DataContext.Provider>['value']>
type NavigationValue = NonNullable<ComponentProps<typeof NavigationContext.Provider>['value']>

const MARA = { id: 'mara', name: 'M39 · Mara del Faro', race: 'Human' } as Character
const TEO = { id: 'teo', name: 'Teo', race: 'Elf' } as Character
const DRAFT_NAME = 'M39 · Mara de las mareas'

const fetchMock = vi.fn()
const setEditingCharacter = vi.fn()
const setPage = vi.fn()

function mount() {
    const workspace = createWorkspaceTestState({ api: apiService })
    return render(<WorkspaceTestProvider state={workspace}>
        <NavigationContext.Provider value={{ setPage } as unknown as NavigationValue}>
            <DataContext.Provider value={{ characters: [MARA, TEO], setEditingCharacter } as unknown as DataValue}>
                <CharaStudioHome />
            </DataContext.Provider>
        </NavigationContext.Provider>
    </WorkspaceTestProvider>)
}

const search = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search characters' }), { target: { value } })
const tiles = () => screen.getAllByRole('button', { name: /in Chara Studio/ })

describe('Chara Studio index', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        localStorage.clear()
        authSession.authenticate('u1', 'token', testUser('u1', 'user'))
        vi.stubGlobal('fetch', fetchMock)
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it('finds a character by the name its draft gives it and by its saved name', async () => {
        fetchMock.mockImplementation(async () => Response.json({
            items: [{ card_type: 'character', card_id: 'mara', name: DRAFT_NAME }], total: 1, limit: 100, offset: 0,
        }))
        mount()

        // One tile for the card: its saved name, with the draft's name told apart.
        expect(await screen.findByText(`Draft: ${DRAFT_NAME}`)).toBeInTheDocument()
        expect(String(fetchMock.mock.calls[0][0])).toContain(
            `/workspaces/${TEST_WORKSPACE_ID}/cards/draft-names?card_type=character&limit=100&offset=0`)
        expect(tiles()).toHaveLength(2)

        search('mara de las mareas')
        expect(tiles()).toHaveLength(1)
        const byDraft = screen.getByRole('button', {
            name: `Open ${MARA.name} in Chara Studio. Its draft is named ${DRAFT_NAME}.`,
        })
        search('Mara del Faro')
        expect(tiles()).toEqual([byDraft])

        fireEvent.click(byDraft)
        expect(setEditingCharacter).toHaveBeenCalledWith(MARA)
        expect(setPage).toHaveBeenCalledWith('chara-studio', { hash: expect.stringContaining('mara') })
    })

    it('still finds characters by their saved names when the draft names cannot be read', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        fetchMock.mockImplementation(async () => Response.json({ detail: 'Not Found' }, { status: 404 }))
        mount()

        await waitFor(() => expect(warn).toHaveBeenCalled())
        expect(screen.queryByText(/^Draft:/)).not.toBeInTheDocument()
        search('Mara del Faro')
        expect(tiles()).toEqual([screen.getByRole('button', { name: `Open ${MARA.name} in Chara Studio` })])
        search('mareas')
        expect(screen.getByRole('status')).toHaveTextContent('No characters match your search.')
    })
})
