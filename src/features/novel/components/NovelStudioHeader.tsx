/**
 * The writing-room header: where you are (novel / chapter · scene), which surface
 * is showing (Write · Plan · Review), the panel toggles, and one grouped overflow
 * menu for everything used less often.
 *
 * What stays out of the menu is what a writer reaches for constantly — the outline
 * and Codex toggles, focus mode and the assistant. On a phone there is no room for
 * all of them beside the title, so the Codex, focus and assistant entries move into
 * the menu below `sm` instead of crushing the title to a single letter.
 */

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
    AlignVerticalSpaceAround,
    Archive,
    ArrowLeft,
    ArrowUpDown,
    AtSign,
    Bookmark,
    BookOpenText,
    Camera,
    Download,
    FileClock,
    History,
    Keyboard,
    Link,
    Maximize2,
    Minimize2,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    PanelRightClose,
    PanelRightOpen,
    Replace,
    Settings2,
    Sparkles,
    StickyNote,
    TextSearch,
    TrendingUp,
    Type,
    Undo2,
    type LucideIcon,
} from 'lucide-react'
import type { StoryOutline } from '@/shared'
import { Button, Icon, IconButton, cx } from '@/ui/primitives'
import { NovelSurfaceSwitch, type NovelSurface } from './NovelSurfaceSwitch'

export interface NovelStudioHeaderProps {
    story: StoryOutline
    chapterTitle: string
    focusMode: boolean
    codexOpen: boolean
    typewriter: boolean
    /** The outline rail (docked) or its drawer (narrow) is showing. */
    outlineOpen?: boolean
    onToggleFocusMode: () => void
    onToggleCodex: () => void
    onToggleTypewriter: () => void
    /** Shows or hides the outline; absent where the host has no outline to toggle. */
    onToggleOutline?: () => void
    onOpenHistory: () => void
    /** The open scene's saved revisions. */
    onOpenRevisions?: () => void
    /** Author versions kept on this device that never reached the account. */
    onOpenPrivateVersions?: () => void
    onOpenSnapshots?:()=>void
    onOpenExport?:()=>void
    onOpenPackage?:()=>void
    onOpenProgress?:()=>void
    onOpenAnnotations?:()=>void
    onOpenBookmarks?:()=>void
    onOpenAssistantContext?:()=>void
    onOpenManuscript?:()=>void
    onOpenReading?:()=>void
    onOpenTyping?:()=>void
    onOpenLink?:()=>void
    onOpenReferences?:()=>void
    onOpenBlockMove?:()=>void
    /** Write, Plan or Review in the centre column (U01); hidden in focus mode, which is Write only. */
    surface?:NovelSurface
    onSurfaceChange?:(surface:NovelSurface)=>void
    /** Review is offered when revision tasks and the stash are available. */
    review?:boolean
    reviewCount?:number
    linkReadOnly?:boolean
    onOpenSearch?:()=>void
    onOpenFind: () => void
    onBack: () => void
    onEditDetails: () => void
    /** The story's workspace is archived: the title is not editable. */
    readOnly?: boolean
}

// The bindings are Ctrl **or** Cmd, so the hints must not claim ⌘ on Windows.
const IS_APPLE =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '')
const FIND_KEY = IS_APPLE ? '⌘F' : 'Ctrl+F'
/** Shown beside the focus toggle; the studio owns the binding itself. */
const FOCUS_KEY = IS_APPLE ? '⌘⇧F' : 'Ctrl+Shift+F'

const MENU_ITEM = '[role="menuitem"],[role="menuitemcheckbox"]'
/** The menu's second column from `md` up: what the novel keeps (history, the book itself, how it looks). */
const SECOND_COLUMN = new Set(['history', 'novel', 'view'])
/** The menu's rows in order. Rows a breakpoint hides (`sm:hidden`) have no box; without layout (tests) every row counts. */
function menuRows(list: HTMLElement | null): HTMLElement[] {
    const rows = [...(list?.querySelectorAll<HTMLElement>(MENU_ITEM) ?? [])]
    const shown = rows.filter((row) => row.getClientRects().length > 0)
    return shown.length ? shown : rows
}

export function NovelStudioHeader({
    story,
    chapterTitle,
    focusMode,
    codexOpen,
    typewriter,
    outlineOpen = false,
    onToggleFocusMode,
    onToggleCodex,
    onToggleTypewriter,
    onToggleOutline,
    onOpenHistory,
    onOpenRevisions,
    onOpenPrivateVersions,
    onOpenSnapshots,
    onOpenExport,
    onOpenPackage,
    onOpenProgress,
    onOpenAnnotations,
    onOpenBookmarks,
    onOpenAssistantContext,
    onOpenManuscript,
    onOpenReading,
    onOpenTyping,
    onOpenLink,
    onOpenReferences,
    onOpenBlockMove,
    surface = 'write',
    onSurfaceChange,
    review = false,
    reviewCount,
    linkReadOnly,
    onOpenSearch,
    onOpenFind,
    onBack,
    onEditDetails,
    readOnly = false,
}: NovelStudioHeaderProps) {
    const { t } = useTranslation()
    const [menuOpen, setMenuOpen] = useState(false)
    const menuRef = useRef<HTMLDivElement | null>(null)
    const menuListRef = useRef<HTMLDivElement | null>(null)
    const menuTriggerRef = useRef<HTMLButtonElement | null>(null)
    useEffect(() => {
        if (!menuOpen) return
        // A menu is a keyboard surface: it opens on its first row, like the app's other menus.
        menuRows(menuListRef.current)[0]?.focus()
        const handlePointer = (event: MouseEvent) => {
            if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
        }
        const handleKey = (event: globalThis.KeyboardEvent) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setMenuOpen(false)
            menuTriggerRef.current?.focus()
        }
        document.addEventListener('mousedown', handlePointer)
        document.addEventListener('keydown', handleKey)
        return () => {
            document.removeEventListener('mousedown', handlePointer)
            document.removeEventListener('keydown', handleKey)
        }
    }, [menuOpen])

    const runMenuItem = (action: () => void) => {
        setMenuOpen(false)
        // The clicked row unmounts with the menu, so focus would land on <body>.
        // Hand it back to the trigger first; anything the action opens (drawer,
        // find panel) claims focus for itself afterwards.
        menuTriggerRef.current?.focus()
        action()
    }

    // Arrow keys walk the rows (wrapping), Home/End jump, Tab leaves and closes.
    const handleMenuKeys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Tab') { setMenuOpen(false); return }
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (!step && event.key !== 'Home' && event.key !== 'End') return
        const rows = menuRows(menuListRef.current)
        if (!rows.length) return
        event.preventDefault()
        const current = rows.indexOf(document.activeElement as HTMLElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1
            : current < 0 ? (step > 0 ? 0 : rows.length - 1) : (current + step + rows.length) % rows.length
        rows[next].focus()
    }

    const item = (icon: LucideIcon, label: string, action: (() => void) | undefined, options: { hint?: string; checked?: boolean; compactOnly?: boolean } = {}) =>
        action ? <MenuItem key={label} icon={icon} label={label} onSelect={() => runMenuItem(action)} {...options} /> : null
    const writeSurface = !focusMode && surface === 'write'
    const linkLabel = t((linkReadOnly ?? readOnly) ? 'novelEditor.links.inspect' : 'novelEditor.links.edit')
    const groups: { id: string; label: string; compactOnly?: boolean; rows: ReactNode[] }[] = [
        // The header shows these three itself from `sm` up; in focus mode the assistant stays reachable here.
        { id: 'panels', label: t('novelEditor.header.groups.panels'), compactOnly: !focusMode, rows: [
            item(Sparkles, t('novelEditor.assistant.title'), onOpenAssistantContext, { compactOnly: !focusMode }),
            writeSurface ? item(PanelRightOpen, t('novelEditor.header.codex'), onToggleCodex, { checked: codexOpen, compactOnly: true }) : null,
            focusMode ? null : item(Maximize2, t('novelEditor.header.focus'), onToggleFocusMode, { checked: focusMode, compactOnly: true }),
        ] },
        { id: 'find', label: t('novelEditor.header.groups.find'), rows: [
            item(Replace, t('novelEditor.header.find'), onOpenFind, { hint: FIND_KEY }),
            item(TextSearch, t('novelEditor.search.title'), onOpenSearch),
        ] },
        { id: 'read', label: t('novelEditor.header.groups.read'), rows: [
            item(BookOpenText, t('novelEditor.reader.title'), onOpenManuscript),
            item(StickyNote, t('novelEditor.annotations.title'), onOpenAnnotations),
            item(Bookmark, t('novelEditor.bookmarks.title'), onOpenBookmarks),
        ] },
        { id: 'edit', label: t('novelEditor.header.groups.edit'), rows: [
            item(Link, linkLabel, onOpenLink, { hint: IS_APPLE ? '⌘K' : 'Ctrl+K' }),
            item(AtSign, t('novelEditor.references.inspect'), onOpenReferences, { hint: t('novelEditor.references.shortcut') }),
            item(ArrowUpDown, t('novelEditor.blocks.open'), onOpenBlockMove, { hint: t('novelEditor.blocks.shortcut') }),
        ] },
        { id: 'history', label: t('novelEditor.header.groups.history'), rows: [
            item(FileClock, t('novelEditor.revisions.title'), onOpenRevisions),
            item(History, t('novelEditor.header.history'), onOpenHistory),
            item(Camera, t('novelEditor.snapshots.title'), onOpenSnapshots),
            item(Undo2, t('novelEditor.variants.device.entry'), onOpenPrivateVersions),
        ] },
        { id: 'novel', label: t('novelEditor.header.groups.novel'), rows: [
            item(Settings2, t('novelEditor.structure.manage'), onEditDetails),
            item(TrendingUp, t('novelEditor.writingProgress.menu'), onOpenProgress),
            item(Download, t('novelEditor.export.menu'), onOpenExport),
            item(Archive, t('novelEditor.package.menu'), onOpenPackage),
        ] },
        { id: 'view', label: t('novelEditor.header.groups.view'), rows: [
            item(AlignVerticalSpaceAround, t('novelEditor.header.typewriter'), onToggleTypewriter, {
                hint: typewriter ? t('novelEditor.header.typewriterOn') : t('novelEditor.header.typewriterOff'), checked: typewriter,
            }),
            item(Type, t('novelEditor.reading.title'), onOpenReading),
            item(Keyboard, t('novelEditor.typing.title'), onOpenTyping),
        ] },
    ].map((group) => ({ ...group, rows: group.rows.filter(Boolean) })).filter((group) => group.rows.length > 0)

    return (
        <header className="flex h-12 shrink-0 items-center gap-1 border-b border-parchment-50/10 bg-ink-900/70 px-2 sm:gap-2 sm:px-3">
            <IconButton label={t('novelEditor.header.back')} size="sm" onClick={onBack}>
                <Icon icon={ArrowLeft} size={16} />
            </IconButton>
            {!focusMode && onToggleOutline && (
                <IconButton label={t('novelEditor.header.outline')} size="sm" aria-pressed={outlineOpen} onClick={onToggleOutline} data-testid="novel-header-outline">
                    <Icon icon={outlineOpen ? PanelLeftClose : PanelLeftOpen} size={16} />
                </IconButton>
            )}

            <div className="flex min-w-0 flex-1 items-baseline gap-2">
                <button
                    type="button"
                    onClick={onEditDetails}
                    aria-label={t('novelEditor.header.titleLabel')}
                    aria-haspopup="dialog"
                    aria-description={readOnly?t('novelEditor.structure.readOnly'):undefined}
                    className="min-w-0 max-w-[38ch] cursor-pointer truncate rounded-xs px-1.5 py-0.5 text-left font-display text-xl font-semibold text-parchment-50 transition-colors hover:bg-parchment-50/[.06]"
                    data-testid="novel-title"
                >
                    {story.title || t('novelEditor.header.untitled')}
                </button>
                {/* The scene's own title sits right under the header; on a phone the crumb only steals the novel title's room. */}
                <span className="hidden shrink-0 text-label text-parchment-500 sm:inline" aria-hidden="true">
                    /
                </span>
                <span className="hidden min-w-0 truncate font-ui text-label text-parchment-300 sm:inline" data-testid="novel-header-chapter">
                    {chapterTitle || t('novelEditor.studio.chapterTitlePlaceholder')}
                </span>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                {!focusMode && onSurfaceChange && (
                    <NovelSurfaceSwitch value={surface} onChange={onSurfaceChange} review={review} reviewCount={reviewCount} />
                )}
                <div className="hidden items-center gap-2 sm:flex">
                    {!focusMode && onOpenAssistantContext && (
                        // Arcane is the AI side: the one tinted control in the header is the assistant.
                        <Button variant="arcane" size="sm" iconLeft={<Icon icon={Sparkles} size={14} />} onClick={onOpenAssistantContext}
                            aria-label={t('novelEditor.assistant.title')} title={t('novelEditor.assistant.title')} aria-haspopup="dialog" data-testid="novel-header-assistant">
                            <span className="hidden lg:inline">{t('novelEditor.header.assistant')}</span>
                        </Button>
                    )}
                    {writeSurface && (
                        <IconButton label={t('novelEditor.header.codex')} size="sm" aria-pressed={codexOpen} onClick={onToggleCodex}>
                            <Icon icon={codexOpen ? PanelRightClose : PanelRightOpen} size={16} />
                        </IconButton>
                    )}
                </div>
                {/* Focus mode keeps its own way out in view at every width. */}
                <div className={cx('items-center', focusMode ? 'flex' : 'hidden sm:flex')}>
                    <IconButton
                        label={t('novelEditor.header.focus')}
                        title={t('novelEditor.header.focusHint', { shortcut: FOCUS_KEY })}
                        size="sm"
                        tone={focusMode ? 'active' : 'default'}
                        aria-pressed={focusMode}
                        aria-keyshortcuts={IS_APPLE ? 'Meta+Shift+F' : 'Control+Shift+F'}
                        onClick={onToggleFocusMode}
                    >
                        <Icon icon={focusMode ? Minimize2 : Maximize2} size={16} />
                    </IconButton>
                </div>

                <div className="relative" ref={menuRef}>
                    <IconButton
                        ref={menuTriggerRef}
                        label={t('novelEditor.header.more')}
                        size="sm"
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        onClick={() => setMenuOpen((open) => !open)}
                        data-testid="novel-header-more"
                    >
                        <Icon icon={MoreHorizontal} size={16} />
                    </IconButton>
                    {menuOpen && (
                        <div
                            ref={menuListRef}
                            role="menu"
                            aria-label={t('novelEditor.header.more')}
                            onKeyDown={handleMenuKeys}
                            className="absolute right-0 top-[calc(100%+6px)] z-40 max-h-[calc(100dvh-8rem)] w-[272px] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-md border border-parchment-50/10 bg-ink-700 p-1 shadow-lg md:flex md:w-[544px] md:items-start md:gap-1 lg:max-h-[calc(100dvh-4.5rem)]"
                            data-testid="novel-header-menu"
                        >
                            {/* One long list on a phone; two columns once there is room, so the whole menu reads at a glance.
                                Below `lg` the app's own top bar sits above this header, hence the shorter cap there. */}
                            {[groups.filter((group) => !SECOND_COLUMN.has(group.id)), groups.filter((group) => SECOND_COLUMN.has(group.id))].map((column, side) => column.length > 0 && (
                                <div key={side} role="presentation" className={cx('min-w-0 md:flex-1', side === 1 && 'mt-1 border-t border-parchment-50/[.08] pt-1 md:mt-0 md:border-l md:border-t-0 md:pl-1 md:pt-0')}>
                                    {column.map((group, index) => (
                                        <div key={group.id} role="group" aria-label={group.label}
                                            className={cx(group.compactOnly && 'sm:hidden', index > 0 && 'mt-1 border-t border-parchment-50/[.08] pt-1',
                                                // From `sm` up the group above is not shown, so this one opens the column.
                                                index === 1 && column[0].compactOnly && 'sm:mt-0 sm:border-t-0 sm:pt-0')}>
                                            <p aria-hidden="true" className="px-2 pb-0.5 pt-1.5 font-ui text-eyebrow text-parchment-400">{group.label}</p>
                                            {group.rows}
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </header>
    )
}


function MenuItem({
    icon,
    label,
    hint,
    checked,
    compactOnly,
    onSelect,
}: {
    icon: LucideIcon
    label: string
    hint?: string
    checked?: boolean
    /** The header shows this control itself from `sm` up. */
    compactOnly?: boolean
    onSelect: () => void
}) {
    return (
        <button
            type="button"
            role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={checked}
            onClick={onSelect}
            className={cx(
                'h-8 w-full cursor-pointer items-center gap-2 rounded-xs px-2 text-left font-ui text-label text-parchment-100 transition-colors hover:bg-parchment-50/[.06] focus-visible:bg-parchment-50/[.06] pointer-coarse:h-11',
                compactOnly ? 'flex sm:hidden' : 'flex',
            )}
            data-testid="novel-header-menu-item"
        >
            <Icon icon={icon} size={14} className={cx('shrink-0', checked ? 'text-ember-400' : 'text-parchment-300')} />
            <span className="truncate">{label}</span>
            {hint && <span className="ml-auto shrink-0 font-mono text-meta text-parchment-400">{hint}</span>}
        </button>
    )
}
