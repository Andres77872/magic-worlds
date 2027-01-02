import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { apiService } from '@/infrastructure/api'
import { authSession } from '@/infrastructure/api/authSession'
import { MusicModelPicker } from './MusicModelPicker'
import { choirModel, musicModelList, sketchModel, songModel, withMusicChoice } from './musicModelFixtures'

vi.mock('@/infrastructure/api', () => ({
    apiService: { getThemeSongModels: vi.fn(), setThemeSongPreference: vi.fn() },
    ApiError: class ApiError extends Error {},
}))

const readMock = apiService.getThemeSongModels as unknown as Mock
const writeMock = apiService.setThemeSongPreference as unknown as Mock
const token = `header.${btoa(JSON.stringify({ project_hash: 'project-one' }))}.signature`
const trigger = (name: string) => screen.findByRole('button', { name: new RegExp(`^Music model: ${name}`) })

// Signed in for every test; signing out afterwards drops the shared list, so each test reads its own.
beforeEach(() => { authSession.continueSignedOut(); authSession.authenticate('alice', token) })
afterEach(() => {
    authSession.continueSignedOut()
    vi.clearAllMocks()
})

describe('MusicModelPicker', () => {
    it('stands in with a skeleton, then shows the server’s choice and models', async () => {
        readMock.mockResolvedValue(musicModelList)
        render(<MusicModelPicker />)

        expect(screen.getByRole('status', { name: 'Loading music model' })).toBeInTheDocument()
        fireEvent.click(await trigger(songModel.name))
        const panel = screen.getByRole('dialog', { name: 'Music model' })
        // The names and descriptions are the server's; the default is marked.
        for (const model of [sketchModel, songModel, choirModel]) {
            expect(within(panel).getByRole('option', { name: new RegExp(`${model.name}.*${model.description}`) })).toBeInTheDocument()
        }
        expect(within(within(panel).getByRole('option', { name: new RegExp(`^${songModel.name}`) })).getByText('Recommended')).toBeInTheDocument()
        // Nothing is pinned: the row that follows the app is the one in force.
        expect(within(panel).getByRole('option', { name: /^Follow/ })).toHaveAttribute('aria-selected', 'true')
    })

    it('saves a pick at once, with no save step, and says when it is saved', async () => {
        readMock.mockResolvedValue(musicModelList)
        writeMock.mockResolvedValue(withMusicChoice(sketchModel.alias))
        const onSaved = vi.fn()
        render(<MusicModelPicker onSaved={onSaved} />)

        fireEvent.click(await trigger(songModel.name))
        fireEvent.click(screen.getByRole('option', { name: new RegExp(sketchModel.name) }))

        expect(writeMock).toHaveBeenCalledWith(sketchModel.alias, musicModelList.selection.preference_version)
        expect(await trigger(sketchModel.name)).toBeInTheDocument()
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith(sketchModel.alias, null))
        expect(screen.getByText(`Music model changed to ${sketchModel.name}`)).toBeInTheDocument()
    })

    it('announces only the final intent across two independent controls', async () => {
        readMock.mockResolvedValue(musicModelList)
        let done!: (list: typeof musicModelList) => void
        writeMock.mockImplementationOnce(() => new Promise(resolve => { done = resolve }))
            .mockResolvedValueOnce(withMusicChoice(choirModel.alias))
        const first = vi.fn()
        const second = vi.fn()
        render(<><MusicModelPicker onSaved={first} /><MusicModelPicker label="Card song" onSaved={second} /></>)
        fireEvent.click(await trigger(songModel.name))
        fireEvent.click(screen.getByRole('option', { name: /ACE-Step/ }))
        const latest = screen.getByRole('button', { name: /^Card song: ACE-Step/ })
        fireEvent.click(latest)
        fireEvent.click(screen.getByRole('option', { name: /Choir 1/ }))
        expect(writeMock).toHaveBeenCalledOnce()
        expect(screen.queryByText(/Music model changed/)).toBeNull()
        await act(async () => done(withMusicChoice(sketchModel.alias)))
        expect(writeMock.mock.calls.map(([alias]) => alias)).toEqual([sketchModel.alias, choirModel.alias])
        expect(first).not.toHaveBeenCalled()
        expect(second).toHaveBeenCalledOnce()
        expect(screen.getAllByText('Music model changed to Choir 1')).toHaveLength(1)
        expect(screen.queryByText('Your choice could not be saved. Check the current selection.')).toBeNull()
        expect(await trigger(choirModel.name)).toBeInTheDocument()
        expect(latest).toHaveFocus()
    })

    it('says a pick was not saved, and shows the server’s choice again', async () => {
        readMock.mockResolvedValue(musicModelList)
        writeMock.mockRejectedValue(Object.assign(new Error('This music model is not offered.'), { status: 422 }))
        const onNotSaved = vi.fn()
        render(<MusicModelPicker onNotSaved={onNotSaved} />)

        fireEvent.click(await trigger(songModel.name))
        fireEvent.click(screen.getByRole('option', { name: new RegExp(sketchModel.name) }))

        expect(await trigger(`${songModel.name}.*not saved`)).toBeInTheDocument()
        expect(onNotSaved).toHaveBeenCalledTimes(1)
        // The list is read again after the refusal.
        await waitFor(() => expect(readMock).toHaveBeenCalledTimes(2))
    })

    it('offers a retry when the list could not be loaded', async () => {
        readMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(musicModelList)
        render(<MusicModelPicker />)

        fireEvent.click(await trigger('Model, could not be loaded'))
        expect(screen.getByRole('alert')).toHaveTextContent('Music models couldn\'t be loaded.')
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
        expect(await trigger(songModel.name)).toBeInTheDocument()
    })

    it('says when theme songs are off on this server', async () => {
        readMock.mockRejectedValue(Object.assign(new Error('Theme song generation is unavailable.'), { status: 503 }))
        render(<MusicModelPicker />)

        fireEvent.click(await trigger('Model, off on this server'))
        expect(screen.getByRole('alert')).toHaveTextContent('Theme songs are switched off on this server.')
    })

    it('shares one read between every picker on the page', async () => {
        readMock.mockResolvedValue(musicModelList)
        render(<><MusicModelPicker /><MusicModelPicker variant="chip" label="Song model" /></>)

        expect(await trigger(songModel.name)).toBeInTheDocument()
        expect(await screen.findByRole('button', { name: new RegExp(`^Song model: ${songModel.name}`) })).toBeInTheDocument()
        expect(readMock).toHaveBeenCalledTimes(1)
    })

    it('opens read-only while disabled', async () => {
        readMock.mockResolvedValue(musicModelList)
        render(<MusicModelPicker disabled />)

        fireEvent.click(await trigger(songModel.name))
        fireEvent.click(screen.getByRole('option', { name: new RegExp(sketchModel.name) }))
        expect(writeMock).not.toHaveBeenCalled()
    })
})
