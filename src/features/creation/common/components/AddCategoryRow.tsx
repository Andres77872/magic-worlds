/**
 * The last row of a creator's category list: start a category of the author's
 * own, or bring back a recommended one they hid. A dashed row that opens a
 * small menu: names to start from, the hidden rows, and a name of the author's.
 */
import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button, Icon, Input, Popover, cx } from '@/ui/primitives'

export interface HiddenCategory {
    id: string
    title: string
}

export interface AddCategoryRowProps {
    /** Anchor id of the row. Its button takes the focus when a row above it goes away. */
    id: string
    /** Recommended categories the author hid, offered back. */
    hidden: HiddenCategory[]
    onShow: (id: string) => void
    /** Called with a name that passed `nameProblem`. */
    onCreate: (name: string) => void
    /** Why a name cannot be used: categories are saved by name, so a repeated name joins two of them. */
    nameProblem: (name: string) => string | undefined
    /** Names offered as a start. The one picked becomes the category's name. */
    suggestions?: string[]
    /** A read-only card takes no new category. The hidden ones can still be shown. */
    readOnly?: boolean
}

const CAPTION = 'px-3 pb-1 pt-2 font-ui text-eyebrow font-semibold uppercase text-parchment-400'
const ITEM = 'flex w-full flex-col items-start rounded-sm px-3 py-2 text-left font-ui text-label font-medium text-parchment-100 transition-colors hover:bg-parchment-50/5 disabled:pointer-events-none disabled:opacity-50'

export function AddCategoryRow({ id, hidden, onShow, onCreate, nameProblem, suggestions = [], readOnly = false }: AddCategoryRowProps) {
    const { t } = useTranslation()
    const nameId = useId()
    const problemId = useId()
    const countId = useId()
    const anchor = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(false)
    const [name, setName] = useState('')

    const wanted = name.trim()
    const problem = wanted ? nameProblem(wanted) : undefined
    const offered = readOnly ? [] : suggestions.filter((suggestion) => !nameProblem(suggestion))

    const create = (categoryName: string) => {
        setName('')
        setOpen(false)
        onCreate(categoryName)
    }
    // Enter belongs to this small form, not to the card's: it must not save the card.
    const onNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (wanted && !problem) create(wanted)
    }

    return (
        <div id={id} className="min-w-0">
            <button
                ref={anchor}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                // The button is named «Add category»; how many rows are hidden is said after it.
                aria-describedby={hidden.length > 0 ? countId : undefined}
                onClick={() => setOpen((isOpen) => !isOpen)}
                className={cx(
                    'flex w-full items-center gap-2.5 rounded-md border border-dashed px-3 py-2.5 text-left font-ui text-label font-semibold transition-colors hover:border-ember-500/40 hover:bg-parchment-50/5 hover:text-parchment-50',
                    open ? 'border-ember-500/40 bg-parchment-50/5 text-parchment-50' : 'border-line-strong text-parchment-200',
                )}
            >
                <Icon icon={Plus} size={16} className="shrink-0 text-ember-400" />
                <span className="min-w-0">{t('creation.common.categories.add')}</span>
                {hidden.length > 0 && (
                    <span id={countId} aria-hidden="true" className="ml-auto pl-2 font-mono text-caption font-normal text-parchment-300">
                        {t('creatorAids.rows.hidden', { count: hidden.length })}
                    </span>
                )}
            </button>
            <Popover
                open={open}
                onClose={() => setOpen(false)}
                anchorRef={anchor}
                label={t('creation.common.categories.add')}
                width={320}
                contentKey={`${hidden.length}|${offered.length}|${problem ?? ''}`}
            >
                <div className="flex min-h-0 flex-col overflow-y-auto py-1.5">
                    {offered.length > 0 && (
                        <>
                            <p className={CAPTION}>{t('creation.common.categories.suggested')}</p>
                            {offered.map((suggestion) => (
                                <button key={suggestion} type="button" className={ITEM} onClick={() => create(suggestion)}>
                                    {suggestion}
                                </button>
                            ))}
                            <div className="mx-3 my-1.5 h-px bg-line-faint" />
                        </>
                    )}
                    {hidden.length > 0 && (
                        <>
                            <p className={CAPTION}>{t('creation.common.categories.hiddenHeading')}</p>
                            {hidden.map((row) => (
                                <button
                                    key={row.id}
                                    type="button"
                                    className={ITEM}
                                    aria-label={t('creation.common.categories.showNamed', { name: row.title })}
                                    onClick={() => {
                                        setOpen(false)
                                        onShow(row.id)
                                    }}
                                >
                                    {row.title}
                                    <span className="font-ui text-caption font-normal text-parchment-300">{t('creation.common.categories.show')}</span>
                                </button>
                            ))}
                            <div className="mx-3 my-1.5 h-px bg-line-faint" />
                        </>
                    )}
                    <div className="flex flex-col gap-1.5 px-3 py-1.5">
                        <label htmlFor={nameId} className="sr-only">{t('creation.common.categories.newName')}</label>
                        <div className="flex gap-2">
                            <Input
                                id={nameId}
                                controlSize="sm"
                                className="min-w-0 flex-1"
                                value={name}
                                disabled={readOnly}
                                aria-invalid={Boolean(problem) || undefined}
                                aria-describedby={problem ? problemId : undefined}
                                onChange={(event) => setName(event.target.value)}
                                onKeyDown={onNameKeyDown}
                                placeholder={t('creation.common.categories.newName')}
                            />
                            <Button variant="secondary" size="sm" disabled={readOnly || !wanted || Boolean(problem)} onClick={() => create(wanted)}>
                                {t('creation.common.categories.create')}
                            </Button>
                        </div>
                        {problem && (
                            <p id={problemId} className="m-0 font-ui text-caption text-blood-500">
                                {problem} {t('creation.common.categories.useAnother')}
                            </p>
                        )}
                        <p className="m-0 font-ui text-caption text-parchment-300">{t('creatorAids.rows.addHint')}</p>
                    </div>
                </div>
            </Popover>
        </div>
    )
}
