import { useEffect, useEffectEvent, useState } from 'react'

/**
 * Reads the character list again each time a character or persona picker opens.
 * Another tab or a connected app may have saved a card since this tab read the
 * list, so a picker must not report "none" from the copy it holds.
 *
 * Pass `ensurePlayCatalog` from `useData()`. True from the render that opens the
 * picker until that read settles.
 */
export function useFreshCharacters(
    open: boolean,
    ensurePlayCatalog: (only: 'characters', options: { fresh: true }) => Promise<void>,
): boolean {
    const [settled, setSettled] = useState(false)
    const [wasOpen, setWasOpen] = useState(open)
    if (wasOpen !== open) {
        setWasOpen(open)
        setSettled(false)
    }
    const read = useEffectEvent(() => ensurePlayCatalog('characters', { fresh: true }))
    useEffect(() => {
        if (!open) return
        let current = true
        void read().finally(() => { if (current) setSettled(true) })
        return () => { current = false }
    }, [open])
    return open && !settled
}
