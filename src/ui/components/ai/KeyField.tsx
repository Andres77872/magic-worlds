/**
 * Inline entry of the caller's own provider key.
 *
 * The input is uncontrolled, so the key never sits in React state: it is
 * handed to `onSubmit` once and the field is emptied. `onSubmit` throws when
 * the key cannot be kept; the reason is shown under the field.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Input, cx } from '@/ui/primitives'

interface KeyFieldProps {
    /** Accessible name of the field: whose key it is. */
    label: string
    /** Keeps the key. Throws an Error whose message is the reason code. */
    onSubmit: (key: string) => void
    /** The button's text. Defaults to "Use key". */
    submitLabel?: string
    /** Shown beside the button, before it (a way out, for example). */
    actions?: React.ReactNode
    disabled?: boolean
    autoFocus?: boolean
    className?: string
}

/** Why a key could not be kept, as the vault and the transport check name it. */
function reason(code: string): 'https' | 'session' | 'invalid' {
    if (code.endsWith('_HTTPS_REQUIRED')) return 'https'
    if (code === 'KEY_SESSION_UNAVAILABLE' || code.startsWith('LLM_SESSION_')) return 'session'
    return 'invalid'
}

export function KeyField({ label, onSubmit, submitLabel, actions, disabled = false, autoFocus = false, className }: KeyFieldProps) {
    const { t } = useTranslation()
    const input = useRef<HTMLInputElement>(null)
    const errorId = useId()
    const [error, setError] = useState<string | null>(null)
    // A key typed and not used does not outlive the field: the node is emptied as it leaves the page.
    useEffect(() => { const node = input.current; return () => { if (node) node.value = '' } }, [])

    const submit = (event: FormEvent) => {
        event.preventDefault()
        // A key field inside a larger form must not submit that form.
        event.stopPropagation()
        if (!input.current || disabled) return
        try {
            onSubmit(input.current.value)
            input.current.value = ''
            setError(null)
        } catch (failure) {
            setError(t(`aiModels.key.error.${reason(failure instanceof Error ? failure.message : '')}`))
        }
    }

    return <form onSubmit={submit} className={cx('flex flex-col gap-1.5', className)}>
        <div className="flex flex-wrap items-center gap-2">
            {/* 4096: the server's limit for a provider key in a request body. */}
            <Input ref={input} type="password" autoComplete="off" spellCheck={false} maxLength={4096} data-private="true"
                aria-label={label} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
                placeholder={t('aiModels.key.placeholder')} disabled={disabled} autoFocus={autoFocus}
                onChange={() => { if (error) setError(null) }} className="min-w-[12rem] flex-1" />
            {actions}
            <Button type="submit" size="sm" disabled={disabled}>{submitLabel ?? t('aiModels.key.use')}</Button>
        </div>
        {error && <p id={errorId} role="alert" className="font-ui text-caption text-blood-500">{error}</p>}
    </form>
}
