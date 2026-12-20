/**
 * Confirmation for a deletion that cannot be undone: the destructive button
 * stays disabled until the person types a short text, usually the start of the
 * resource's name (`confirmationPhrase`).
 *
 *     <TypeToConfirmDialog
 *         open={target !== null}
 *         title={`Delete ${target.name}?`}
 *         phrase={confirmationPhrase(target.name)}
 *         confirmLabel="Delete"
 *         onConfirm={remove}
 *         onCancel={close}
 *     >
 *         Everything in it is deleted.
 *     </TypeToConfirmDialog>
 *
 * The gate only guards against a misclick. The text can be selected and copied
 * (one click selects it, and there is a copy button) and the field accepts a
 * paste. Letter case and surrounding space are ignored. With an empty `phrase`
 * there is nothing to type and the dialog is a plain confirmation.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'
import { Button, Callout, Field, Icon, Input, Modal } from '../primitives'
import { CopyTextButton } from './common/CopyTextButton'
import { matchesConfirmationPhrase } from './common/confirmationPhrase'

interface TypeToConfirmDialogProps {
    open: boolean
    title: string
    /** What is deleted and that it cannot be undone. */
    children: ReactNode
    /** The text to type. */
    phrase: string
    /** The line above the text. Defaults to "To confirm, type or paste this text:". */
    instruction?: string
    confirmLabel: string
    processingLabel?: string
    cancelLabel?: string
    isProcessing?: boolean
    /** Why the last attempt failed. The dialog stays open. */
    error?: ReactNode
    onConfirm: () => void
    onCancel: () => void
}

export function TypeToConfirmDialog({
    open,
    title,
    children,
    phrase,
    instruction,
    confirmLabel,
    processingLabel,
    cancelLabel,
    isProcessing = false,
    error,
    onConfirm,
    onCancel,
}: TypeToConfirmDialogProps) {
    const { t } = useTranslation()
    const [typed, setTyped] = useState('')

    // A reopened dialog, or one now asking for another text, starts empty.
    const session = open ? phrase : null
    const [lastSession, setLastSession] = useState(session)
    if (lastSession !== session) {
        setLastSession(session)
        setTyped('')
    }

    const gated = phrase.length > 0
    const matches = !gated || matchesConfirmationPhrase(typed, phrase)
    const mismatch = gated && typed.trim().length > 0 && !matches

    const requestCancel = () => {
        if (!isProcessing) onCancel()
    }
    const confirm = () => {
        if (matches && !isProcessing) onConfirm()
    }

    return (
        <Modal
            open={open}
            onClose={requestCancel}
            title={title}
            icon={<Icon icon={TriangleAlert} size={22} className="shrink-0 text-blood-500" />}
            showClose={false}
            footer={
                <>
                    <Button variant="secondary" onClick={requestCancel} disabled={isProcessing}>
                        {cancelLabel ?? t('common.cancel')}
                    </Button>
                    <Button variant="danger" onClick={confirm} disabled={!matches || isProcessing}>
                        {isProcessing ? processingLabel ?? t('common.processing') : confirmLabel}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                <div className="text-body leading-relaxed text-parchment-200">{children}</div>

                {gated && (
                    <form
                        className="flex flex-col gap-2"
                        onSubmit={(event) => {
                            event.preventDefault()
                            confirm()
                        }}
                    >
                        <p className="font-ui text-sm text-fg-muted">{instruction ?? t('common.typeToConfirm.instruction')}</p>
                        <div className="flex items-center gap-2 rounded-md border border-line bg-surface-raised/40 py-1.5 pl-3 pr-1.5">
                            <span
                                data-testid="confirmation-phrase"
                                className="min-w-0 flex-1 cursor-text select-all whitespace-pre-wrap break-words font-ui text-sm font-semibold text-fg"
                            >
                                {phrase}
                            </span>
                            <CopyTextButton
                                text={phrase}
                                className="shrink-0"
                                copyLabel={t('common.typeToConfirm.copy')}
                                copiedLabel={t('common.typeToConfirm.copied')}
                            />
                        </div>
                        <Field helper={mismatch ? t('common.typeToConfirm.mismatch') : undefined}>
                            <Input
                                value={typed}
                                onChange={(event) => setTyped(event.target.value)}
                                disabled={isProcessing}
                                // The copy button stands before the field; focus goes to the field.
                                data-autofocus
                                autoComplete="off"
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                aria-label={t('common.typeToConfirm.inputLabel')}
                            />
                        </Field>
                    </form>
                )}

                {error && <Callout tone="danger" role="alert">{error}</Callout>}
            </div>
        </Modal>
    )
}
