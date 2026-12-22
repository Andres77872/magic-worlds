/**
 * Reverie form primitives — Field (label + helper/error wrapper) and styled
 * Input / Textarea. Focus shows the ember ring.
 *
 * Field renders a real <label htmlFor> wired to the control through
 * FieldContext, so button-based controls (Select, Switch) can live inside a
 * Field without label-click double-activation.
 */
import {
    useId,
    type HTMLAttributes,
    type ComponentPropsWithRef,
    type ReactNode,
} from 'react'
import { cx } from './cx'
import { FieldContext, useFieldContext } from './fieldContext'

/** Shared control look minus sizing — composed into size variants below. The
 *  candlelit `shadow-input-focus` (1px ember edge + soft glow) is more integrated
 *  than the global 4px focus ring, and overrides it on keyboard focus. */
export const controlBaseClass =
    'w-full bg-surface-raised text-fg placeholder:text-fg-faint border border-line rounded-md font-ui transition-all ' +
    'hover:border-line-strong focus-visible:outline-none focus-visible:border-ember-500 focus-visible:shadow-input-focus ' +
    'aria-invalid:border-blood-500/60 disabled:opacity-50 disabled:cursor-not-allowed'

export const controlClass = controlBaseClass + ' px-3.5 py-2.5 text-body'

/** The compact control of a dense panel (a list's search, a filter): the height of a small Select and a small Button. */
export const controlClassSm = controlBaseClass + ' px-3 py-2 text-label'

interface FieldProps extends HTMLAttributes<HTMLDivElement> {
    label?: ReactNode
    /** At the end of the label's row, outside the label: what can be done with the whole field. */
    labelEnd?: ReactNode
    error?: ReactNode
    helper?: ReactNode
    htmlFor?: string
    children: ReactNode
}

export function Field({ label, labelEnd, error, helper, htmlFor, className, children, ...rest }: FieldProps) {
    const generatedId = useId()
    const controlId = htmlFor ?? generatedId
    // Wire the visible error/helper text to the control via aria-describedby so
    // screen readers announce it on focus (error takes precedence over helper).
    const messageId = error ? `${controlId}-error` : helper ? `${controlId}-helper` : undefined
    const labelNode = label && (
        <label htmlFor={controlId} className={cx('block text-label font-semibold font-ui text-fg', !labelEnd && 'mb-2')}>
            {label}
        </label>
    )
    return (
        <div className={cx('block', className)} {...rest}>
            {labelEnd ? <div className="mb-2 flex min-h-7 flex-wrap items-center gap-x-2.5 gap-y-1">{labelNode}{labelEnd}</div> : labelNode}
            <FieldContext.Provider value={{ id: controlId, invalid: Boolean(error), describedById: messageId }}>
                {children}
            </FieldContext.Provider>
            {error && (
                <span id={messageId} className="mt-1.5 block text-caption text-blood-500">{error}</span>
            )}
            {!error && helper && (
                <span id={messageId} className="mt-1.5 block text-caption text-fg-muted">{helper}</span>
            )}
        </div>
    )
}

interface InputProps extends ComponentPropsWithRef<'input'> {
    /** `sm` lines up with a small Select and a small Button in a dense panel. Named so it never shadows the native `size`. */
    controlSize?: 'sm' | 'md'
}

export function Input({ className, id, controlSize = 'md', ...rest }: InputProps) {
    const ctx = useFieldContext()
    return (
        <input
            id={id ?? ctx?.id}
            aria-invalid={ctx?.invalid || undefined}
            aria-describedby={ctx?.describedById}
            className={cx(controlSize === 'sm' ? controlClassSm : controlClass, className)}
            {...rest}
        />
    )
}

export function Textarea({ className, id, rows, ...rest }: ComponentPropsWithRef<'textarea'>) {
    const ctx = useFieldContext()
    return (
        <textarea
            id={id ?? ctx?.id}
            aria-invalid={ctx?.invalid || undefined}
            aria-describedby={ctx?.describedById}
            className={cx(controlClass, 'resize-y', rows === undefined && 'min-h-30', className)}
            rows={rows}
            {...rest}
        />
    )
}
