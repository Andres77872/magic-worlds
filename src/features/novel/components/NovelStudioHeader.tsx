import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
    Archive,
    ArrowLeft,
    ArrowUpDown,
    AtSign,
    Bookmark,
    BookOpen,
    BookOpenText,
    Camera,
    Check,
    Download,
    Eye,
    FileClock,
    History,
    Keyboard,
    Link,
    Maximize2,
    Minimize2,
    MoreHorizontal,
    NotebookPen,
    PanelLeft,
    Search,
    Settings2,
    Sparkles,
    StickyNote,
    TextSearch,
    TrendingUp,
    Type,
    type LucideIcon,
} from 'lucide-react'
import type { StoryOutline } from '@/shared'
import { Button, Icon, IconButton, Popover } from '@/ui/primitives'
import { NovelSurfaceSwitch, type NovelSurface } from './NovelSurfaceSwitch'
export interface NovelStudioHeaderProps {
    story: StoryOutline
    chapterTitle: string
    focusMode: boolean
    codexOpen: boolean
    typewriter: boolean
    /** The chapter and scene panel is visible alongside the manuscript. */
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
    onOpenSnapshots?: () => void
    onOpenExport?: () => void
    onOpenPackage?: () => void
    onOpenProgress?: () => void
    onOpenAnnotations?: () => void
    onOpenBookmarks?: () => void
    onOpenAssistantContext?: () => void
    onOpenManuscript?: () => void
    onOpenReading?: () => void
    onOpenTyping?: () => void
    onOpenLink?: () => void
    onOpenReferences?: () => void
    onOpenBlockMove?: () => void
    /** Write, Plan or Review in the centre column (U01); hidden in focus mode, which is Write only. */
    surface?: NovelSurface
    onSurfaceChange?: (surface: NovelSurface) => void
    /** Review is offered when revision tasks and the stash are available. */
    review?: boolean
    reviewCount?: number
    linkReadOnly?: boolean
    onOpenSearch?: () => void
    onOpenFind: () => void
    onBack: () => void
    onEditDetails: () => void
    /** The story's workspace is archived: the title is not editable. */
    readOnly?: boolean
    onToggleBeats?: () => void
    showBeats?: boolean
    onOpenModel?: () => void
}

type Tool = [string, LucideIcon, (() => void) | undefined, boolean?]

export function NovelStudioHeader(p: NovelStudioHeaderProps) {
    const { t } = useTranslation()
    const l = (key: string) => t('novelWriting.write.' + key)
    const [menu, setMenu] = useState(false)
    const ref = useRef<HTMLButtonElement>(null)
    const menuRef = useRef<HTMLDivElement>(null)
    const focusShortcut = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
        ? '⌘⇧F'
        : 'Ctrl+Shift+F'
    useLayoutEffect(() => {
        if (menu) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
    }, [menu])
    function move(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key === 'Tab') {
            setMenu(false)
            return
        }
        const next = ['ArrowDown', 'ArrowRight'].includes(event.key)
            ? 1
            : ['ArrowUp', 'ArrowLeft'].includes(event.key)
              ? -1
              : 0
        if (!next && event.key !== 'Home' && event.key !== 'End') return
        const rows = Array.from(event.currentTarget.querySelectorAll('button'))
        if (!rows.length) return
        event.preventDefault()
        const index = rows.findIndex((row) => row === document.activeElement)
        rows[
            event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? rows.length - 1
                  : (index + next + rows.length) % rows.length
        ]?.focus()
    }
    const groups: [string, Tool[]][] = [
        [
            'bookTools',
            [
                ['details', NotebookPen, p.onEditDetails],
                ['progress', TrendingUp, p.onOpenProgress],
                ['reader', BookOpen, p.onOpenManuscript],
                ['export', Download, p.onOpenExport],
                ['backup', Archive, p.onOpenPackage],
            ],
        ],
        [
            'versions',
            [
                ['revisions', FileClock, p.onOpenRevisions],
                ['snapshots', Camera, p.onOpenSnapshots],
                ['history', History, p.onOpenHistory],
                ['retained', StickyNote, p.onOpenPrivateVersions],
            ],
        ],
        [
            'editTools',
            [
                ['search', Search, p.onOpenFind],
                ['searchAll', TextSearch, p.onOpenSearch],
                ['notesTab', NotebookPen, p.onOpenAnnotations],
                ['bookmarks', Bookmark, p.onOpenBookmarks],
                ['refs', AtSign, p.onOpenReferences],
                ['link', Link, p.onOpenLink],
                ['reorganize', ArrowUpDown, p.onOpenBlockMove],
            ],
        ],
        [
            'viewTools',
            [
                ['settings', Type, p.onOpenReading],
                ['keyboard', Keyboard, p.onOpenTyping],
                ['typewriter', Settings2, p.onToggleTypewriter, p.typewriter],
                [p.showBeats ? 'hideInstructions' : 'showInstructions', Eye, p.onToggleBeats],
                ['modelSettings', Sparkles, p.onOpenModel],
                ['focus', Maximize2, p.onToggleFocusMode],
            ],
        ],
    ]
    if (p.focusMode)
        return (
            <div className="book-focus-tools">
                <IconButton label={l('leaveFocus')} aria-keyshortcuts="Escape" onClick={p.onToggleFocusMode}>
                    <Icon icon={Minimize2} />
                </IconButton>
                <button
                    type="button"
                    onClick={p.onToggleOutline ?? p.onEditDetails}
                    aria-haspopup={p.onToggleOutline ? undefined : 'dialog'}
                    aria-controls={p.onToggleOutline ? 'writing-outline' : undefined}
                    aria-expanded={p.outlineOpen}
                    className="min-w-0 cursor-pointer truncate font-display text-narrative"
                >
                    {p.story.title}
                </button>
                <div className="flex items-center gap-1">
                    {p.onOpenAssistantContext && (
                        <IconButton label={l('assistant')} onClick={p.onOpenAssistantContext}>
                            <Icon icon={Sparkles} size={16} />
                        </IconButton>
                    )}
                    {p.onOpenReading && (
                        <IconButton label={l('settings')} onClick={p.onOpenReading}>
                            <Icon icon={Type} />
                        </IconButton>
                    )}
                </div>
            </div>
        )
    return (
        <header className="writing-nav">
            <div className="writing-nav-inner">
                <div className="book-identity">
                    <IconButton label={l('library')} onClick={p.onBack}>
                        <Icon icon={ArrowLeft} size={18} />
                    </IconButton>
                    <button
                        type="button"
                        data-testid="novel-title"
                        aria-haspopup={p.onToggleOutline ? undefined : 'dialog'}
                        aria-controls={p.onToggleOutline ? 'writing-outline' : undefined}
                        onMouseDown={p.onToggleOutline ? event => event.preventDefault() : undefined}
                        aria-label={
                            p.onToggleOutline
                                ? l('outline') + ' · ' + p.story.title
                                : l('details') + ' · ' + p.story.title
                        }
                        onClick={p.onToggleOutline ?? p.onEditDetails}
                        aria-expanded={p.outlineOpen}
                        title={p.onToggleOutline ? l(p.outlineOpen ? 'hideOutline' : 'showOutline') : p.story.title}
                        className="flex min-w-0 cursor-pointer items-center gap-2 rounded-sm px-1 py-1 hover:text-ember-300"
                    >
                        <Icon icon={p.onToggleOutline ? PanelLeft : BookOpen} className="book-glyph shrink-0 text-ember-400" />
                        <span className="truncate font-display font-semibold">{p.story.title}</span>
                        <span className="sr-only" data-testid="novel-header-chapter">
                            {p.chapterTitle}
                        </span>
                    </button>
                </div>
                {p.onSurfaceChange && (
                    <NovelSurfaceSwitch
                        value={p.surface ?? 'write'}
                        onChange={p.onSurfaceChange}
                        review={Boolean(p.review)}
                        reviewCount={p.reviewCount}
                    />
                )}
                <nav aria-label={l('moreActions')} className="book-actions">
                    {p.surface === 'write' && (
                        <div className="book-reading-actions">
                            {p.onOpenManuscript && <IconButton size="sm" label={l('reader')} onClick={p.onOpenManuscript}>
                                <Icon icon={BookOpen} size={16} />
                            </IconButton>}
                            {p.onOpenReading && <IconButton size="sm" label={l('settings')} onClick={p.onOpenReading}>
                                <Icon icon={Type} size={17} />
                            </IconButton>}
                            <IconButton size="sm" label={l('focus')} aria-keyshortcuts="Control+Shift+F Meta+Shift+F"
                                onMouseDown={event=>event.preventDefault()} onClick={p.onToggleFocusMode}>
                                <Icon icon={Maximize2} size={16} />
                            </IconButton>
                        </div>
                    )}
                    {p.onOpenSearch && (
                        <span className="book-secondary">
                            <IconButton size="sm" label={l('searchAll')} onClick={p.onOpenSearch}>
                                <Icon icon={Search} size={17} />
                            </IconButton>
                        </span>
                    )}
                    <button
                        type="button"
                        className="book-tool"
                        title={l(p.codexOpen ? 'hideCodex' : 'showCodex')}
                        aria-label={l('codex')}
                        aria-controls="writing-codex"
                        aria-expanded={p.codexOpen}
                        onMouseDown={event => event.preventDefault()}
                        onClick={p.onToggleCodex}
                    >
                        <Icon icon={BookOpenText} size={17} />
                        <span>{l('codex')}</span>
                    </button>
                    {p.onOpenAssistantContext && (
                        <button
                            type="button"
                            className="book-tool book-assistant"
                            title={l('assistant')}
                            aria-label={l('assistant')}
                            onClick={p.onOpenAssistantContext}
                        >
                            <Icon icon={Sparkles} size={16} />
                            <span>{l('assistant')}</span>
                        </button>
                    )}
                    <IconButton
                        size="sm"
                        label={l('moreBook')}
                        data-testid="novel-header-more"
                        ref={ref}
                        aria-haspopup="menu"
                        aria-expanded={menu}
                        onClick={() => setMenu(!menu)}
                    >
                        <Icon icon={MoreHorizontal} />
                    </IconButton>
                </nav>
            </div>
            <Popover open={menu} onClose={() => setMenu(false)} anchorRef={ref} label={l('moreBook')} width={500}>
                <div
                    ref={menuRef}
                    role="menu"
                    data-testid="novel-header-menu"
                    aria-label={l('moreBook')}
                    onKeyDown={move}
                    className="grid min-h-0 gap-3 overflow-auto p-3 sm:grid-cols-2"
                >
                    {groups.map(
                        ([key, tools]) =>
                            tools.some((item) => item[2]) && (
                                <section key={key} role="group" aria-label={l(key)}>
                                    <h3 className="px-2 py-1 text-label font-semibold text-ember-300">{l(key)}</h3>
                                    {tools.map(
                                        ([name, icon, run, active]) =>
                                            run && (
                                                <button
                                                    type="button"
                                                    key={name}
                                                    role={active === undefined ? 'menuitem' : 'menuitemcheckbox'}
                                                    aria-checked={active}
                                                    tabIndex={-1}
                                                    aria-keyshortcuts={
                                                        name === 'focus' ? 'Control+Shift+F Meta+Shift+F' : undefined
                                                    }
                                                    title={
                                                        name === 'focus'
                                                            ? l(name) + ' (' + focusShortcut + ')'
                                                            : undefined
                                                    }
                                                    className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-label text-fg-muted hover:bg-parchment-50/5 hover:text-fg pointer-coarse:min-h-11"
                                                    onClick={() => {
                                                        setMenu(false)
                                                        ref.current?.focus({ preventScroll: true })
                                                        run()
                                                    }}
                                                >
                                                    <Icon icon={icon} size={15} className="shrink-0" />
                                                    <span className="flex-1">{l(name)}</span>
                                                    {active && <Icon icon={Check} size={14} />}
                                                </button>
                                            ),
                                    )}
                                </section>
                            ),
                    )}
                </div>
                <div className="flex justify-end border-t border-line px-2 sm:hidden">
                    <Button size="sm" variant="ghost" onClick={() => setMenu(false)}>
                        {l('close')}
                    </Button>
                </div>
            </Popover>
        </header>
    )
}
