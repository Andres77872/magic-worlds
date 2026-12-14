import { useEffect, useState } from 'react'

type Loader<T> = (signal: AbortSignal, cursor?: string) => Promise<T>

interface State<T> {
    load: Loader<T>
    /** One opaque server cursor per advance. Going back revalidates that page. */
    page?: { value: T; path: string[] }
    pending?: string[]
    failed?: boolean
}

const FIRST: string[] = []

/** A loader captures its workspace, policy and filters. Never show a page from a previous loader. */
export function useAssistantPages<T extends { next_cursor: string | null }>(
    load: Loader<T>,
    { immediate = false } = {},
) {
    const [state, setState] = useState<State<T>>()
    const current = state?.load === load ? state : undefined
    const page = current?.page
    const pending = current ? current.pending : immediate ? FIRST : undefined

    useEffect(() => {
        if (!pending) return
        const controller = new AbortController()
        void load(controller.signal, pending[pending.length - 1]).then(value => {
            if (controller.signal.aborted) return
            if (value.next_cursor && pending.includes(value.next_cursor)) throw new Error('Repeated page cursor')
            setState({ load, page: { value, path: pending } })
        }).catch(() => {
            if (!controller.signal.aborted) setState({ load, page, failed: true })
        })
        return () => controller.abort()
    }, [load, pending, page])

    const fetchPage = (path: string[]) => setState({ load, page, pending: path })
    const next = page?.value.next_cursor
    return {
        value: page?.value,
        number: (page?.path.length ?? 0) + 1,
        loading: !!pending,
        failed: current?.failed,
        start: () => fetchPage([]),
        previous: page?.path.length ? () => fetchPage(page.path.slice(0, -1)) : undefined,
        next: page && next ? () => fetchPage([...page.path, next]) : undefined,
        update: (change: (value: T) => T) => setState(previous => previous?.load === load && previous.page
            ? { ...previous, page: { ...previous.page, value: change(previous.page.value) } } : previous),
    }
}
