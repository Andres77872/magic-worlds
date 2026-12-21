/**
 * The create row of a creator's essential view: what is enough to create the
 * card, and the button that does. A failed save shows above it, so the author
 * can simply retry.
 */

import { useTranslation } from 'react-i18next';
import { Button, Callout } from '@/ui/primitives';

export interface FormActionsProps {
    /** Shows a cancel button before the submit one. The workspace bar already leads back, so most forms leave it out. */
    onCancel?: () => void;
    submitLabel: string;
    cancelLabel?: string;
    isSubmitting?: boolean;
    /** Disable submit without the "saving…" label (e.g. read-only historical version view). */
    disabled?: boolean;
    /**
     * Gentle inline message shown above the buttons when a save fails — keeps the
     * form intact so the user can simply retry, instead of a blocking alert().
     */
    error?: string | null;
    /** The line at the left of the button: what the card needs to be created. */
    hint?: string;
}

export function FormActions({
    onCancel,
    submitLabel,
    cancelLabel,
    isSubmitting = false,
    disabled = false,
    error = null,
    hint,
}: FormActionsProps) {
    const { t } = useTranslation();
    return (
        <div className="flex flex-col gap-3">
            {error && (
                <Callout tone="danger" role="alert">
                    {error}
                </Callout>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2">
                {hint && <p className="m-0 font-ui text-label text-parchment-200">{hint}</p>}
                <div className="ml-auto flex gap-2 max-sm:w-full max-sm:flex-col">
                    {onCancel && (
                        <Button variant="secondary" size="sm" className="min-h-11 max-sm:w-full" onClick={onCancel} disabled={isSubmitting}>
                            {cancelLabel ?? t('common.cancel')}
                        </Button>
                    )}
                    <Button variant="primary" size="sm" type="submit" className="min-h-11 max-sm:w-full" disabled={isSubmitting || disabled}>
                        {isSubmitting ? t('creation.common.formActions.saving') : submitLabel}
                    </Button>
                </div>
            </div>
        </div>
    );
}
