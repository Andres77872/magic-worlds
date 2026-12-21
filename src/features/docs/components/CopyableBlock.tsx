/**
 * A command, a prompt or a scrollable source file. Copy the original string
 * even when the displayed text includes highlighted search matches.
 */
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, Eyebrow, Icon, cx } from '@/ui/primitives'
import { writeClipboardText } from '@/ui/components/common/clipboard'
import { HighlightText } from './HighlightText'

export function CopyableBlock({
    text,
    copyLabel,
    copiedLabel,
    copyFailedLabel,
    heading,
    textLang,
    variant = 'code',
}: {
    text: string
    copyLabel: string
    copiedLabel: string
    copyFailedLabel: string
    heading?: string
    textLang?: string
    variant?: 'code' | 'prompt' | 'file'
}) {
    const [result, setResult] = useState<{ text: string; status: 'copied' | 'failed' }>()
    const status = result?.text === text ? result.status : 'idle'
    const copy = async () => {
        try {
            await writeClipboardText(text)
            setResult({ text, status: 'copied' })
        } catch {
            setResult({ text, status: 'failed' })
        }
    }

    const action = (
        <Button
            size="xs"
            variant="secondary"
            className="shrink-0 self-end sm:self-auto"
            onClick={copy}
            iconLeft={<Icon icon={status === 'copied' ? Check : Copy} size={14} />}
        >
            <span aria-live="polite">{status === 'copied' ? copiedLabel : copyLabel}</span>
        </Button>
    )
    return (
        <div className="flex flex-col gap-2 rounded-lg border border-line-faint bg-ink-900/90 p-3">
            {heading && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Eyebrow tone="ember">{heading}</Eyebrow>
                    {action}
                </div>
            )}
            {/* The copy button sits under the text on a phone, where the two would not fit side by side. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <p
                    lang={textLang}
                    className={cx(
                        'm-0 min-w-0 select-all wrap-anywhere sm:flex-1',
                        variant === 'prompt'
                            ? 'font-narrative text-body leading-relaxed whitespace-pre-line text-parchment-100'
                            : 'font-mono text-caption leading-relaxed text-parchment-100',
                        variant === 'file' && 'max-h-80 overflow-y-auto whitespace-pre-wrap',
                    )}
                    tabIndex={variant === 'file' ? 0 : undefined}
                >
                    <HighlightText text={text} />
                </p>
                {!heading && action}
            </div>
            {status === 'failed' && (
                <p role="status" className="m-0 font-ui text-caption text-amber-500">
                    {copyFailedLabel}
                </p>
            )}
        </div>
    )
}
