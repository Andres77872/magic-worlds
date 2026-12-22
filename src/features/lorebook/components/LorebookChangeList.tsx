/**
 * A lorebook's changes side by side, with the names the studio gives each field.
 * An added or deleted entry shows only what makes it: its type, text and keywords.
 */
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChangeComparison, ChangedValue, type ChangeWords } from '@/ui/components/common/ChangeComparison'
import { ENTRY_TYPE_OPTIONS, INSERTION_POSITION_OPTIONS, SELECTIVE_LOGIC_OPTIONS } from '../lorebookCopy'
import type { LorebookChange } from '../lorebookChanges'

const FIELD_KEYS: Record<string, string> = {
    title: 'lorebookStudio.entryEditor.fields.title.label',
    entryType: 'lorebookStudio.entryEditor.fields.type.label',
    content: 'lorebookStudio.entryEditor.fields.content.label',
    keys: 'lorebookStudio.entryEditor.activation.primaryKeys.label',
    secondaryKeys: 'lorebookStudio.entryEditor.activation.secondaryKeys.label',
    selectiveLogic: 'lorebookStudio.entryEditor.activation.secondaryLogic.label',
    regex: 'lorebookStudio.entryEditor.switches.regex.label',
    matchWholeWords: 'lorebookStudio.entryEditor.switches.wholeWords.label',
    caseSensitive: 'lorebookStudio.entryEditor.switches.caseSensitive.label',
    insertionPosition: 'lorebookStudio.entryEditor.placement.position.label',
    insertionOrder: 'lorebookStudio.entryEditor.placement.insertionOrder.label',
    priority: 'lorebookStudio.entryEditor.placement.priority.label',
    resources: 'copilot.lorebook.resources',
}

/** What an entry is, for one that is new or gone. The rest keeps the studio's defaults. */
const ENTRY_ESSENTIALS = ['entryType', 'content', 'keys', 'secondaryKeys'] as const

export function lorebookWords(t: TFunction): ChangeWords & { field: (key: string) => string } {
    const options: Record<string, readonly { value: string; labelKey: string }[]> = {
        entryType: ENTRY_TYPE_OPTIONS,
        selectiveLogic: SELECTIVE_LOGIC_OPTIONS,
        insertionPosition: INSERTION_POSITION_OPTIONS,
    }
    return {
        field: (key) => {
            const name = key.replace(/^settings\./, '')
            return t(key === name && FIELD_KEYS[name] ? FIELD_KEYS[name] : `assistantChat.review.${name}`, { defaultValue: name })
        },
        option: (key, value) => {
            const option = options[key]?.find((item) => item.value === value)
            return option && t(option.labelKey)
        },
    }
}

function essentials(entry: unknown): unknown {
    if (typeof entry !== 'object' || entry === null) return entry
    const fields = entry as Record<string, unknown>
    return Object.fromEntries(ENTRY_ESSENTIALS.filter((key) => key in fields).map((key) => [key, fields[key]]))
}

interface LorebookChangeListProps {
    changes: readonly LorebookChange[]
    titles?: { before: string; after: string }
    /** Something above already names the one entry they are all about: each row says only its field. */
    entryNamed?: boolean
    /** A control for one change, under its name. */
    detail?: (change: LorebookChange, index: number) => ReactNode
}

export function LorebookChangeList({ changes, titles, entryNamed = false, detail }: LorebookChangeListProps) {
    const { t } = useTranslation()
    const words = lorebookWords(t)
    return (
        <ChangeComparison
            titles={titles}
            changes={changes.map((change, index) => {
                const missing = (key: 'absent' | 'removed') => <ChangedValue value={null} empty={t(`copilot.changes.${key}`)} />
                const whole = change.op === 'add' || change.op === 'delete'
                const fieldOnly = !change.op || (entryNamed && change.op === 'update')
                return {
                    id: `${index}`,
                    label: fieldOnly ? words.field(change.field ?? '') : change.title || t('copilot.lorebook.untitled'),
                    detail: (
                        <>
                            {!fieldOnly && (
                                <p className="mt-0.5 font-ui text-caption text-parchment-300">
                                    {change.op === 'update' ? words.field(change.field ?? '') : t(`copilot.lorebook.${change.op}`)}
                                </p>
                            )}
                            {detail?.(change, index)}
                        </>
                    ),
                    before: change.op === 'add' ? missing('absent')
                        : <ChangedValue value={whole ? essentials(change.before) : change.before} field={change.field} words={words} />,
                    after: change.op === 'delete' ? missing('removed')
                        : <ChangedValue value={whole ? essentials(change.after) : change.after} field={change.field} words={words} />,
                }
            })}
        />
    )
}
