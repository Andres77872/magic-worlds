/**
 * LinkedEditorGate — opens the adventure, lorebook or story editor on the
 * record its link names (`#/adventure?card=<id>`, `#/lorebook?lorebook=<id>`,
 * `#/story?story=<id>&scene=<optional-scene-id>`), as when the assistant opens
 * one in a new browser tab.
 *
 * Those editors read their record from DataProvider once, when they mount, so
 * the gate hands the record over first. One already in the loaded lists goes
 * over before paint. The lists may hold only a first page (or nothing, when
 * the tab opened on a play page), so any other record is read by its id in
 * the current workspace; a story always is, by `openStory`. Only a record that
 * cannot be read sends the reader to its list. Only the link the page opened
 * with counts: in-app navigation sets the record itself, and starting a new
 * one inside the editor must not snap back.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { PageType } from '../../shared'
import { buildOwnedCardsHash, parseLinkedEditorId, splitAppHash, type LinkedEditorPage } from '../../features/gallery/galleryLinks'
import { readSavedLorebook } from '../../features/lorebook/lorebookTransforms'
import { LoadingSpinner } from '../../ui/components/LoadingSpinner'
import { transformTemplates } from '../../utils/cardTransforms'
import { useAuth, useData, useNavigation, useWorkspace } from '../hooks'

/** Where a link to a missing record lands: the list that would have held it. */
const LIST_ROUTE: Record<LinkedEditorPage, { page: PageType; hash?: string }> = {
    adventure: { page: 'library', hash: buildOwnedCardsHash('adventure') },
    lorebook: { page: 'gallery-lorebooks' },
    story: { page: 'gallery-stories' },
}

interface LinkedEditorGateProps {
    page: LinkedEditorPage
    children: ReactNode
}

export function LinkedEditorGate({ page, children }: LinkedEditorGateProps) {
    const { currentHash, setPage } = useNavigation()
    const { isAuthenticated, openLoginModal } = useAuth()
    const {
        templateAdventures, editingTemplate, editTemplate,
        lorebooks, editingLorebook, editLorebook,
        activeStory, openStory,
    } = useData()
    const { status: workspaceStatus, api, capture, isCurrent } = useWorkspace()
    const [linkedId, setLinkedId] = useState(() => parseLinkedEditorId(page, currentHash))
    const [linkedSceneId, setLinkedSceneId] = useState(() =>
        page === 'story' && linkedId !== null ? splitAppHash(currentHash).params.get('scene') || undefined : undefined)
    // A record is read once even if the provider re-renders while it is on its
    // way; a record handed over from the lists meanwhile cancels the read.
    const reading = useRef<string | null>(null)
    const editing = page === 'adventure' ? editingTemplate : page === 'lorebook' ? editingLorebook : activeStory
    const editingId = editing?.id ?? null
    // A scene link also waits for the selected scene's opening read.
    const needsOpen = linkedId !== null && (linkedId !== editingId || linkedSceneId !== undefined)
    if (linkedId !== null && !needsOpen) setLinkedId(null)
    // Signed out, the editor stays visible behind the sign-in dialog.
    const pending = needsOpen && isAuthenticated

    useLayoutEffect(() => {
        if (linkedId === null || !needsOpen) return
        // Signing in reloads the library and remounts the page, which reads the link again.
        if (!isAuthenticated) return openLoginModal()
        // Deleted, or not this account's: its list is the useful fallback.
        const showList = () => {
            const list = LIST_ROUTE[page]
            if (list.hash) setPage(list.page, { hash: list.hash })
            else setPage(list.page)
        }
        if (page === 'adventure') {
            const template = templateAdventures.find((card) => card.id === linkedId)
            if (template) {
                reading.current = null
                return editTemplate(template)
            }
        } else if (page === 'lorebook') {
            const lorebook = lorebooks.find((book) => book.id === linkedId)
            if (lorebook) {
                reading.current = null
                return editLorebook(lorebook)
            }
        }
        // A private read waits for the workspace handshake (the spinner stays up).
        if (workspaceStatus === 'unavailable' || workspaceStatus === 'stale') return showList()
        if (workspaceStatus !== 'ready' || !api) return
        if (reading.current === linkedId) return
        const id = linkedId
        reading.current = id
        const scope = capture()
        const settled = () => reading.current === id && isCurrent(scope)
        const read = page === 'story'
            ? openStory({ id }, linkedSceneId).then(() => { if (linkedSceneId) setLinkedSceneId(undefined) })
            : page === 'adventure'
                ? api.getAdventureTemplate(id).then((raw) => {
                    const template = transformTemplates([raw])[0]
                    if (!template || template.id !== id) throw new Error('Linked adventure not found')
                    if (settled()) editTemplate(template)
                })
                : api.getLorebookDraft(id).then((raw) => {
                    const lorebook = readSavedLorebook(raw, id)
                    if (settled()) editLorebook(lorebook)
                })
        read.catch(() => { if (settled()) showList() })
    }, [linkedId, linkedSceneId, needsOpen, isAuthenticated, page, templateAdventures, lorebooks, editTemplate, editLorebook, openStory, openLoginModal, setPage, workspaceStatus, api, capture, isCurrent])

    if (!pending) return children
    return (
        <div className="flex min-h-full flex-1 items-center justify-center">
            <LoadingSpinner />
        </div>
    )
}
