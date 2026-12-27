import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorCodexEntry, NovelEditorProps } from '../types'

export function canIncludeReference(entry: EditorCodexEntry): boolean {
    return !entry.removed && (!entry.contextState || entry.contextState === 'enabled' || entry.contextState === 'disabled')
}

/** Inspection and hover use the same explicit, revision-checked action.
 * Merely showing a reference never changes what the next request can use. */
export function useReferenceContext(
    entry: EditorCodexEntry | undefined,
    onSetContext: NovelEditorProps['onSetReferenceContext'],
    canChangeContext: () => boolean,
) {
    const { t } = useTranslation()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [saved, setSaved] = useState(false)
    const alive = useRef(true), writing = useRef(false)
    useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
    const eligible = Boolean(entry && onSetContext && canIncludeReference(entry))
    const changeContext = async () => {
        if (!entry || !onSetContext || !eligible || writing.current) return
        if (!canChangeContext()) { setError(t('novelEditor.references.review')); return }
        writing.current = true
        setBusy(true)
        setError(null)
        setSaved(false)
        try {
            await onSetContext(entry, !entry.enabled)
            if (alive.current) setSaved(true)
        } catch (cause) {
            if (alive.current) setError(cause instanceof Error ? cause.message : t('novelEditor.references.failed'))
        } finally {
            writing.current = false
            if (alive.current) setBusy(false)
        }
    }
    const clearFeedback = () => { setError(null); setSaved(false) }
    return { eligible, busy, error, saved, changeContext, clearFeedback }
}
