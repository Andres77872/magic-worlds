import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { memo, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent, ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Eraser, ImageOff, Images, Send, SlidersHorizontal, Square, Volume2 } from 'lucide-react'
import { Button, cx, Icon, IconButton, useMediaQuery } from '@/ui/primitives'
import { HighlightedTextarea, matcherIsEmpty, type TriggerMatcher } from '@/features/lorebook'


interface ChatComposerProps {
    /** Controlled value — owned by the parent so forward-option chips can write to it. */
    value: string
    onValueChange: (next: string) => void
    /** Submit the message. The parent guards empty/isLoading/auth internally. */
    onSubmit: () => void
    /** Cancel the in-flight stream (parent's stopArmedRef-guarded handleStop). */
    onStop: () => void
    /** True while the GM/character is streaming a response. */
    isLoading: boolean
    /** True while a delete/clear mutation is in flight (gates send + secondary controls). */
    isMutating: boolean
    autoNarrate: boolean
    onToggleAutoNarrate: () => void
    onReset: () => void
    /** Disable Reset when there is nothing to clear. */
    canReset: boolean
    placeholder: string
    /** Scene image toggle and model chip, shown next to the narrate toggle. */
    imageControl?: ReactNode
    /** Keep the image setting visible even when the controls are folded. */
    imageStatus?: 'on' | 'off' | 'unavailable' | 'failed'
    /** Compact control shown in the toolbar after the icon buttons (e.g. the model chip). */
    accessory?: ReactNode
    /** Shown above the input, inside the composer's column (the entry of a missing key). */
    notice?: ReactNode
    /** Lets suggested replies focus the same composer after inserting their draft. */
    inputRef?: RefObject<HTMLTextAreaElement | null>
    /** When set, underline session-lore triggers as the player types (Ctrl/Cmd-click opens). */
    loreMatcher?: TriggerMatcher | null
}

/**
 * Roleplay message composer — a single rounded surface holding a multi-line,
 * auto-growing textarea and a slim toolbar (narrate, scene images and reset on
 * the left, the ember Send / Stop on the right).
 *
 * Deliberately not a <form>: under React 19's synchronous discrete-event
 * commits, swapping a type=submit button for Stop mid-click fires a phantom
 * submit, so both action buttons stay type="button" (matches AssistantComposer).
 *
 * The textarea is never disabled while streaming — the player can keep writing
 * their next move; only the *send* action is gated (it becomes Stop, and the
 * parent's submit no-ops while loading).
 *
 * Memoized: streaming deltas re-render the whole panel; with stable props the
 * composer skips those renders (typing re-renders it anyway — controlled value).
 */
export const ChatComposer = memo(function ChatComposer({
    value,
    onValueChange,
    onSubmit,
    onStop,
    isLoading,
    isMutating,
    autoNarrate,
    onToggleAutoNarrate,
    onReset,
    canReset,
    imageControl,
    imageStatus,
    accessory,
    notice,
    placeholder,
    inputRef,
    loreMatcher,
}: ChatComposerProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const localTextareaRef = useRef<HTMLTextAreaElement | null>(null)
    const textareaRef = inputRef ?? localTextareaRef
    const showLoreHighlights = !matcherIsEmpty(loreMatcher)

    const toolsId = useId()
    const hintId = useId()
    const toolsRef = useRef<HTMLButtonElement>(null)
    const controlsRef = useRef<HTMLDivElement>(null)
    const [toolsOpen, setToolsOpen] = useState(false)
    const touchKeyboard = useMediaQuery('(pointer: coarse) and (hover: none)')
    const voicesEnabled = isVoicesFeatureEnabled()
    const sendLabel = t('interaction.composer.sendMessage')
    const hint = t(touchKeyboard ? 'interaction.composer.touchHint' : 'interaction.composer.keyboardHint')
    const settingsLabel = [
        t('interaction.composer.tools'),
        imageStatus && t(imageStatus === 'off' ? 'interaction.composer.generatedImagesOff' : 'interaction.composer.generatedImagesOn'),
        imageStatus === 'unavailable' && t('aiModels.image.notSet'),
        imageStatus === 'failed' && t('aiModels.image.failed'),
        voicesEnabled && autoNarrate && t('interaction.composer.autoNarrateOn'),
    ].filter(Boolean).join(' · ')

    // Native sizing also follows line wrapping when the panel changes width.
    // Older engines need a measurement for externally inserted drafts too.
    useLayoutEffect(() => {
        const field = textareaRef.current
        if (!field || globalThis.CSS?.supports?.('field-sizing', 'content')) return
        const resize = () => {
            field.style.height = 'auto'
            if (field.value) field.style.height = `${field.scrollHeight}px`
        }
        resize()
        const observer = new ResizeObserver(resize)
        observer.observe(field)
        return () => observer.disconnect()
    }, [textareaRef, value, placeholder, showLoreHighlights])

    useLayoutEffect(() => {
        if (toolsOpen) controlsRef.current?.scrollIntoView?.({ block: 'nearest' })
    }, [toolsOpen])

    const submit = () => {
        if (!value.trim() || isLoading || isMutating) return
        onSubmit()
        textareaRef.current?.focus({ preventScroll: true })
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
        // A phone keyboard often has no Shift. Keep Return for new lines there,
        // and while the next message is being drafted during a reply.
        if (isLoading || isMutating || (touchKeyboard && !event.ctrlKey && !event.metaKey)) return
        event.preventDefault()
        if (!event.repeat) submit()
    }

    const closeTools = (event: KeyboardEvent<HTMLDivElement>) => {
        // A model picker in a portal owns its own Escape and focus restoration.
        if (event.key !== 'Escape' || !toolsOpen || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        setToolsOpen(false)
        toolsRef.current?.focus()
    }

    const inputProps = {
        value,
        onChange: (event: ChangeEvent<HTMLTextAreaElement>) => onValueChange(event.target.value),
        onKeyDown: handleKeyDown,
        rows: 1,
        placeholder,
        enterKeyHint: touchKeyboard ? 'enter' as const : 'send' as const,
    }

    return (
        <div className="@container mx-auto w-full max-w-[760px] px-[min(4%,1.5rem)] py-[min(1.5dvh,0.75rem)]">
            {notice}
            <span id={hintId} className="sr-only">{hint}</span>
            <div className={cx(
                'rounded-xl border border-line-strong bg-ink-700 shadow-md transition-colors',
                'focus-within:border-ember-500 focus-within:shadow-input-focus',
            )}>
                {showLoreHighlights ? (
                    <HighlightedTextarea
                        {...inputProps}
                        matcher={loreMatcher!}
                        textareaRef={textareaRef}
                        ariaLabel={t('interaction.composer.messageLabel')}
                        ariaDescribedBy={hintId}
                    />
                ) : (
                    <textarea
                        {...inputProps}
                        ref={textareaRef}
                        aria-label={t('interaction.composer.messageLabel')}
                        aria-describedby={hintId}
                        className={cx(
                            'block max-h-[min(10rem,25dvh,25cqh)] min-h-11 w-full resize-none border-0 bg-transparent px-4 pb-1.5 pt-3 [field-sizing:content] placeholder-shown:[field-sizing:fixed]',
                            'font-narrative text-base leading-relaxed text-parchment-50 placeholder:text-parchment-300',
                            'focus:outline-none focus:ring-0',
                        )}
                    />
                )}

                {/* Use the column width, including when desktop side panels are docked. */}
                <div className="flex flex-wrap items-center gap-1.5 p-2 pt-1 @xl:flex-nowrap @max-2xs:gap-[4px] @max-2xs:p-[6px]" onKeyDown={closeTools}>
                    <Button
                        ref={toolsRef}
                        size="sm"
                        variant="secondary"
                        aria-label={settingsLabel}
                        title={settingsLabel}
                        aria-controls={toolsId}
                        aria-expanded={toolsOpen}
                        onClick={() => setToolsOpen(open => !open)}
                        className="min-h-[44px] min-w-[44px] shrink-0 px-2! aria-expanded:border-ember-400 aria-expanded:text-ember-300 @max-2xs:gap-[4px] @max-2xs:px-[6px]! @xl:hidden"
                    >
                        <Icon icon={SlidersHorizontal} size={18} />
                        {imageStatus === 'on' && <Icon icon={Images} size={16} className="text-ember-300" />}
                        {(imageStatus === 'unavailable' || imageStatus === 'failed') && <Icon icon={ImageOff} size={16} className="text-blood-300" />}
                        {voicesEnabled && autoNarrate && <Icon icon={Volume2} size={16} className="text-ember-300" />}
                    </Button>
                    <div
                        id={toolsId}
                        ref={controlsRef}
                        role="group"
                        aria-label={t('interaction.composer.tools')}
                        className={cx(
                            'min-w-0 items-center gap-1 @xl:flex @max-2xs:gap-[4px]',
                            '@max-2xs:[&>button:not([aria-haspopup])]:size-[44px]!',
                            '@max-xl:order-last @max-xl:basis-full @max-xl:border-t @max-xl:border-line @max-xl:pt-1',
                            '[&>[aria-haspopup]]:min-w-0 [&>[aria-haspopup]]:max-w-64 [&>[aria-haspopup]]:shrink pointer-coarse:[&>[aria-haspopup]]:min-h-[44px]',
                            toolsOpen ? 'flex' : 'hidden',
                        )}
                    >
                        {voicesEnabled && (
                            <IconButton
                                label={t(autoNarrate ? 'interaction.composer.autoNarrateOn' : 'interaction.composer.autoNarrateOff')}
                                size="sm"
                                tone={autoNarrate ? 'active' : 'default'}
                                aria-pressed={autoNarrate}
                                onClick={onToggleAutoNarrate}
                                disabled={isMutating}
                            >
                                <Icon icon={Volume2} size={18} />
                            </IconButton>
                        )}
                        {imageControl}
                        <IconButton
                            label={t('interaction.composer.clearMessages')}
                            size="sm"
                            tone="danger"
                            className="@max-xl:ml-auto"
                            onClick={onReset}
                            disabled={isLoading || isMutating || !canReset}
                        >
                            <Icon icon={Eraser} size={17} />
                        </IconButton>
                    </div>
                    {accessory && (
                        <div className="flex min-w-0 flex-1 items-center [&>*]:min-w-0 [&>*]:shrink pointer-coarse:[&>button]:min-h-[44px]">
                            {accessory}
                        </div>
                    )}
                    {isLoading ? (
                        <IconButton label={t('interaction.composer.stopResponse')} size="lg" tone="danger"
                            className="ml-auto bg-blood-500/10 text-blood-300! @max-2xs:size-[44px]!" onClick={onStop}>
                            <Square size={16} fill="currentColor" aria-hidden />
                        </IconButton>
                    ) : (
                        <Button
                            size="sm"
                            onClick={submit}
                            disabled={!value.trim() || isMutating}
                            aria-label={sendLabel}
                            title={`${sendLabel} · ${hint}`}
                            className="ml-auto size-[44px] shrink-0 px-0!"
                        >
                            <Icon icon={Send} size={18} />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    )
})
