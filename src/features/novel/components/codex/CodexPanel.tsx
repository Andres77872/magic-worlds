import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
/**
 * CodexPanel — the novel's isolated reference shelf. Cloned snapshots are
 * grouped by kind with enable toggles; entries are added from the card browser
 * or by cloning lorebook entries, and every entry feeds the editor's @mention
 * autocomplete.
 *
 * The chrome is deliberately thin: one Add control instead of a pair repeated in
 * the empty state, a filter so a long codex stays navigable, and a context meter
 * that reports what the last generation actually sent. It is an editor sidebar,
 * not a dashboard.
 *
 * Workspace R1: while the story's workspace is archived (`codex.readOnly`) the
 * shelf is read-only — entries stay filterable and open for reading, while Add,
 * remove, the enable switches and snapshot edits are disabled.
 */
import { isLorebooksFeatureEnabled } from '@/shared/featureFlags'

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, BookMarked, BookOpenText, LayoutGrid, PanelRightClose, Plus } from 'lucide-react'
import type { StoryCardKind, StoryContextTrace } from '@/shared'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { ReferenceGroup } from '@/ui/components'
import { Callout, Button, Icon, IconButton, Select, controlBaseClass, cx } from '@/ui/primitives'
import type { CodexApi, CodexEntry } from '../../hooks/useCodex'
import { CODEX_PAGE_SIZE, CodexPager } from './CodexPager'
import { CodexWritingBudget, type WritingBudget } from './CodexWritingBudget'
import { CodexContextMeter } from './CodexContextMeter'
import { CodexEntryDrawer } from './CodexEntryDrawer'
import { CodexEntryRow } from './CodexEntryRow'
import { CodexLorebookPickerDrawer } from './CodexLorebookPickerDrawer'
import { CodexLibraryReview } from './CodexLibraryReview'
import { useCodexLibraryVersions } from '../../hooks/useCodexLibraryVersions'
import { newerLibraryVersion } from '../../utils/codexLibrary'

function pageStart(offset: number, count: number) {
    return Math.min(offset, Math.floor(Math.max(0, count - 1) / CODEX_PAGE_SIZE) * CODEX_PAGE_SIZE)
}

export interface CodexPanelHandle {
    reveal: (id: string) => boolean
}

export interface CodexPanelProps {
    ref?: Ref<CodexPanelHandle>
    codex: CodexApi
    /** In the studio this shelf and its entries share one nonmodal column. */
    onHide?: () => void
    visible?: boolean
    /** The story's workspace — the lorebook picker browses it (default: the committed workspace). */
    workspaceId?: string | null
    /** Gate mutations behind login; returns false (and opens the modal) when logged out. */
    requireAuth: () => boolean
    /** Opens the card picker (owned by the studio so "Add to codex" works panel-closed). */
    onOpenCardPicker: () => void
    /** Trace from the latest generation; null until one has run. */
    contextTrace?: StoryContextTrace | null
    /** Whose Codex this shelf shows: the novel's, or the open chapter's or scene's own additions. */
    budget?: WritingBudget
    scope?: CodexScopeControl
}

export type CodexScope = 'novel' | 'chapter' | 'scene'
export interface CodexScopeControl {
    value: CodexScope
    onChange: (scope: CodexScope) => void
    /** A chapter / scene is open, so its own Codex can be shown. */
    chapter: boolean
    scene: boolean
}

export function CodexPanel({ ref, codex, workspaceId, requireAuth, onOpenCardPicker, contextTrace, budget, scope, onHide, visible = true }: CodexPanelProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const [lorebookPickerOpen, setLorebookPickerOpen] = useState(false)
    const [editingEntry, setEditingEntry] = useState<CodexEntry | null>(null)
    useImperativeHandle(ref, () => ({
        reveal(id) {
            const entry = codex.resolveEntry(id)
            if (!entry || codex.busy || codex.pending) return false
            setEditingEntry(entry)
            return true
        },
    }), [codex])
    const [pendingRemove, setPendingRemove] = useState<CodexEntry | null>(null)
    const [operationFailed,setOperationFailed]=useState(false)
    const [filter, setFilter] = useState('')
    const [offset, setOffset] = useState(0)
    const [removedOffset, setRemovedOffset] = useState(0)
    const [reviewing, setReviewing] = useState<string | null>(null)
    const libraryVersions = useCodexLibraryVersions(visible ? codex.storyId : null, codex.contextRevision, workspaceId)
    const libraryVersion = (entry: CodexEntry) => libraryVersions.changed.has(entry.id) ? 'changed' as const : newerLibraryVersion(entry.ref.snapshot, libraryVersions.versions.get(entry.id))
    const reviewed = reviewing ? codex.resolveEntry(reviewing) ?? null : null
    const reviewedScope = codex.referenceEntries.find((row) => row.id === reviewing)

    const readOnly = codex.readOnly
    const blocked=readOnly||Boolean(codex.pending)
    // A remove confirmation left open when the shelf turns read-only goes with it.
    if (readOnly && pendingRemove) setPendingRemove(null)
    const openLorebookPicker = () => isLorebooksFeatureEnabled() && !blocked && requireAuth() && setLorebookPickerOpen(true)

    const query = filter.trim().toLowerCase()
    const groups = !visible || (onHide && editingEntry) ? [] : query
        ? codex.groups
              .map((group) => ({ ...group, entries: group.entries.filter((entry) => matches(entry, query)) }))
              .filter((group) => group.entries.length > 0)
        : codex.groups
    const noMatches = query.length > 0 && groups.length === 0
    const total = groups.reduce((count, group) => count + group.entries.length, 0)
    const first = pageStart(offset, total)
    const removedFirst = pageStart(removedOffset, codex.removedEntries.length)
    const page = groups.reduce<{ start: number; groups: typeof groups }>((result, group) => {
        const start = Math.max(0, first - result.start)
        const end = Math.max(0, first + CODEX_PAGE_SIZE - result.start)
        const entries = group.entries.slice(start, end)
        if (entries.length) result.groups.push({ ...group, entries })
        result.start += group.entries.length
        return result
    }, { start: 0, groups: [] }).groups

    const addMenu = <AddMenu disabled={blocked||codex.busy} onAddCards={onOpenCardPicker} onAddLorebook={openLorebookPicker} />

    return (
        <aside
            className={cx('flex min-h-0 flex-col', onHide && 'h-full')}
            aria-label={t('novelEditor.codex.title')}
            data-testid="codex-panel"
        >
            {onHide && <div className="writing-panel-head">
                {editingEntry && <IconButton size="sm" label={t('novelWriting.write.backCodex')}
                    disabled={codex.busy} onClick={() => setEditingEntry(null)}><Icon icon={ArrowLeft} size={16} /></IconButton>}
                <h2 className="min-w-0 flex-1 truncate text-body font-semibold" title={editingEntry?.label}>
                    {editingEntry?.label ?? t('novelWriting.write.codex')}
                </h2>
                {!editingEntry && addMenu}
                <IconButton size="sm" label={t('novelWriting.write.hideCodex')} onMouseDown={event=>event.preventDefault()} onClick={onHide}>
                    <Icon icon={PanelRightClose} size={17}/>
                </IconButton>
            </div>}
            <div hidden={Boolean(onHide && editingEntry)} className={onHide ? 'writing-panel-body writing-shelf' : 'flex min-h-0 flex-1 flex-col gap-2'}>
                <div className="flex items-center gap-3">
                    {scope && <>
                        <span className="shrink-0 font-ui text-label text-fg-muted" aria-hidden="true">{t('novelEditor.codex.scope')}</span>
                        <Select
                            size="sm"
                            className="min-w-0 flex-1"
                            aria-label={t('novelEditor.structure.codexScope')}
                            value={scope.value}
                            onChange={(value) => { setOffset(0); setRemovedOffset(0); scope.onChange(value as CodexScope) }}
                            options={[
                                { value: 'novel', label: t('novelEditor.structure.scopes.novel') },
                                { value: 'chapter', label: t('novelEditor.structure.scopes.chapter'), disabled: !scope.chapter },
                                { value: 'scene', label: t('novelEditor.structure.scopes.scene'), disabled: !scope.scene },
                            ]}
                        />
                    </>}
                    {!onHide && <span className="ml-auto">{addMenu}</span>}
                </div>

                {budget && <CodexWritingBudget budget={budget} disabled={blocked || codex.busy} />}
                {codex.entries.length > 0 && (
                    <div className="pb-2">
                        <input
                            type="search"
                            value={filter}
                            onChange={(event) => { setOffset(0); setFilter(event.target.value) }}
                            placeholder={t('novelEditor.codex.filterPlaceholder')}
                            aria-label={t('novelEditor.codex.filterPlaceholder')}
                            className={cx(controlBaseClass, 'h-8 px-2.5 text-label')}
                            data-testid="codex-filter"
                        />
                    </div>
                )}

                <CodexPager first={first} total={total} onChange={setOffset} />
                <div className={cx('flex flex-col gap-3 pb-3', onHide ? 'flex-auto' : 'min-h-0 flex-1 overflow-y-auto')}>
                    {groups.length === 0&&!query ? (
                        <EmptyState
                            icon={<Icon icon={BookOpenText} size={32} />}
                            message={t('novelEditor.codex.emptyTitle')}
                            secondaryText={t('novelEditor.codex.emptyDescription')}
                        />
                    ) : noMatches ? (
                        <p className="m-0 py-6 text-center font-ui text-xs text-parchment-400" data-testid="codex-no-matches">
                            {t('novelEditor.codex.noMatches')}
                        </p>
                    ) : (
                        page.map((group) => (
                            <ReferenceGroup
                                key={group.kind}
                                flush
                                label={t(group.labelKey)}
                                tone={groupTone(group.kind)}
                                count={groups.find(item => item.kind === group.kind)?.entries.length}
                            >
                                <div className="flex flex-col gap-1">
                                    {group.entries.map((entry) => (
                                        <CodexEntryRow
                                            key={entry.id}
                                            entry={entry}
                                            disabled={codex.busy || blocked}
                                            onToggle={(target) => {
                                                if (!readOnly && requireAuth()) void codex.toggleEntry(target).catch(()=>setOperationFailed(true))
                                            }}
                                            onEdit={setEditingEntry}
                                            onRemove={setPendingRemove}
                                            libraryVersion={libraryVersion(entry)}
                                            onReviewLibrary={(target) => setReviewing(target.id)}
                                        />
                                    ))}
                                </div>
                            </ReferenceGroup>
                        ))
                    )}
                </div>

                {codex.pending&&<Callout tone="warning" role="status" className="m-3">
                    <p>{t('novelEditor.structure.codexPending')}</p>
                    <Button variant="secondary" size="sm" disabled={codex.busy||!codex.canRetry} onClick={()=>void codex.retry().catch(()=>setOperationFailed(true))}>{t('novelEditor.save.retry')}</Button>
                    {codex.storageFailed&&<p>{t('novelEditor.recovery.storageFailed')}</p>}
                </Callout>}
                {(operationFailed||codex.error)&&<Callout tone="warning" role="alert" className="m-3">{t('novelEditor.structure.'+(codex.error??'failed'))}</Callout>}
                {visible && !editingEntry && codex.removedEntries.length>0&&<section className="space-y-2 border-t border-line p-3">
                    <h3 className="font-ui text-label text-parchment-300">{t('novelEditor.structure.removed')}</h3>
                    <p className="text-caption text-parchment-400">{t('novelEditor.structure.removedHelp')}</p>
                    <CodexPager first={removedFirst} total={codex.removedEntries.length} onChange={setRemovedOffset} />
                    {codex.removedEntries.slice(removedFirst, removedFirst + CODEX_PAGE_SIZE).map((entry)=><div key={entry.id} className="flex flex-wrap items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={()=>setEditingEntry(entry)}>{entry.label}</Button>
                        <Button variant="secondary" size="sm" disabled={blocked||codex.busy} onClick={()=>{if(requireAuth())void codex.restoreEntry(entry).catch(()=>setOperationFailed(true))}}>{t('novelEditor.structure.restoreEntry',{title:entry.label})}</Button>
                    </div>)}
                </section>}
                {codex.entries.length > 0 && <CodexContextMeter
                    inShelf={Boolean(onHide)}
                    enabledCount={codex.entries.filter((entry) => entry.enabled).length}
                    totalCount={codex.entries.length}
                    estimatedTokens={contextTrace ? contextTrace.totalEstimatedTokens : null}
                    sceneCount={contextTrace ? contextTrace.scenes.length : null}
                />}
            </div>
            {isLorebooksFeatureEnabled() && <CodexLorebookPickerDrawer
                open={lorebookPickerOpen}
                workspaceId={workspaceId}
                busy={codex.busy}
                readOnly={blocked}
                existingEntryIds={codex.existingEntryIds}
                onClose={() => setLorebookPickerOpen(false)}
                onClone={codex.cloneLorebookEntries}
            />}
            <CodexEntryDrawer
                docked={Boolean(onHide)}
                visibilityOptions={codex.visibilityOptions}
                workspaceId={workspaceId}
                entry={editingEntry?(codex.resolveEntry(editingEntry.id)??editingEntry):null}
                busy={codex.busy||Boolean(codex.pending)}
                readOnly={readOnly||Boolean(editingEntry?.ref.removedAt)}
                onClose={() => setEditingEntry(null)}
                onSave={async (entry, patch) => {
                    if (readOnly || !requireAuth()) return
                    await codex.saveSnapshot(entry, patch)
                }}
            />
            <CodexLibraryReview
                entry={reviewed && !reviewed.ref.removedAt ? reviewed : null}
                scope={{ scope: reviewedScope?.scope ?? 'novel', title: reviewedScope?.scopeLabel }}
                workspaceId={workspaceId}
                busy={codex.busy || Boolean(codex.pending)}
                readOnly={readOnly}
                onClose={() => setReviewing(null)}
                onApply={async (entry, sourceVersionId, take) => {
                    if (readOnly || !requireAuth()) return
                    await codex.refreshEntry(entry, sourceVersionId, take)
                }}
            />
            <ConfirmDialog
                visible={pendingRemove !== null}
                title={t('novelEditor.codex.removeTitle')}
                message={
                    pendingRemove
                        ? t('novelEditor.codex.removeMessage', { label: pendingRemove.label })
                        : ''
                }
                confirmLabel={t('novelEditor.codex.remove')}
                variant="danger"
                onConfirm={() => {
                    if(pendingRemove&&!readOnly&&requireAuth())void codex.removeEntry(pendingRemove).then(()=>setPendingRemove(null)).catch(()=>setOperationFailed(true))
                }}
                onCancel={() => setPendingRemove(null)}
            />
        </aside>
    )
}

/**
 * One Add control, two destinations — same menu contract as the studio header's
 * overflow menu: `aria-haspopup="menu"` over a real `role="menu"`, closing on
 * item choice, outside mousedown, and Escape (which hands focus back to the
 * trigger). The Button primitive is not a forwardRef, so the trigger is
 * refocused through the menu root rather than a ref on the component.
 */
function AddMenu({ disabled, onAddCards, onAddLorebook }: { disabled: boolean; onAddCards: () => void; onAddLorebook: () => void }) {
    useFeatureFlags()
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    // A menu left open when the shelf turns read-only closes with it.
    if (disabled && open) setOpen(false)

    useEffect(() => {
        if (!open) return
        const onPointerDown = (event: MouseEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            setOpen(false)
            rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="codex-add"]')?.focus()
        }
        document.addEventListener('mousedown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('mousedown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown)
        }
    }, [open])

    const item =
        'flex h-8 w-full cursor-pointer items-center gap-2 whitespace-nowrap rounded-xs border-none bg-transparent px-2 text-left font-ui text-label text-parchment-100 transition-colors hover:bg-parchment-50/[.06]'

    // Activating a row unmounts it, so focus has to be handed back explicitly
    // or it falls to <body>.
    const runItem = (action: () => void) => {
        // Button does not forward a ref; the trigger is the only testid'd
        // button inside this root.
        rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="codex-add"]')?.focus()
        setOpen(false)
        action()
    }

    return (
        <div ref={rootRef} className="relative">
            <Button
                variant="secondary"
                size="sm"
                iconLeft={<Icon icon={Plus} size={14} />}
                aria-haspopup="menu"
                aria-expanded={open}
                disabled={disabled}
                onClick={() => setOpen((value) => !value)}
                data-testid="codex-add"
            >
                {t('novelEditor.codex.add')}
            </Button>
            {open && (
                <div
                    role="menu"
                    aria-label={t('novelEditor.codex.add')}
                    className="absolute right-0 top-[calc(100%+4px)] z-40 flex min-w-[170px] flex-col rounded-md border border-parchment-50/10 bg-ink-700 p-1 shadow-lg"
                >
                    <button
                        type="button"
                        role="menuitem"
                        className={item}
                        onClick={() => runItem(onAddCards)}
                    >
                        <Icon icon={LayoutGrid} size={14} className="shrink-0 text-parchment-300" />
                        {t('novelEditor.codex.addCards')}
                    </button>
                    {isLorebooksFeatureEnabled() && <button
                        type="button"
                        role="menuitem"
                        className={item}
                        onClick={() => runItem(onAddLorebook)}
                    >
                        <Icon icon={BookMarked} size={14} className="shrink-0 text-parchment-300" />
                        {t('novelEditor.codex.addLorebook')}
                    </button>}
                </div>
            )}
        </div>
    )
}

function matches(entry: CodexEntry, query: string): boolean {
    return entry.label.toLowerCase().includes(query) || entry.description.toLowerCase().includes(query)
}

function groupTone(kind: StoryCardKind): 'ember' | 'arcane' {
    return kind === 'world' || kind === 'lorebook' || kind === 'lorebook_entry' ? 'arcane' : 'ember'
}
