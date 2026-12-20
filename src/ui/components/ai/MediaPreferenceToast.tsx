import { useEffect, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { MediaNotice } from '@/shared/ai/mediaSelectionStore'
import { Toast } from '@/ui/primitives'

/** Same undo interval as the other AI settings. */
export const MEDIA_UNDO_MS = 4_000

interface Props {
    notice?: MediaNotice
    trigger: RefObject<HTMLButtonElement | null>
    name: string
    /** Outside settings the picker itself announces success and failures. */
    saved?: string
    failed?: string
}

/** The document owns the action. Mounting a different screen never replays
 * the preceding screen's success or gives an old choice a new undo window. */
export function MediaPreferenceToast({ notice, trigger, name, saved, failed }: Props) {
    const { t } = useTranslation()
    const [initial] = useState(notice?.id)
    const current = notice && notice.id !== initial && (saved || notice.kind === 'conflict' || notice.reapply)
        ? notice : undefined
    useEffect(() => {
        // A card's "Use by default" button disappears on selection.
        if (current && document.activeElement === document.body) trigger.current?.focus({ preventScroll: true })
    }, [current, trigger])
    if (!current) return null

    const success = current.kind === 'saved'
    const action = current.undo ?? current.reapply
    const title = current.kind === 'conflict' ? t('aiModels.selection.conflict')
        : current.kind === 'undoFailed' ? t('aiSettings.rows.undoFailed')
            : success ? saved : failed
    return <Toast key={current.id} open tone={success ? 'success' : 'error'} title={title ?? t('aiModels.selection.notSaved')}
        onClose={current.dismiss} autoCloseMs={MEDIA_UNDO_MS}
        action={action && { label: current.undo ? t('aiSettings.rows.undo') : t('aiModels.selection.reapply', { name }),
            onClick: () => { trigger.current?.focus({ preventScroll: true }); action() } }} />
}
