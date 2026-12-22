/**
 * The editor of one lorebook entry, in two layers. What every entry needs is always on screen: its title, type
 * and switch on one line, the text the AI receives and the keywords that activate it. The conditions, the matching
 * rules and the placement sit in a folded row that says in one line what it holds.
 *
 * A notice about the entry shows under the field it is about, with the fix when there is one. Between the
 * keywords and the folded row, a line from the chat tells whether this entry would activate on it; that test
 * reads and never writes, so it stays usable when the workspace is read-only.
 *
 * The copilot writes the text of an empty entry and shortens one that is there. A shorter version waits in the
 * text's place until the author takes it or not.
 */
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Copy, Plus, ScrollText, XCircle } from 'lucide-react'
import type { Lorebook, LorebookEntry, LorebookEntryType, LorebookInsertionPosition, LorebookIssue, LorebookSelectiveLogic } from '@/shared'
import type { CardOption } from '@/ui/components'
import { Button, Chip, Disclosure, Icon, Input, Select, Switch, Textarea, cx, type SelectOption } from '@/ui/primitives'
import { TriggersField } from '@/features/creation/common/components'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { WorkspaceMenu } from '@/features/creation/common/components/WorkspaceBar'
import { CopilotButton, PendingBlock, TextDiff, UndoLink, WrittenMark } from '@/features/creation/common/copilot/copilotParts'
import { EntryActivationTest } from './EntryActivationTest'
import type { EntryCopilot } from '../copilot/useLoreCopilot'
import { noticeSlot, type EntrySections, type NoticeSlot } from '../entryNotices'
import { suggestKeysFromTitle } from '../keySuggestions'
import { shownTokens } from '../lorebookTransforms'
import { ENTRY_TYPE_OPTIONS, INSERTION_POSITION_OPTIONS, SELECTIVE_LOGIC_OPTIONS } from '../lorebookCopy'

interface LoreEntryEditorProps {
    entry?: LorebookEntry
    onChange: (entry: LorebookEntry) => void
    inherited?: boolean
    onInherit?: (value: boolean) => void
    triggerInput?: { keys: string; secondaryKeys: string; change: (field: 'keys' | 'secondaryKeys', value: string) => void }
    onDelete?: (entryId: string) => void
    onDuplicate?: (entryId: string) => void
    /** The book the entry belongs to, to test a line from the chat against this entry. */
    test?: { book: Lorebook; workspaceId?: string | null }
    /** Archived workspace: the fields are disabled; the test still runs. */
    readOnly?: boolean
    /** The notices about this entry. Each one shows beside the field it is about. */
    issues?: readonly LorebookIssue[]
    /** Which folded rows are open. The owner keeps it when the rows should stay as they are from one entry to the next. */
    sections?: EntrySections
    onSections?: (sections: EntrySections) => void
    /** The copilot in this entry's text. */
    copilot?: EntryCopilot
    /** The id of the text box, for whoever takes the author to it. */
    textId?: string
}

const CLOSED: EntrySections = { options: false, experts: false }

export function LoreEntryEditor({
    entry, onChange, onDelete, onDuplicate, test, readOnly = false, triggerInput, inherited, onInherit, issues = [], sections, onSections,
    copilot, textId,
}: LoreEntryEditorProps) {
    const { t } = useTranslation()
    const id = useId()
    const contentId = textId ?? `${id}-content`
    const keysId = `${id}-keys`
    const [ownSections, setOwnSections] = useState(CLOSED)
    const open = sections ?? ownSections
    const setOpen = (changes: Partial<EntrySections>) => {
        const next = { ...open, ...changes }
        if (!sections) setOwnSections(next)
        onSections?.(next)
    }
    const entryTypeOptions = useMemo<SelectOption[]>(
        () => ENTRY_TYPE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
        [t],
    )
    const selectiveLogicOptions = useMemo<SelectOption[]>(
        () =>
            SELECTIVE_LOGIC_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
                description: option.description ? t(option.description) : undefined,
            })),
        [t],
    )
    const insertionPositionOptions = useMemo<SelectOption[]>(
        () =>
            INSERTION_POSITION_OPTIONS.map((option) => ({
                value: option.value,
                label: t(option.labelKey),
                description: option.description ? t(option.description) : undefined,
            })),
        [t],
    )

    if (!entry) {
        return (
            <div className="flex min-h-64 flex-col items-center justify-center px-4 py-8 text-center">
                <Icon icon={ScrollText} size={28} className="text-arcane-300" />
                <p className="mt-3 font-display text-h3 font-semibold text-parchment-50">{t('lorebookStudio.entryEditor.empty.title')}</p>
                <p className="mt-1 max-w-[34ch] font-ui text-label text-parchment-300">
                    {t('lorebookStudio.entryEditor.empty.description')}
                </p>
            </div>
        )
    }

    const patch = (changes: Partial<LorebookEntry>) => onChange({ ...entry, ...changes })
    // An entry nobody has written in yet states what it still needs as plain hints, not as alarms.
    const untouched = !entry.title.trim() && !entry.content.trim() && entry.keys.length === 0
    const notices = (slot: NoticeSlot) => issues.filter((issue) => noticeSlot(issue, entry) === slot)
    const shortKeys = new Set(issues.flatMap((issue) => issue.code === 'entry_key_short' && issue.messageParams?.key ? [issue.messageParams.key] : []))
    // A keyword with a notice is taken out, or taken out and put back in the box to be rewritten.
    const keyFix = (issue: LorebookIssue) => {
        const key = issue.messageParams?.key
        if (key === undefined || !entry.keys.includes(key)) return undefined
        const without = entry.keys.filter((candidate) => candidate !== key)
        return (
            <span className="flex shrink-0 flex-wrap gap-1.5">
                <Button size="xs" variant="secondary" aria-label={t('loreStudio.editor.removeKeyNamed', { key })} onClick={() => patch({ keys: without })}>
                    {t('loreStudio.editor.removeKey')}
                </Button>
                {triggerInput && (
                    <Button
                        size="xs"
                        variant="ghost"
                        aria-label={t('loreStudio.editor.editKeyNamed', { key })}
                        onClick={() => {
                            patch({ keys: without })
                            triggerInput.change('keys', key)
                            requestAnimationFrame(() => document.getElementById(keysId)?.focus())
                        }}
                    >
                        {t('loreStudio.editor.editKey')}
                    </Button>
                )}
            </span>
        )
    }
    const noticeList = (slot: NoticeSlot, fix?: (issue: LorebookIssue) => ReactNode) =>
        notices(slot).map((issue, index) => (
            <Notice key={`${issue.code}-${index}`} issue={issue} quiet={untouched} fix={fix?.(issue)} />
        ))

    const suggested = entry.regex ? [] : suggestKeysFromTitle(entry.title, entry.keys)
    const usesExtraWords = entry.selectiveLogic.includes('_')
    const showExtraWords = usesExtraWords || entry.secondaryKeys.length > 0 || Boolean(triggerInput?.secondaryKeys)
    const logicLabel = selectiveLogicOptions.find((option) => option.value === entry.selectiveLogic)?.label
    const optionsSummary = [
        logicLabel,
        entry.regex
            ? t('loreStudio.editor.summary.regex')
            : t(entry.matchWholeWords ? 'loreStudio.editor.summary.wholeWords' : 'loreStudio.editor.summary.partialWords'),
        !entry.regex && entry.caseSensitive && t('loreStudio.editor.summary.caseSensitive'),
        entry.tokenBudget != null && t('loreStudio.editor.summary.cap', { count: entry.tokenBudget }),
    ].filter(Boolean).join(' · ')
    // A folded row never hides a notice: closed, it says so in place of its summary.
    const foldedNotice = (slots: NoticeSlot[]) => {
        const first = slots.flatMap(notices)[0]
        return first && <Notice issue={first} quiet={untouched} inline />
    }
    const contentLabel = t('lorebookStudio.entryEditor.fields.content.label')
    const waiting = copilot?.waiting
    /** The version that waits goes away under the focus, which returns to the text. */
    const settle = (act: () => void) => () => {
        act()
        requestAnimationFrame(() => document.getElementById(contentId)?.focus())
    }
    const pending = copilot && waiting && (
        <PendingBlock id={waiting.asked ? contentId : undefined} readOnly={readOnly} busy={copilot.disabled}
            onAccept={settle(waiting.onAccept)} onDiscard={settle(waiting.onDiscard)}>
            <TextDiff before={entry.content} after={waiting.after} />
            <p className="mt-2 font-mono text-caption text-parchment-300">
                {t('copilot.lorebook.tokens', { before: shownTokens(entry.content), after: shownTokens(waiting.after) })}
            </p>
        </PendingBlock>
    )
    const filled = Boolean(entry.content.trim())
    const menu: CardOption[] = []
    if (onDuplicate) menu.push({ type: 'custom', icon: <Icon icon={Copy} size={15} />, label: t('loreStudio.editor.duplicate'), onClick: () => onDuplicate(entry.id) })
    if (onDelete) menu.push({ type: 'delete', label: t('loreStudio.editor.remove'), onClick: () => onDelete(entry.id) })

    return (
        <section aria-label={entry.title || t('lorebookStudio.entryEditor.untitled')} className="flex min-w-0 flex-col gap-5">
            <ReadOnlyFieldset disabled={readOnly} className="flex flex-col gap-5">
                {noticeList('other')}

                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <Input
                            aria-label={t('lorebookStudio.entryEditor.fields.title.label')}
                            placeholder={t('loreStudio.editor.titleLabel')}
                            value={entry.title}
                            onChange={(event) => patch({ title: event.target.value })}
                            className="min-w-56 flex-1 font-display! text-h3! font-semibold"
                        />
                        <div className="w-40 shrink-0">
                            <Select
                                size="sm"
                                aria-label={t('lorebookStudio.entryEditor.fields.type.label')}
                                options={entryTypeOptions}
                                value={entry.entryType}
                                onChange={(value) => patch({ entryType: value as LorebookEntryType })}
                            />
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-2 font-ui text-label font-medium text-parchment-200">
                            {t('loreStudio.editor.active')}
                            <Switch checked={entry.enabled} onChange={(enabled) => patch({ enabled })} />
                        </label>
                        <WorkspaceMenu size="sm" label={t('loreStudio.editor.more')} options={menu} />
                    </div>
                    {noticeList('title')}
                </div>

                <div>
                    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <label htmlFor={contentId} className="font-ui text-label font-semibold text-fg">
                            {contentLabel}
                        </label>
                        {copilot?.written && <WrittenMark />}
                        <span className="ml-auto flex items-center gap-3">
                            {copilot && !waiting?.asked && <>
                                {copilot.onUndo && <UndoLink field={contentLabel} disabled={copilot.disabled} onClick={copilot.onUndo} />}
                                <CopilotButton
                                    busy={copilot.writing}
                                    disabled={copilot.disabled}
                                    aria-label={t('copilot.field.named', { action: t(filled ? 'copilot.lorebook.shorten' : 'copilot.lorebook.write'), field: contentLabel })}
                                    onClick={filled ? copilot.onShorten : copilot.onWrite}
                                >
                                    {t(filled ? 'copilot.lorebook.shorten' : 'copilot.lorebook.write')}
                                </CopilotButton>
                            </>}
                            <span className="font-mono text-caption text-parchment-300">
                                {t('loreStudio.editor.tokens', { count: shownTokens(entry.content) })}
                            </span>
                        </span>
                    </div>
                    {waiting?.asked ? pending : <>
                        <Textarea
                            id={contentId}
                            rows={4}
                            value={entry.content}
                            onChange={(event) => patch({ content: event.target.value })}
                            placeholder={t('loreStudio.editor.contentPlaceholder')}
                            className="font-narrative!"
                        />
                        {pending && <div className="mt-2">{pending}</div>}
                    </>}
                    {noticeList('content')}
                </div>

                <div>
                    <TriggersField
                        inputId={keysId}
                        values={entry.keys}
                        draftValue={triggerInput?.keys}
                        onDraftChange={value => triggerInput?.change('keys', value)}
                        onChange={(keys) => patch({ keys })}
                        warn={(key) => shortKeys.has(key)}
                        label={t('lorebookStudio.entryEditor.activation.primaryKeys.label')}
                        helper=""
                        placeholder={t('loreStudio.editor.keysPlaceholder')}
                    />
                    {noticeList('keys', keyFix)}
                    {suggested.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="font-ui text-caption text-parchment-400">{t('loreStudio.editor.suggested')}</span>
                            {suggested.map((key) => (
                                <Chip
                                    key={key}
                                    icon={<Icon icon={Plus} size={12} />}
                                    aria-label={t('loreStudio.editor.addKey', { key })}
                                    onClick={() => patch({ keys: [...entry.keys, key] })}
                                >
                                    {key}
                                </Chip>
                            ))}
                        </div>
                    )}
                </div>
            </ReadOnlyFieldset>

            {test && <EntryActivationTest book={test.book} entry={entry} workspaceId={test.workspaceId} />}

            <ReadOnlyFieldset disabled={readOnly}>
                <Disclosure
                    headingLevel={4}
                    title={t('loreStudio.editor.options')}
                    summary={foldedNotice(['secondary', 'experts']) ?? optionsSummary}
                    open={open.options}
                    onOpenChange={(options) => setOpen({ options })}
                >
                    <div className="grid gap-3">
                        <OptionRow label={t('lorebookStudio.entryEditor.activation.secondaryLogic.label')} term={t('loreStudio.editor.terms.logic')}>
                            <Select
                                size="sm"
                                aria-label={t('lorebookStudio.entryEditor.activation.secondaryLogic.label')}
                                options={selectiveLogicOptions}
                                value={entry.selectiveLogic}
                                onChange={(value) => patch({ selectiveLogic: value as LorebookSelectiveLogic })}
                            />
                        </OptionRow>
                        {showExtraWords && (
                            <div>
                                <TriggersField
                                    values={entry.secondaryKeys}
                                    draftValue={triggerInput?.secondaryKeys}
                                    onDraftChange={value => triggerInput?.change('secondaryKeys', value)}
                                    onChange={(secondaryKeys) => patch({ secondaryKeys })}
                                    label={t('lorebookStudio.entryEditor.activation.secondaryKeys.label')}
                                    helper={t(usesExtraWords
                                        ? 'lorebookStudio.entryEditor.activation.secondaryKeys.helper'
                                        : 'loreStudio.editor.extraWordsIdle')}
                                    placeholder={t('loreStudio.editor.keysPlaceholder')}
                                />
                                {noticeList('secondary')}
                            </div>
                        )}
                        <OptionRow label={t('loreStudio.editor.matchingRow')} term={t('loreStudio.editor.terms.matching')}>
                            <div className="flex flex-wrap gap-x-4 gap-y-2">
                                <Check label={t('loreStudio.editor.wholeWords')} checked={entry.matchWholeWords} disabled={inherited}
                                    onChange={(matchWholeWords) => patch({ matchWholeWords })} />
                                <Check label={t('loreStudio.editor.caseSensitive')} checked={entry.caseSensitive} disabled={inherited}
                                    onChange={(caseSensitive) => patch({ caseSensitive })} />
                                {onInherit && <Check label={t('loreStudio.editor.inherit')} checked={Boolean(inherited)} onChange={onInherit} />}
                            </div>
                        </OptionRow>

                        <Disclosure
                            headingLevel={4}
                            title={t('loreStudio.editor.experts')}
                            summary={foldedNotice(['experts']) ?? t('loreStudio.editor.expertsSummary')}
                            open={open.experts}
                            onOpenChange={(experts) => setOpen({ experts })}
                        >
                            <div className="grid gap-3">
                                <OptionRow label={t('loreStudio.editor.regexLabel')} term={t('loreStudio.editor.terms.regex')}>
                                    <Switch checked={entry.regex} onChange={(regex) => patch({ regex })} aria-label={t('loreStudio.editor.regexLabel')} />
                                </OptionRow>
                                <OptionRow label={t('lorebookStudio.entryEditor.activation.tokenCap.label')} term={t('loreStudio.editor.terms.cap')}>
                                    <Input
                                        controlSize="sm"
                                        type="number"
                                        min={1} max={2_147_483_647}
                                        aria-label={t('lorebookStudio.entryEditor.activation.tokenCap.label')}
                                        value={entry.tokenBudget ?? ''}
                                        onChange={(event) => patch({ tokenBudget: event.target.value ? Number(event.target.value) : null })}
                                        placeholder={t('lorebookStudio.entryEditor.activation.tokenCap.placeholder')}
                                        className="max-w-36"
                                    />
                                </OptionRow>
                                <OptionRow label={t('lorebookStudio.entryEditor.placement.position.label')} term={t('loreStudio.editor.terms.position')}>
                                    <Select
                                        size="sm"
                                        aria-label={t('lorebookStudio.entryEditor.placement.position.label')}
                                        options={insertionPositionOptions}
                                        value={entry.insertionPosition}
                                        onChange={(value) => patch({ insertionPosition: value as LorebookInsertionPosition })}
                                    />
                                </OptionRow>
                                <OptionRow label={t('loreStudio.editor.orderLabel')} term={t('loreStudio.editor.terms.order')}>
                                    <div className="flex gap-2">
                                        <Input controlSize="sm" type="number" className="max-w-24"
                                            aria-label={t('lorebookStudio.entryEditor.placement.insertionOrder.label')}
                                            value={entry.insertionOrder} onChange={(event) => patch({ insertionOrder: Number(event.target.value) })} />
                                        <Input controlSize="sm" type="number" className="max-w-24"
                                            aria-label={t('lorebookStudio.entryEditor.placement.priority.label')}
                                            value={entry.priority} onChange={(event) => patch({ priority: Number(event.target.value) })} />
                                    </div>
                                </OptionRow>
                                {noticeList('experts')}
                            </div>
                        </Disclosure>
                    </div>
                </Disclosure>
            </ReadOnlyFieldset>
        </section>
    )
}

/** One option of the folded rows: what it does in words, its usual name under it, the control on the right. */
function OptionRow({ label, term, children }: { label: string; term: string; children: ReactNode }) {
    return (
        <div className="grid items-center gap-x-3.5 gap-y-1.5 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
            <div className="font-ui text-label text-parchment-200">
                {label}
                <span className="mt-0.5 block font-mono text-meta text-parchment-400">{term}</span>
            </div>
            <div className="min-w-0">{children}</div>
        </div>
    )
}

function Check({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
    return (
        <label className={cx('inline-flex items-center gap-2 font-ui text-label text-parchment-100', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
            <input type="checkbox" className="size-4 shrink-0 accent-ember-500" checked={checked} disabled={disabled}
                onChange={(event) => onChange(event.target.checked)} />
            {label}
        </label>
    )
}

/** Issue codes with their own sentence under `lorebookStudio.issues.message.*`. */
const WORDED = new Set([
    'entry_title', 'entry_content_required', 'entry_long', 'entry_keys_missing', 'entry_key_short', 'duplicate_key',
    'entry_regex_invalid', 'secondary_needed', 'entry_number', 'entry_token_budget_invalid',
])

/**
 * A notice under the field it is about: a tinted line with the fix beside it. An entry nobody has written in yet
 * gets it as a plain hint; a folded row shows it inline, in place of its summary.
 */
function Notice({ issue, quiet, fix, inline = false }: { issue: LorebookIssue; quiet: boolean; fix?: ReactNode; inline?: boolean }) {
    const { t } = useTranslation()
    const error = issue.severity === 'error'
    const text = WORDED.has(issue.code) ? t(`lorebookStudio.issues.message.${issue.code}`, { ...issue.messageParams }) : issue.message
    if (inline || quiet) {
        const Tag = inline ? 'span' : 'p'
        return (
            <Tag className={cx(
                'items-center gap-x-2 gap-y-1 font-ui text-caption',
                inline ? 'inline-flex' : 'mt-1.5 flex flex-wrap',
                quiet ? 'text-parchment-300' : error ? 'text-blood-300' : 'text-amber-500',
            )}>
                {!quiet && <Icon icon={error ? XCircle : AlertTriangle} size={13} className="shrink-0" />}
                <span className="min-w-0">{text}</span>
                {fix}
            </Tag>
        )
    }
    return (
        <p className={cx(
            'mt-2 flex flex-wrap items-start gap-x-2.5 gap-y-1.5 rounded-sm border px-2.5 py-2 font-ui text-label text-parchment-100',
            error ? 'border-blood-500/30 bg-blood-500/10' : 'border-amber-500/30 bg-amber-500/10',
        )}>
            <Icon icon={error ? XCircle : AlertTriangle} size={16} className={cx('mt-px shrink-0', error ? 'text-blood-300' : 'text-amber-500')} />
            <span className="min-w-48 flex-1">{text}</span>
            {fix}
        </p>
    )
}
