import { useTranslation } from 'react-i18next'
import { Button, cx } from '@/ui/primitives'
import { previewProblemMessage, type VoicePreviewProblem } from '../useVoicePreview'

interface PreviewAllowanceHintProps {
    /** Voice previews left today (D18); null when the server does not report it. */
    previewsLeft: number | null
    loading?: boolean
    className?: string
}

/**
 * The remaining-count helper next to a recipe-preview button (05 §6.3). A
 * polite live region that stays mounted, so a changed count or the daily limit
 * is announced; empty when there is nothing to say.
 */
export function PreviewAllowanceHint({ previewsLeft, loading = false, className }: PreviewAllowanceHintProps) {
    const { t } = useTranslation()
    const message = loading
        ? t('voices.preview.generating')
        : previewsLeft === 0
          ? t('voices.preview.limitReached')
          : previewsLeft !== null
            ? t('voices.preview.previewsLeft', { count: previewsLeft })
            : ''
    return (
        <p role="status" aria-live="polite" className={cx('font-ui text-caption', previewsLeft === 0 && !loading ? 'text-amber-500' : 'text-fg-muted', className)}>
            {message}
        </p>
    )
}

interface PreviewProblemNoticeProps {
    /** Why the last recipe preview did not play (`useVoicePreview().problem`). */
    problem: VoicePreviewProblem | null
    /** 409 `voice_unavailable`: offers "Pick another voice" (05 §6.4). Left out, the copy shows alone. */
    onPickVoice?: () => void
    /** Classes of the message line. */
    messageClassName?: string
    className?: string
}

export function PreviewProblemNotice({ problem, onPickVoice, messageClassName, className }: PreviewProblemNoticeProps) {
    const { t } = useTranslation()
    const message = previewProblemMessage(problem, t)
    if (!message) return null
    return (
        <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2', className)} data-testid="preview-problem">
            <p role="alert" className={messageClassName ?? 'font-ui text-caption text-blood-300'}>{message}</p>
            {problem === 'voiceUnavailable' && onPickVoice && (
                <Button variant="secondary" size="sm" onClick={onPickVoice}>
                    {t('voices.studio.v2.pickAnotherVoice')}
                </Button>
            )}
        </div>
    )
}
