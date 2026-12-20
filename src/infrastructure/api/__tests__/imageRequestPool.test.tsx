import { StrictMode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiService } from '@/infrastructure/api'
import { useAuthenticatedMediaUrl } from '../useAuthenticatedMediaUrl'
import { createImageRequestPool, ImageRequestContext } from '../imageRequestPool'

function Preview({ name }: { name: string }) {
    const { src, retry, error } = useAuthenticatedMediaUrl('/images/assets/mara', 'image/*')
    if (error) return <button onClick={retry}>Retry</button>
    return src ? <img alt={name} src={src} /> : null
}

const read = () => vi.spyOn(apiService, 'fetchProtectedMediaBlob').mockResolvedValue(new Blob(['data']))
const revoke = vi.fn()
beforeEach(() => {
    let id = 0
    revoke.mockClear()
    vi.stubGlobal('URL', class extends URL {
        static createObjectURL() { return 'blob:' + ++id }
        static revokeObjectURL = revoke
    })
})
afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

it('shares active reads, releases each URL and drops the blob after the last preview leaves', async () => {
    const load = read()
    const pool = createImageRequestPool()
    const view = (content: boolean) => <StrictMode><ImageRequestContext.Provider value={pool}>
        {content && <><Preview name="thumbnail" /><Preview name="canvas" /></>}
    </ImageRequestContext.Provider></StrictMode>
    const ui = render(view(true))
    const first = await screen.findByRole('img', { name: 'thumbnail' })
    const second = await screen.findByRole('img', { name: 'canvas' })
    expect(load).toHaveBeenCalledOnce()
    expect(first.getAttribute('src')).not.toBe(second.getAttribute('src'))
    ui.rerender(view(false))
    expect(revoke).toHaveBeenCalledTimes(2)
    await Promise.resolve()
    ui.rerender(view(true))
    await screen.findByRole('img', { name: 'canvas' })
    expect(load).toHaveBeenCalledTimes(2)
    ui.unmount()
})

it('isolates two owners and lets a failed reader retry instead of caching its error', async () => {
    const load = read().mockRejectedValueOnce(new Error('temporary failure'))
    const ui = render(<>
        <ImageRequestContext.Provider value={createImageRequestPool()}><Preview name="one" /></ImageRequestContext.Provider>
        <ImageRequestContext.Provider value={createImageRequestPool()}><Preview name="two" /></ImageRequestContext.Provider>
    </>)
    await screen.findByRole('img', { name: 'two' })
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    await screen.findByRole('img', { name: 'one' })
    expect(load).toHaveBeenCalledTimes(3)
    ui.unmount()
})
