/**
 * What the copilot looks like in an editor, whatever it writes: the button that
 * asks it for something, the mark on what it wrote, a text word by word against
 * the one before, and the version that waits for the author.
 */
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { Badge, Button, Icon } from '@/ui/primitives'
import { wordDiff } from './wordDiff'

/** The button that asks the copilot for something, wherever it is. */
export function CopilotButton({ children, icon = true, busy = false, ...rest }: Omit<Parameters<typeof Button>[0], 'variant' | 'size' | 'iconLeft'> & { icon?: boolean; busy?: boolean }) {
    const { t } = useTranslation()
    return (
        <Button variant="arcane" size="xs" iconLeft={icon ? <Icon icon={Sparkles} size={14} className={busy ? 'animate-pulse' : undefined} /> : undefined} {...rest}>
            {busy ? t('copilot.field.writing') : children}
        </Button>
    )
}

/** On a text the copilot wrote and the author has not touched. */
export function WrittenMark() {
    const { t } = useTranslation()
    return <Badge tone="arcane" className="px-2 py-0.5">{t('copilot.field.written')}</Badge>
}

/** A way back, beside what it takes back: quieter than the buttons that write. */
export function BackLink(props: ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button
            type="button"
            className="font-ui text-label font-medium text-parchment-300 underline underline-offset-3 transition-colors hover:text-parchment-50 disabled:opacity-50"
            {...props}
        />
    )
}

/** Puts back what a field said before the copilot wrote in it. */
export function UndoLink({ field, disabled, onClick }: { field: string; disabled: boolean; onClick: () => void }) {
    const { t } = useTranslation()
    return (
        <BackLink disabled={disabled} aria-label={t('copilot.field.named', { action: t('copilot.field.undo'), field })} onClick={onClick}>
            {t('copilot.field.undo')}
        </BackLink>
    )
}

/** What a text turns into, word by word. */
export function TextDiff({ before, after }: { before: string; after: string }) {
    return (
        <p className="whitespace-pre-wrap font-narrative text-base leading-relaxed text-parchment-100 wrap-anywhere">
            {wordDiff(before, after).map((part, index) => part.change === 'removed'
                ? <del key={index} className="rounded-xs bg-blood-500/15 px-0.5 text-blood-300 line-through">{part.text}</del>
                : part.change === 'added'
                    ? <ins key={index} className="rounded-xs bg-verdant-500/15 px-0.5 text-verdant-500 no-underline">{part.text}</ins>
                    : <span key={index}>{part.text}</span>)}
        </p>
    )
}

interface PendingBlockProps {
    /** The field's id, when the block has taken its control's place: whoever looks for the field finds it here. */
    id?: string
    readOnly: boolean
    /** The copilot is at something else. */
    busy: boolean
    onAccept: () => void
    onDiscard: () => void
    /** One more thing to do with it, between accepting and discarding. */
    more?: ReactNode
    /** Whose version it is, when it is not the copilot's. */
    note?: string
    children: ReactNode
}

/** A version that waits for the author. Their text stays until they accept it. */
export function PendingBlock({ id, readOnly, busy, onAccept, onDiscard, more, note, children }: PendingBlockProps) {
    const { t } = useTranslation()
    const said = note ?? t('copilot.field.pending')
    const take = useRef<HTMLButtonElement>(null)
    // The button that asked for it is gone from under the focus: it goes on where the answer is.
    useEffect(() => {
        if (document.activeElement === document.body) take.current?.focus({ preventScroll: true })
    }, [])
    return (
        <div id={id} data-pending tabIndex={-1} role="group" aria-label={said}
            className="rounded-md border border-arcane-500/40 bg-arcane-500/10 px-3.5 py-3">
            <p className="mb-2 flex items-center gap-1.5 font-ui text-caption font-semibold text-arcane-300">
                <Icon icon={Sparkles} size={14} className="shrink-0" />
                {said}
            </p>
            {children}
            <div className="mt-3 flex flex-wrap gap-2">
                <Button ref={take} variant="primary" size="sm" disabled={readOnly || busy} onClick={onAccept}>{t('copilot.field.accept')}</Button>
                {more}
                <Button variant="ghost" size="sm" disabled={readOnly} onClick={onDiscard}>{t('copilot.field.discard')}</Button>
            </div>
        </div>
    )
}
