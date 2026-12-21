/**
 * The assistant's column of a creator. On a wide screen the assistant opens
 * beside the form, in the place of the live preview, which stays one tab away.
 * On a narrower one it opens over the page, as before.
 */
import { useState } from 'react'
import { useMediaQuery } from '@/ui/primitives'

/**
 * Viewport width from which a creator has room for the assistant beside the
 * form: the form keeps a readable width next to a 400px column.
 */
const ASSISTANT_COLUMN_QUERY = '(min-width: 1280px)'

export interface CreatorSideColumn {
    /** Whether the assistant is open, so the column takes the preview's place. */
    open: boolean
    /** Told the element the assistant panel is drawn into, and null when it leaves the page. */
    onHost: (element: HTMLDivElement | null) => void
    /** Told the end of the column's top row, where the assistant puts its new chat, conversations and close. */
    onActionsHost: (element: HTMLDivElement | null) => void
}

export interface AssistantColumnApi {
    /** For `CreatorStudio`. Undefined where the screen has no room for the column. */
    side: CreatorSideColumn | undefined
    /** For `AssistantChatbot`: the column's element, null until it is on the page, undefined without a column. */
    sideHost: HTMLDivElement | null | undefined
    /** For `AssistantChatbot`: the end of the column's top row, like `sideHost`. */
    sideActionsHost: HTMLDivElement | null | undefined
    /** For `AssistantChatbot`. */
    onOpenChange: (open: boolean) => void
}

export function useAssistantColumn(): AssistantColumnApi {
    const wide = useMediaQuery(ASSISTANT_COLUMN_QUERY)
    const [open, setOpen] = useState(false)
    const [host, setHost] = useState<HTMLDivElement | null>(null)
    const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null)
    return {
        side: wide ? { open, onHost: setHost, onActionsHost: setActionsHost } : undefined,
        sideHost: wide ? host : undefined,
        sideActionsHost: wide ? actionsHost : undefined,
        onOpenChange: setOpen,
    }
}
