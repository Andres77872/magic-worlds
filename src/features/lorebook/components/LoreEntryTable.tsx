/**
 * The entries of a lorebook as a list to pick from, grouped by type, one line each: whether the entry is active,
 * its title, whether it has something to fix and what its text weighs.
 *
 * New adds a blank entry, several from a pasted text or the ones the copilot proposes. The checklist button turns
 * the rows into a checklist to turn several entries on or off, or delete them, at once.
 */
import { useId, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, CheckSquare, ChevronDown, FilePlus2, IdCard, ListPlus, Plus, ScrollText, Sparkles, Trash2 } from 'lucide-react'
import type { LorebookEntry } from '@/shared'
import { CardActionMenu, type CardMenuAnchor } from '@/ui/components'
import { Button, Chip, Icon, IconButton, Input, cx } from '@/ui/primitives'
import { shownTokens } from '../lorebookTransforms'
import { ENTRY_TYPE_OPTIONS, entryTypeLabelKey } from '../lorebookCopy'

interface LoreEntryTableProps {
    entries: LorebookEntry[]
    flagged?: string[]
    selectedId?: string
    onSelect: (entry: LorebookEntry) => void
    onAdd: () => void
    /** Opens the dialog that makes several entries from a pasted text. */
    onAddFromText?: () => void
    /** Asks the copilot to propose entries. */
    onAskCopilot?: () => void
    /** Asks the copilot to propose entries from what a card says. */
    onFromCard?: () => void
    /** Turns several entries on or off at once. */
    onSetEnabled?: (entryIds: string[], enabled: boolean) => void
    /** Asks to delete several entries at once. */
    onDeleteMany?: (entryIds: string[]) => void
    /** Archived workspace: entries stay selectable for reading; add and delete are disabled. */
    readOnly?: boolean
    className?: string
}

// The width the New menu opens with, so it lines up under the right edge of its button.
const MENU_WIDTH = 216

export function LoreEntryTable({
    entries, flagged = [], selectedId, onSelect, onAdd, onAddFromText, onAskCopilot, onFromCard, onSetEnabled, onDeleteMany, readOnly = false, className,
}: LoreEntryTableProps) {
    const { t } = useTranslation()
    const [q, setQuery] = useState('')
    const [onlyIssues, setOnlyIssues] = useState(false)
    const [menu, setMenu] = useState<CardMenuAnchor | null>(null)
    // Button doesn't take a ref: anchor on its wrapper and return focus to the button inside.
    const menuWrapper = useRef<HTMLDivElement>(null)
    const menuButton = useRef<HTMLButtonElement | null>(null)
    const menuId = useId()
    const [selecting, setSelecting] = useState(false)
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
    // An entry deleted meanwhile is no longer picked.
    const pickedIds = entries.filter((entry) => picked.has(entry.id)).map((entry) => entry.id)
    const canSelect = !readOnly && Boolean(onSetEnabled || onDeleteMany) && entries.length > 0
    // With nothing left to pick (the last entries deleted), the list goes back to how it was.
    if (selecting && !canSelect) {
        setSelecting(false)
        setPicked(new Set())
    }
    const choosing = selecting && canSelect

    const needle = q.trim().toLocaleLowerCase()
    const visible = entries.filter(row => (!onlyIssues || flagged.includes(row.id))
        && [row.title, row.content, ...row.keys, ...row.secondaryKeys, t(entryTypeLabelKey(row.entryType))]
            .some(value => value.toLocaleLowerCase().includes(needle)))
    const groups = ENTRY_TYPE_OPTIONS
        .map(({ value }) => ({ type: value, rows: visible.filter((entry) => entry.entryType === value) }))
        .filter((group) => group.rows.length > 0)
    const pick = (entryId: string, value: boolean) =>
        setPicked(value ? new Set([...picked, entryId]) : new Set([...picked].filter((id) => id !== entryId)))
    const stopSelecting = () => {
        setSelecting(false)
        setPicked(new Set())
    }
    const openMenu = () => {
        if (menu) {
            setMenu(null)
            return
        }
        menuButton.current = menuWrapper.current?.querySelector('button') ?? null
        const rect = menuButton.current?.getBoundingClientRect()
        if (rect) setMenu({ top: rect.bottom + 8, left: Math.max(8, rect.right - MENU_WIDTH) })
    }
    const choose = (action: () => void) => () => {
        setMenu(null)
        action()
    }

    return (
        <section aria-label={t('lorebookStudio.entryTable.heading')} className={cx('flex min-w-0 flex-col', className)}>
            <div className="flex shrink-0 flex-col gap-2 px-3.5 pb-2 pt-3">
                {choosing ? (<>
                    <div className="flex flex-wrap items-center gap-2">
                        <p role="status" className="min-w-0 flex-1 font-ui text-label font-semibold text-parchment-50">
                            {t('loreStudio.list.selected', { count: pickedIds.length })}
                        </p>
                        <Button size="xs" variant="ghost" onClick={() => setPicked(new Set(visible.map((entry) => entry.id)))}>
                            {t('loreStudio.list.selectAll')}
                        </Button>
                        <Button size="xs" variant="secondary" onClick={stopSelecting}>{t('loreStudio.list.done')}</Button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {onSetEnabled && <>
                            <Button size="xs" variant="secondary" disabled={!pickedIds.length} onClick={() => onSetEnabled(pickedIds, true)}>
                                {t('loreStudio.list.turnOn')}
                            </Button>
                            <Button size="xs" variant="secondary" disabled={!pickedIds.length} onClick={() => onSetEnabled(pickedIds, false)}>
                                {t('loreStudio.list.turnOff')}
                            </Button>
                        </>}
                        {onDeleteMany && (
                            <Button size="xs" variant="danger-ghost" iconLeft={<Icon icon={Trash2} size={13} />} disabled={!pickedIds.length}
                                onClick={() => onDeleteMany(pickedIds)}>
                                {t('loreStudio.list.remove')}
                            </Button>
                        )}
                    </div>
                </>) : (
                    <div className="flex items-center gap-1.5">
                        <p className="min-w-0 flex-1 truncate font-ui text-label font-semibold text-parchment-50">
                            {t('lorebookStudio.shell.summary.entries', { count: entries.length })}
                        </p>
                        {canSelect && (
                            <IconButton size="sm" label={t('loreStudio.list.select')} onClick={() => setSelecting(true)}>
                                <Icon icon={CheckSquare} size={15} />
                            </IconButton>
                        )}
                        {onAddFromText ? (
                            <div ref={menuWrapper} className="relative">
                                <Button
                                    size="xs"
                                    variant="secondary"
                                    iconLeft={<Icon icon={Plus} size={14} />}
                                    iconRight={<Icon icon={ChevronDown} size={12} />}
                                    aria-haspopup="menu"
                                    aria-expanded={Boolean(menu)}
                                    aria-controls={menuId}
                                    id={`${menuId}-trigger`}
                                    onClick={openMenu}
                                    disabled={readOnly}
                                >
                                    {t('loreStudio.list.new')}
                                </Button>
                                <CardActionMenu
                                    open={Boolean(menu)}
                                    anchor={menu}
                                    menuId={menuId}
                                    labelledBy={`${menuId}-trigger`}
                                    menuTestId="lore-entry-new-menu"
                                    optionTestIdPrefix="lore-entry-new"
                                    excludeRefs={[menuWrapper as RefObject<HTMLElement>]}
                                    returnFocusRef={menuButton as RefObject<HTMLElement>}
                                    onClose={() => setMenu(null)}
                                    options={[
                                        { type: 'custom', icon: <Icon icon={FilePlus2} size={15} />, label: t('loreStudio.list.blank'), onClick: choose(onAdd) },
                                        {
                                            type: 'custom', icon: <Icon icon={ListPlus} size={15} />, label: t('loreStudio.list.fromText'),
                                            description: t('loreStudio.list.fromTextHint'), onClick: choose(onAddFromText),
                                        },
                                        ...(onAskCopilot ? [{
                                            type: 'custom' as const, icon: <Icon icon={Sparkles} size={15} />, label: t('copilot.lorebook.menu.ask'),
                                            description: t('copilot.lorebook.menu.askHint'), onClick: choose(onAskCopilot),
                                        }] : []),
                                        ...(onFromCard ? [{
                                            type: 'custom' as const, icon: <Icon icon={IdCard} size={15} />, label: t('copilot.lorebook.menu.card'),
                                            description: t('copilot.lorebook.menu.cardHint'), onClick: choose(onFromCard),
                                        }] : []),
                                    ]}
                                />
                            </div>
                        ) : (
                            <Button size="xs" variant="secondary" iconLeft={<Icon icon={Plus} size={14} />} onClick={onAdd} disabled={readOnly}>
                                {t('loreStudio.list.blank')}
                            </Button>
                        )}
                    </div>
                )}
                {entries.length > 0 && <>
                    <Input type="search" controlSize="sm" aria-label={t('loreStudio.list.search')} placeholder={t('loreStudio.list.searchPlaceholder')}
                        value={q} onChange={e => setQuery(e.target.value)} />
                    <div>
                        <Chip active={onlyIssues} aria-pressed={onlyIssues} onClick={() => setOnlyIssues(!onlyIssues)}>
                            {t('loreStudio.list.onlyIssues')}
                        </Chip>
                    </div>
                </>}
            </div>
            <div className="px-2 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {entries.length === 0 ? (
                    <div className="px-1.5 pt-1">
                        <button
                            type="button"
                            onClick={onAdd}
                            disabled={readOnly}
                            className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-parchment-300 transition-colors enabled:hover:border-ember-500/45 enabled:hover:text-parchment-100 disabled:cursor-not-allowed"
                        >
                            <Icon icon={ScrollText} size={24} className="text-arcane-300" />
                            <span className="font-ui text-body font-semibold text-parchment-50">{t('lorebookStudio.entryTable.empty.title')}</span>
                            <span className="font-ui text-caption">{t('lorebookStudio.entryTable.empty.description')}</span>
                        </button>
                        {onAddFromText && !readOnly && (
                            <Button size="xs" variant="ghost" full className="mt-2" iconLeft={<Icon icon={ListPlus} size={14} />} onClick={onAddFromText}>
                                {t('loreStudio.list.fromText')}
                            </Button>
                        )}
                        {onAskCopilot && !readOnly && (
                            <Button size="xs" variant="ghost" full className="mt-1" iconLeft={<Icon icon={Sparkles} size={14} className="text-arcane-300" />} onClick={onAskCopilot}>
                                {t('copilot.lorebook.menu.ask')}
                            </Button>
                        )}
                        {onFromCard && !readOnly && (
                            <Button size="xs" variant="ghost" full className="mt-1" iconLeft={<Icon icon={IdCard} size={14} className="text-arcane-300" />} onClick={onFromCard}>
                                {t('copilot.lorebook.menu.card')}
                            </Button>
                        )}
                    </div>
                ) : !visible.length ? (
                    <p role="status" className="px-2 py-3 font-ui text-caption text-parchment-300">{t('loreStudio.list.noMatch')}</p>
                ) : groups.map(({ type, rows }) => (
                    <div key={type}>
                        <h3 className="px-2 pb-1.5 pt-3 font-ui text-eyebrow font-semibold uppercase text-parchment-400">
                            {t('loreStudio.list.group', { type: t(`loreStudio.list.types.${type}`), count: rows.length })}
                        </h3>
                        <ul>
                            {rows.map((entry) => {
                                const active = entry.id === selectedId
                                const hasIssues = flagged.includes(entry.id)
                                const isPicked = picked.has(entry.id)
                                const title = entry.title || t('lorebookStudio.entryTable.untitled')
                                const body = <>
                                    <span
                                        className={cx('size-2 shrink-0 rounded-full border', entry.enabled ? 'border-verdant-500 bg-verdant-500' : 'border-parchment-400')}
                                        aria-hidden="true"
                                    />
                                    <span className="sr-only">{t(entry.enabled ? 'loreStudio.list.active' : 'loreStudio.list.inactive')}</span>{' '}
                                    <span className="min-w-0 flex-1 truncate">{title}</span>{' '}
                                    {hasIssues && <>
                                        <Icon icon={AlertTriangle} size={14} className="shrink-0 text-amber-500" />
                                        <span className="sr-only">{t('loreStudio.list.hasIssues')}</span>{' '}
                                    </>}
                                    <span className="shrink-0 font-mono text-caption text-parchment-400">
                                        <span aria-hidden="true">{shownTokens(entry.content)}</span>
                                        <span className="sr-only">{t('lorebookStudio.entryTable.tokens', { count: shownTokens(entry.content) })}</span>
                                    </span>
                                </>
                                const row = cx(
                                    'flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm p-2 text-left font-ui text-label font-medium transition-colors',
                                    (choosing ? isPicked : active) ? 'bg-ember-500/15 text-ember-300' : 'text-parchment-200 hover:bg-parchment-50/5 hover:text-parchment-50',
                                )
                                return (
                                    <li key={entry.id}>
                                        {choosing ? (
                                            <label className={row}>
                                                <input
                                                    type="checkbox"
                                                    checked={isPicked}
                                                    onChange={(event) => pick(entry.id, event.target.checked)}
                                                    aria-label={t('loreStudio.list.pick', { title })}
                                                    className="size-4 shrink-0 cursor-pointer accent-ember-500"
                                                />
                                                {body}
                                            </label>
                                        ) : (
                                            <button type="button" onClick={() => onSelect(entry)} aria-current={active ? 'true' : undefined} className={row}>
                                                {body}
                                            </button>
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                    </div>
                ))}
            </div>
        </section>
    )
}
