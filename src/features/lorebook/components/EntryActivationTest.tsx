/**
 * Test inside one entry: a line from the chat and, once the typing pauses, whether this entry would activate on it.
 * The server decides, on a copy of the book that holds only this entry, so the answer is about this entry's own
 * keywords and conditions. The whole book, with its other entries and the space they share, is tried in the Test tab.
 */
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, CircleSlash, Loader2 } from 'lucide-react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { LoreActivationPreviewRequest, LoreActivationResult, Lorebook, LorebookEntry } from '@/shared'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Button, Icon, Input, cx } from '@/ui/primitives'

/** The activation preview has no rate limit of its own (decision 12): a line is sent once the typing pauses this long. */
export const ENTRY_TEST_WAIT_MS = 600
/** This copy of the book is never saved, but the preview still needs an id for it. */
const TEST_BOOK_ID = 'draft'

/** Why the server left the entry out, and the sentence that says so. Any other reason reads as no match. */
const SKIPPED: Record<string, string> = {
    missing_primary: 'missingPrimary',
    missing_secondary: 'missingSecondary',
    blocked_secondary: 'blocked',
    entry_budget: 'entryBudget',
    book_budget: 'bookBudget',
    turn_budget: 'bookBudget',
    invalid_pattern: 'invalidPattern',
    pattern_timeout: 'patternTimeout',
    disabled: 'entryOff',
}

type Row = LoreActivationResult & { reasonCode?: string }
type Outcome = { asked: string; row?: Row; failed?: boolean }
type Tone = 'idle' | 'wait' | 'yes' | 'no'

interface EntryActivationTestProps {
    book: Lorebook
    entry: LorebookEntry
    /** The book's workspace (the test runs there); defaults to the committed one. */
    workspaceId?: string | null
}

export function EntryActivationTest({ book, entry, workspaceId }: EntryActivationTestProps) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const { capture, isCurrent } = useWorkspace()
    const inputId = useId()
    const [line, setLine] = useState('')
    const [outcome, setOutcome] = useState<Outcome | null>(null)
    const [attempt, setAttempt] = useState(0)
    const { enabled, settings } = book
    const entryId = entry.id

    // What decides the match. When only something else changes (the length of the text), the answer stays on
    // screen while it is asked again.
    const asked = JSON.stringify([line, entry.keys, entry.secondaryKeys, entry.selectiveLogic, entry.regex, entry.caseSensitive, entry.matchWholeWords])
    // Answers that need no server: nothing to test yet, or an entry that cannot activate whatever the line says.
    const local = !line.trim() ? 'idle' : !enabled ? 'bookOff' : !entry.enabled ? 'entryOff' : entry.keys.length === 0 ? 'noKeys' : null
    const request = useMemo<LoreActivationPreviewRequest | null>(() => local ? null : {
        targetKind: 'global',
        messages: [{ role: 'user', content: line }],
        overrides: {
            lorebooks: [{
                id: TEST_BOOK_ID, name: '', description: null, tags: [], enabled, settings, attachments: [], metadata: {},
                entries: [{ ...entry, lorebookId: TEST_BOOK_ID }],
            }],
        },
    }, [local, line, enabled, settings, entry])

    useEffect(() => {
        if (!api || !request) return
        const scope = capture()
        let live = true
        const timer = window.setTimeout(() => {
            api.previewLoreActivation(request).then(
                (response) => {
                    if (live && isCurrent(scope)) setOutcome({ asked, row: response.results.find((row) => row.entryId === entryId) })
                },
                () => {
                    if (live && isCurrent(scope)) setOutcome({ asked, failed: true })
                },
            )
        }, ENTRY_TEST_WAIT_MS)
        return () => {
            live = false
            window.clearTimeout(timer)
        }
    }, [api, request, asked, entryId, attempt, capture, isCurrent])

    const quoted = (keys: string[]) => keys.map((key) => t('loreStudio.test.quoted', { key })).join(', ')
    const verdict = (row?: Row): { tone: Tone; text: string } => {
        const matched = [...new Set(row?.matchedKeys ?? [])]
        if (row?.status === 'activated') {
            return { tone: 'yes', text: matched.length ? t('loreStudio.test.activates', { keys: quoted(matched) }) : t('loreStudio.test.activatesPlain') }
        }
        const reason = (row?.reasonCode && SKIPPED[row.reasonCode]) || 'noMatch'
        return { tone: 'no', text: t(`loreStudio.test.${reason}`, { keys: quoted(matched) }) }
    }

    const failed = !local && (!api || (outcome?.asked === asked && outcome.failed === true))
    const answer: { tone: Tone; text: string } = local
        ? { tone: local === 'idle' ? 'idle' : 'no', text: t(`loreStudio.test.${local}`) }
        : failed
            ? { tone: 'no', text: t('loreStudio.test.failed') }
            : outcome?.asked === asked
                ? verdict(outcome.row)
                : { tone: 'wait', text: t('loreStudio.test.checking') }
    const word = entry.regex ? '' : entry.keys[0] ?? entry.title.trim()
    const example = word ? t('loreStudio.test.example', { word }) : ''

    return (
        <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label htmlFor={inputId} className="font-ui text-label font-semibold text-fg">{t('loreStudio.test.label')}</label>
                {example && (
                    <Button size="xs" variant="ghost" onClick={() => setLine(example)}>
                        {t('loreStudio.test.useExample')}
                    </Button>
                )}
            </div>
            <Input
                id={inputId}
                value={line}
                autoComplete="off"
                onChange={(event) => setLine(event.target.value)}
                placeholder={t('loreStudio.test.placeholder')}
            />
            <p
                role="status"
                className={cx(
                    'mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-ui text-caption',
                    answer.tone === 'yes' ? 'text-verdant-500' : 'text-parchment-300',
                )}
            >
                {answer.tone === 'wait' && <Loader2 size={13} className="shrink-0 animate-spin" aria-hidden="true" />}
                {answer.tone === 'yes' && <Icon icon={CheckCircle2} size={13} className="shrink-0 text-verdant-500" />}
                {answer.tone === 'no' && <Icon icon={CircleSlash} size={13} className="shrink-0 text-parchment-400" />}
                <span className="min-w-0">{answer.text}</span>
                {failed && api && (
                    <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => {
                            setOutcome(null)
                            setAttempt((value) => value + 1)
                        }}
                    >
                        {t('loreStudio.test.retry')}
                    </Button>
                )}
            </p>
        </div>
    )
}
