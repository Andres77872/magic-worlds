/**
 * What a change turns into what, one field per row: its name, what it said
 * before and what it says now. One look for every place that shows a change
 * before or after it lands: a copilot's turn, a lorebook proposal, two copies
 * of a draft and the change a connected app is waiting on.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cx } from '@/ui/primitives'

export interface ComparedChange {
    id: string
    label: ReactNode
    /** Under the name: what this change is about, or a control for it. */
    detail?: ReactNode
    /** Left out when there is nothing to compare with, as in a card that does not exist yet. */
    before?: ReactNode
    after: ReactNode
}

interface ChangeComparisonProps {
    changes: ComparedChange[]
    /** What the two columns are when they are not one text before and after a change, such as two copies of a draft. */
    titles?: { before: string; after: string }
    className?: string
}

const CAP = 'mb-1 block font-ui text-meta font-semibold uppercase tracking-[0.14em] text-parchment-400'
const TEXT = 'font-narrative text-body wrap-anywhere'

export function ChangeComparison({ changes, titles, className }: ChangeComparisonProps) {
    const { t } = useTranslation()
    return (
        <ul className={cx('@container flex flex-col gap-2.5', className)}>
            {changes.map((change) => (
                <li
                    key={change.id}
                    className={cx(
                        'grid gap-x-3 gap-y-2.5 rounded-md border border-line-faint bg-ink-800/70 p-3',
                        change.before === undefined ? '@lg:grid-cols-[8.75rem_minmax(0,1fr)]' : '@lg:grid-cols-[8.75rem_minmax(0,1fr)_minmax(0,1fr)]',
                    )}
                >
                    <div className="min-w-0">
                        <p className="font-ui text-label font-semibold text-parchment-100 wrap-anywhere">{change.label}</p>
                        {change.detail}
                    </div>
                    {change.before === undefined ? (
                        <div className={cx(TEXT, 'min-w-0 text-parchment-100')}>{change.after}</div>
                    ) : (
                        <>
                            <div className="min-w-0">
                                <span className={CAP}>{titles?.before ?? t('copilot.changes.before')}</span>
                                <div className={cx(TEXT, 'text-parchment-200')}>{change.before}</div>
                            </div>
                            <div className="min-w-0">
                                <span className={CAP}>{titles?.after ?? t('copilot.changes.after')}</span>
                                <div className={cx(TEXT, titles ? 'text-parchment-200' : 'text-verdant-500')}>{change.after}</div>
                            </div>
                        </>
                    )}
                </li>
            ))}
        </ul>
    )
}

/** The words a comparison needs for data it does not know: field names and the names of closed options. */
export interface ChangeWords {
    field?: (key: string) => string
    option?: (key: string, value: string) => string | undefined
}

interface ChangedValueProps {
    value: unknown
    /** The field the value belongs to, to name its options. */
    field?: string
    words?: ChangeWords
    /** What stands for a value that is not there. Defaults to «Empty». */
    empty?: ReactNode
}

/** Authored data as a reader sees it: text as text, lists as lists, nothing as «Empty». Never JSON. */
export function ChangedValue({ value, field = '', words, empty }: ChangedValueProps) {
    const { t } = useTranslation()
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)) {
        return <em className="text-parchment-400">{empty ?? t('copilot.changes.empty')}</em>
    }
    if (typeof value === 'boolean') return <>{t(value ? 'copilot.changes.yes' : 'copilot.changes.no')}</>
    if (Array.isArray(value)) {
        if (value.every((item) => typeof item !== 'object')) return <>{value.join(' · ')}</>
        return (
            <ul className="flex flex-col gap-2">
                {value.map((item, index) => (
                    <li key={index}>
                        <ChangedValue value={item} words={words} />
                    </li>
                ))}
            </ul>
        )
    }
    if (typeof value === 'object') {
        return (
            <dl className="flex flex-col gap-1.5">
                {Object.entries(value)
                    .filter(([, item]) => item !== null && item !== undefined && item !== '' && !(Array.isArray(item) && item.length === 0))
                    .map(([key, item]) => (
                        <div key={key}>
                            <dt className="font-ui text-caption text-parchment-400">{words?.field?.(key) ?? key}</dt>
                            <dd>
                                <ChangedValue value={item} field={key} words={words} />
                            </dd>
                        </div>
                    ))}
            </dl>
        )
    }
    return <span className="whitespace-pre-wrap">{words?.option?.(field, String(value)) ?? String(value)}</span>
}
