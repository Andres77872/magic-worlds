/**
 * The copilot's column of an editor. On a wide screen the copilot sits beside the
 * form, in the place of the live preview, which stays one tab away: it is there from
 * the start on something new, and after that as the author last left it. On a narrower
 * screen it opens at the side of the page when it is asked for.
 */
import { useCallback, useState } from 'react'
import { useAuth } from '@/app/hooks'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { accountStorageKey, apiStorageOrigin } from '@/shared/workspaceStorage'
import { useMediaQuery } from '@/ui/primitives'

/**
 * Viewport width from which an editor has room for the copilot beside the
 * form: the form keeps a readable width next to a 400px column.
 */
const ASSISTANT_COLUMN_QUERY = '(min-width: 1280px)'

const COLUMN_STORAGE_BASE = 'magic-worlds:copilot-column:v1'

const columnKey = (userHash: string) =>
    accountStorageKey(COLUMN_STORAGE_BASE, { apiOrigin: apiStorageOrigin(API_BASE_URL), userHash })

/** How the author last left the column in this browser; null while they never touched it. */
function readChoice(userHash: string | null): 'open' | 'closed' | null {
    if (!userHash) return null
    try {
        const stored = globalThis.localStorage?.getItem(columnKey(userHash))
        return stored === 'open' || stored === 'closed' ? stored : null
    } catch {
        return null
    }
}

function saveChoice(userHash: string | null, open: boolean): void {
    if (!userHash) return
    try {
        globalThis.localStorage?.setItem(columnKey(userHash), open ? 'open' : 'closed')
    } catch {
        // Storage blocked: the column starts as it would for a new author.
    }
}

export interface CreatorSideColumn {
    /** Whether the assistant is open, so the column takes the preview's place. */
    open: boolean
    /** Told the element the assistant panel is drawn into, and null when it leaves the page. */
    onHost: (element: HTMLDivElement | null) => void
    /** Told the end of the column's top row, where the assistant puts its new chat, conversations and close. */
    onActionsHost: (element: HTMLDivElement | null) => void
}

/** What `AssistantChatbot` needs to know about the column. */
export interface AssistantColumnPanel {
    /** The column's element, null until it is on the page, undefined without a column. */
    sideHost: HTMLDivElement | null | undefined
    /** The end of the column's top row, like `sideHost`. */
    sideActionsHost: HTMLDivElement | null | undefined
    /** Whether the panel is there without being asked for. */
    startOpen: boolean
    /** Told on every change, so the page makes room for the panel. */
    onOpenChange: (open: boolean) => void
    /** Told when the author opens or closes the panel, which is how it starts the next time. */
    onOpenChoice: (open: boolean) => void
}

export interface AssistantColumnApi {
    /** For `CreatorStudio`. Undefined where the screen has no room for the column. */
    side: CreatorSideColumn | undefined
    /**
     * For `AssistantChatbot`. `away`: this view of the editor has no column (a creator's entry).
     * `fresh`: nothing is saved yet, where the copilot starts open until the author closes it.
     */
    panel: (view: { away?: boolean; fresh: boolean }) => AssistantColumnPanel
}

export function useAssistantColumn(): AssistantColumnApi {
    const wide = useMediaQuery(ASSISTANT_COLUMN_QUERY)
    const userHash = useAuth().userHash ?? null
    const [open, setOpen] = useState(false)
    const [host, setHost] = useState<HTMLDivElement | null>(null)
    const [actionsHost, setActionsHost] = useState<HTMLDivElement | null>(null)
    const onOpenChoice = useCallback((next: boolean) => {
        if (wide) saveChoice(userHash, next)
    }, [wide, userHash])
    return {
        side: wide ? { open, onHost: setHost, onActionsHost: setActionsHost } : undefined,
        panel: ({ away = false, fresh }) => {
            const column = wide && !away
            const choice = column ? readChoice(userHash) : null
            return {
                sideHost: column ? host : undefined,
                sideActionsHost: column ? actionsHost : undefined,
                startOpen: column && (choice ? choice === 'open' : fresh),
                onOpenChange: setOpen,
                onOpenChoice,
            }
        },
    }
}
