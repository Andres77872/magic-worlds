/**
 * A block of text a reader copies into another place: a client command (`code`)
 * or an example prompt or art direction (`prompt`). Shared by the Docs views
 * that offer one; search matches are marked in place.
 */
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, Icon, cx } from '@/ui/primitives'
import { writeClipboardText } from '@/ui/components/common/clipboard'
import { HighlightText } from './HighlightText'

export function CopyableBlock({
    text,
    copyLabel,
    copiedLabel,
    copyFailedLabel,
    variant = 'code',
}: {
    text: string
    copyLabel: string
    copiedLabel: string
    copyFailedLabel: string
    variant?: 'code' | 'prompt'
}) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')
    const copy = async () => {
        try {
            await writeClipboardText(text)
            setStatus('copied')
        } catch {
            setStatus('failed')
        }
    }

    return (
        <div className="flex flex-col gap-2 rounded-lg border border-line-faint bg-ink-900/90 p-3">
            {/* The copy button sits under the text on a phone, where the two would not fit side by side. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <p
                    className={cx(
                        'm-0 min-w-0 select-all wrap-anywhere sm:flex-1',
                        variant === 'code'
                            ? 'font-mono text-caption leading-relaxed text-parchment-100'
                            : 'font-narrative text-body leading-relaxed text-parchment-100',
                    )}
                >
                    <HighlightText text={text} />
                </p>
                <Button
                    size="xs"
                    variant="secondary"
                    className="shrink-0 self-end sm:self-auto"
                    onClick={copy}
                    iconLeft={<Icon icon={status === 'copied' ? Check : Copy} size={14} />}
                >
                    <span aria-live="polite">{status === 'copied' ? copiedLabel : copyLabel}</span>
                </Button>
            </div>
            {status === 'failed' && (
                <p role="status" className="m-0 font-ui text-caption text-amber-500">
                    {copyFailedLabel}
                </p>
            )}
        </div>
    )
}
