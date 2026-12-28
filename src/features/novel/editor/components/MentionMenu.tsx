/**
 * MentionMenu — codex autocomplete opened by "@". Ember-toned: these are the
 * book's own people, places, and lore.
 */

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Icon, cx } from '@/ui/primitives'
import type { EditorCodexEntry } from '../types'
import { CODEX_PAGE_SIZE, CodexPager } from '../../components/codex/CodexPager'
import { KIND_ICONS } from '../../utils/codexUtils'
import { ReferenceEntrySummary } from './ReferenceEntrySummary'

interface MentionMenuProps {
    menuId?: string
    items: EditorCodexEntry[]
    selectedIndex: number
    anchor: { left: number; top: number }
    onHover: (index: number) => void
    onSelect: (item: EditorCodexEntry) => void
}

export function MentionMenu({ items, selectedIndex, anchor, onHover, onSelect, menuId }: MentionMenuProps) {
    const { t } = useTranslation()
    const first = Math.floor(selectedIndex / CODEX_PAGE_SIZE) * CODEX_PAGE_SIZE
    const listRef = useRef<HTMLUListElement>(null)
    useEffect(() => { listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }) }, [selectedIndex])
    return (
        <div
            className="absolute z-30 w-72 max-w-full overflow-hidden rounded-lg border border-ember-500/30 bg-ink-700 shadow-xl"
            style={{ left: anchor.left, top: anchor.top }}
            data-testid="mention-menu"
        >
            <p className="sr-only">{t('novelEditor.references.searchHelp')}</p>
            <ul id={menuId} role="listbox" aria-label={t('novelEditor.mention.label')} ref={listRef} className="m-0 flex max-h-64 list-none flex-col overflow-y-auto p-1">
                {items.slice(first, first + CODEX_PAGE_SIZE).map((item, offset) => {
                    const index = first + offset
                    return <li key={item.id} role="presentation">
                        <Button
                            variant="ghost"
                            type="button"
                            id={menuId ? `${menuId}-option-${index}` : undefined}
                            role="option"
                            data-hover-link="codex"
                            data-codex-id={item.id}
                            aria-posinset={index + 1}
                            aria-setsize={items.length}
                            aria-selected={index === selectedIndex}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => onHover(index)}
                            onClick={() => onSelect(item)}
                            className={cx(
                                'h-auto w-full items-start justify-start gap-2 whitespace-normal px-2.5 py-2 text-left',
                                index === selectedIndex ? 'bg-ember-500/15' : 'hover:bg-ink-600/70',
                            )}
                            data-testid="mention-menu-item"
                        >
                            <span className="text-ember-400">
                                <Icon icon={KIND_ICONS[item.kind]} size={14} />
                            </span>
                            <ReferenceEntrySummary entry={item} compact />
                        </Button>
                    </li>
                })}
                {items.length === 0 && (
                    <li className="px-2.5 py-2 font-ui text-xs text-parchment-300">{t('novelEditor.mention.noMatches')}</li>
                )}
            </ul>
            <CodexPager first={first} total={items.length} preserveFocus onChange={onHover} />
            {items.length > 0 && <div className="flex items-center justify-between gap-2 border-t border-line-faint px-3 py-1.5 text-caption text-parchment-300">
                <span>{t('novelEditor.references.inspect')}</span>
                <kbd className="font-mono text-meta">{t('novelEditor.references.shortcut')}</kbd>
            </div>}
        </div>
    )
}
