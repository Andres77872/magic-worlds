import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp, Square } from 'lucide-react'
import { Button, Icon, IconButton, cx } from '@/ui/primitives'

interface AssistantComposerProps {
    streaming: boolean
    stopping?: boolean
    disabled?: boolean
    readOnly?: boolean
    thread?: number | null
    inputRef?: RefObject<HTMLTextAreaElement | null>
    placeholder?: string
    onSend: (text: string) => void
    onStop: () => void
    /** Controlled text lets a feature retain unsent drafts across navigation. */
    value?: string
    onValueChange?: (value: string) => void
    /** A review step keeps the question until the author explicitly sends it. */
    clearOnSubmit?: boolean
    submitLabel?: string
    submitIcon?: ReactNode
    /**
     * Asked before the text is taken: `true` to send now, or a promise that settles when the user has decided
     * (the key of an own-key model, entered in `notice`). The text stays typed until it answers true.
     */
    gate?: () => true | Promise<boolean>
    /** Shown above the input (the entry of a missing key). */
    notice?: ReactNode
    /** Without the band's own border, surface and padding, for a container that already frames it (a drawer footer). */
    bare?: boolean
}

/**
 * Textarea + Send/Stop. Deliberately not a <form>: swapping Stop back to a
 * type=submit button mid-click fires a phantom submit under React 19's
 * synchronous discrete-event commits, so both buttons stay type="button".
 */
export function AssistantComposer({ streaming, stopping, disabled, readOnly, thread, placeholder, onSend, onStop, inputRef: externalInput, value, onValueChange, clearOnSubmit = true, submitLabel, submitIcon, gate, notice, bare = false }: AssistantComposerProps) {
    const { t } = useTranslation()
    const [localInput, setLocalInput] = useState('')
    const input = value ?? localInput
    const setInput = (next: string) => { if (value === undefined) setLocalInput(next); onValueChange?.(next) }
    const localRef = useRef<HTMLTextAreaElement | null>(null)
    const inputRef = externalInput ?? localRef
    const resolvedPlaceholder = placeholder ?? t('creation.common.assistant.composerPlaceholder')
    const sendLabel = submitLabel ?? t('creation.common.assistant.sendMessage')

    // Native content sizing also follows line wrapping when the panel changes width.
    // Keep the same behavior for browsers without field-sizing.
    useLayoutEffect(() => {
        const field = inputRef.current
        if (!field || globalThis.CSS?.supports?.('field-sizing', 'content')) return
        const resize = () => {
            field.style.height = 'auto'
            field.style.height = `${field.scrollHeight}px`
        }
        resize()
        const observer = new ResizeObserver(resize)
        observer.observe(field)
        return () => observer.disconnect()
    }, [input, inputRef, resolvedPlaceholder])

    // What is typed and whether it may leave, as they are when a gate answers (the text may be edited while it waits).
    const latest = useRef({ input, thread, blocked: streaming || Boolean(disabled) })
    useLayoutEffect(() => { latest.current = { input, thread, blocked: streaming || Boolean(disabled) } })
    const gating = useRef(false)

    const deliver = (text: string) => {
        if (clearOnSubmit) setInput('')
        onSend(text)
        inputRef.current?.focus({ preventScroll: true })
    }
    const submit = () => {
        const text = input.trim()
        if (!text || streaming || disabled || gating.current) return
        const ready = gate?.() ?? true
        if (ready === true) { deliver(text); return }
        gating.current = true
        void ready.then(go => {
            gating.current = false
            const now = latest.current.input.trim()
            if (go && thread === latest.current.thread && now && inputRef.current && !latest.current.blocked) deliver(now)
        })
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        // During a response the only action is Stop. Enter can still add a line
        // to the follow-up, including on touch keyboards without a Shift key.
        if (streaming || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
        event.preventDefault()
        if (!event.repeat) submit()
    }

    return (
        <div className={cx(!bare && 'shrink-0 border-t border-line-faint p-3')}>
            {notice}
            <div className={cx(
                'flex items-end gap-2 rounded-xl border border-line-strong bg-surface-raised p-2 pl-4 shadow-md transition-colors',
                'focus-within:border-ember-500 focus-within:shadow-input-focus',
            )}>
                <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={readOnly}
                    rows={1}
                    enterKeyHint={streaming ? 'enter' : 'send'}
                    placeholder={resolvedPlaceholder}
                    aria-label={resolvedPlaceholder}
                    // 16px, as in the chat composer: iOS Safari zooms the page into a focused field under 16px.
                    className={cx(
                        'block min-h-11 max-h-[min(10rem,30dvh)] min-w-0 flex-1 field-sizing-content resize-none overflow-y-auto',
                        'border-0 bg-transparent py-2.5 font-ui text-base leading-6 text-fg placeholder:text-fg-faint',
                        'focus-visible:shadow-none',
                    )}
                />
                {streaming ? (
                    <IconButton
                        onClick={onStop}
                        disabled={stopping}
                        size="lg"
                        label={t(stopping ? 'creation.common.assistant.stopping' : 'creation.common.assistant.stopResponse')}
                        className="border border-blood-500/40 bg-blood-500/10 hover:bg-blood-500/20"
                    >
                        <Square aria-hidden size={16} strokeWidth={1.75} fill="currentColor" className="text-blood-300" />
                    </IconButton>
                ) : (
                    <Button
                        onClick={submit}
                        size="sm"
                        disabled={disabled || !input.trim()}
                        aria-label={sendLabel}
                        title={sendLabel}
                        className="size-11 shrink-0 disabled:bg-ink-500 disabled:text-parchment-200 disabled:opacity-100"
                    >
                        {submitIcon ?? <Icon icon={ArrowUp} size={21} className="shrink-0" />}
                    </Button>
                )}
            </div>
        </div>
    )
}
