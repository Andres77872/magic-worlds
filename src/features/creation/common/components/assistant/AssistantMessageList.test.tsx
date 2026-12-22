import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantMessageList } from './AssistantMessageList'
import type { AssistantTurn } from './assistantModel'

const turn = (id: number, content: string): AssistantTurn => ({
    message: { message_id: id, conversation_id: 1, sequence_no: id, role: id % 2 ? 'user' : 'assistant', status: 'completed', content },
    appliedChanges: [], isStreaming: false, isInterrupted: false,
})

/** jsdom lays nothing out: the thread's height is what the test says, and `grow` is a reply that takes more of it. */
let resized: () => void
beforeEach(() => vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback }
    observe() {}
    disconnect() {}
}))
afterEach(() => vi.unstubAllGlobals())

function thread() {
    render(<AssistantMessageList turns={[turn(1, 'Colder'), turn(2, 'Done.')]} status="idle" suggestions={[]} onSuggestion={vi.fn()} conversationKey={1} />)
    const node = screen.getByText('Done.').closest<HTMLElement>('.overflow-y-auto')!
    let height = 500
    Object.defineProperties(node, { scrollHeight: { get: () => height }, clientHeight: { get: () => 200 } })
    node.scrollTo = ((options: ScrollToOptions) => { node.scrollTop = options.top! - 200 }) as typeof node.scrollTo
    const grow = (by: number) => act(() => {
        height += by
        resized()
    })
    grow(0)
    return { node, grow, scrollTo: (top: number) => { node.scrollTop = top; fireEvent.scroll(node) } }
}

describe('following the conversation', () => {
    it('stays at the end while a reply grows, also when it grows between a scroll and its event', () => {
        const { node, grow, scrollTo } = thread()
        grow(300)
        expect(node.scrollTop).toBe(600)
        // The scroll that following itself causes arrives once the thread is longer still.
        scrollTo(650)
        grow(300)
        expect(node.scrollTop).toBe(900)
        expect(screen.queryByRole('button', { name: /latest/i })).toBeNull()
    })

    it('leaves a reader who went up where they are, until they come back', () => {
        const { node, grow, scrollTo } = thread()
        scrollTo(100)
        grow(300)
        expect(node.scrollTop).toBe(100)
        fireEvent.click(screen.getByRole('button', { name: /latest/i }))
        grow(300)
        expect(node.scrollTop).toBe(900)
    })
})
