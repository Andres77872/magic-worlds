import { act, render, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useAppChromeHidden, useHideAppChrome } from './appChrome'

function Owner({ hidden }: { hidden: boolean }) {
    useHideAppChrome(hidden)
    return null
}

it('hides the app chrome only while a mounted page asks for it', () => {
    const shell = renderHook(() => useAppChromeHidden())
    expect(shell.result.current).toBe(false)

    const page = render(<Owner hidden={false} />)
    expect(shell.result.current).toBe(false)
    act(() => page.rerender(<Owner hidden />))
    expect(shell.result.current).toBe(true)
    act(() => page.rerender(<Owner hidden={false} />))
    expect(shell.result.current).toBe(false)

    // Leaving the page gives the chrome back even if the page never said so.
    act(() => page.rerender(<Owner hidden />))
    expect(shell.result.current).toBe(true)
    act(() => page.unmount())
    expect(shell.result.current).toBe(false)
})

it('keeps the chrome hidden while a second owner still wants it hidden', () => {
    const shell = renderHook(() => useAppChromeHidden())
    const first = render(<Owner hidden />)
    const second = render(<Owner hidden />)
    expect(shell.result.current).toBe(true)
    act(() => first.unmount())
    expect(shell.result.current).toBe(true)
    act(() => second.unmount())
    expect(shell.result.current).toBe(false)
})
