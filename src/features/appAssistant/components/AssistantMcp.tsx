import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCheck, Clock3, Inbox, Layers, Plug, RefreshCw, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { isPageVisible } from '@/app/hooks/usePageFocus'
import { Button, Callout, Chip, Icon, IconButton, Modal, SegmentedControl } from '@/ui/primitives'
import type { ApiService } from '@/infrastructure/api'
import { McpReviewCard } from './McpReviewCard'
import type { AppAssistantTools, AppToolCapabilities, AssistantToolsets, McpAccess, McpGroup, McpOperation } from '@/shared/types/appAssistantTools.types'
import { MCP_ONLY_GROUPS, TOOLSET_SOURCES } from '@/shared/types/appAssistantTools.types'
import { useAssistantPages } from '../hooks/useAssistantPages'
import { isMcpEditGroup, mcpDependencyMet, withoutMcpGroup } from '../toolCatalog'
import { AssistantPageControls } from './AssistantPageControls'
import { AssistantToolGroup } from './AssistantToolGroup'

type Api = Pick<ApiService, 'getMcpAccess' | 'saveMcpAccess' | 'listMcpOperations' | 'decideMcpOperation' | 'getMcpStudioPreview' | 'getMcpResourcePreview'>
type Group = keyof AssistantToolsets
type Props = { api: Api; policy: AppAssistantTools; capabilities: AppToolCapabilities; disabled?: boolean; workspaceName?: string }

const groups = Object.keys(TOOLSET_SOURCES) as Group[]
const collectionGroups = ['collections_read', 'collections_edit', 'collection_members_edit'] as const
// A connected app can stage, apply or withdraw changes while this list is open. Bounds its
// background reads to one small page a minute for each open list, and only while the tab shows.
export const REVIEW_REFRESH_MS = 60_000
const isMcpOnly = (group: McpGroup): group is typeof MCP_ONLY_GROUPS[number] => (MCP_ONLY_GROUPS as readonly string[]).includes(group)

function useCopy() {
    const { t } = useTranslation()
    return (key: string) => t('appAssistantTools.mcp.' + key)
}

export function AssistantMcp(props: Props) {
    const copy = useCopy()
    const [open, setOpen] = useState(false)
    return <>
        <Button iconLeft={<Icon icon={Plug} size={16} />} full variant="secondary" disabled={props.disabled} onClick={() => setOpen(true)}>{copy('title')}</Button>
        {open && <Connections {...props} onClose={() => setOpen(false)} />}
    </>
}

function Connections({ api, policy, capabilities, disabled, workspaceName, onClose }: Props & { onClose: () => void }) {
    const { t } = useTranslation()
    const copy = useCopy()
    const [view, setView] = useState<'changes' | 'permissions'>()
    const [revision, setRevision] = useState(0)
    const [current, setCurrent] = useState<McpAccess>()
    const [draft, setDraft] = useState<McpAccess>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(false)
    const [saved, setSaved] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        void api.getMcpAccess(controller.signal).then(value => {
            if (!controller.signal.aborted) setCurrent(value)
        }).catch(() => { if (!controller.signal.aborted) setError(true) })
        return () => controller.abort()
    }, [api, revision])
    const access = draft ?? current
    const scope = policy.novel_scope?.reveal_policy === 'through_anchor' ? policy.novel_scope : null
    const scopeChanged = scope?.story_id !== access?.novel_scope?.story_id
        || scope?.anchor_scene_id !== access?.novel_scope?.anchor_scene_id
    const edit = (next: McpAccess) => { setDraft(next); setSaved(false) }
    const save = async (value: McpAccess) => {
        if (busy) return
        setBusy(true); setError(false); setSaved(false)
        try {
            setCurrent(await api.saveMcpAccess(value))
            setDraft(undefined); setSaved(true)
        } catch { setError(true) } finally { setBusy(false) }
    }
    const toggle = (key: McpGroup, checked: boolean) => {
        if (!access) return
        const next = checked ? [...access.groups, key] : withoutMcpGroup(access.groups, key)
        edit({ ...access, groups: next, novel_scope: !next.includes('novels_read') ? null
            : key === 'novels_read' ? scope : access.novel_scope })
    }
    // Collection groups have no Assistant switch, but listing a collection names its cards.
    // Creating resources follows resource reading. Accepting follows the edit groups it is shared with.
    const offered = (key: McpGroup) => key === 'changes_accept' || (key === 'resources_create'
        ? policy.toolsets.resources_read && capabilities.sources.includes('resources')
        : isMcpOnly(key) ? policy.toolsets.cards_read && capabilities.sources.includes('library')
        : policy.toolsets[key] && capabilities.sources.includes(TOOLSET_SOURCES[key])
            && (key !== 'cards_edit' || capabilities.cards_edit) && (key !== 'lorebooks_edit' || capabilities.lorebooks_edit))
    const switchFor = (key: McpGroup) => {
        const checked = access?.groups.includes(key) ?? false
        const available = offered(key)
        const needs = !mcpDependencyMet(key, access?.groups ?? [])
        const unavailable = key === 'resources_create' ? copy('needsResources') : isMcpOnly(key) ? copy('needsCards') : copy('disabled')
        return <AssistantToolGroup key={key} mcp group={key} checked={checked}
            disabled={busy || disabled || !checked && (!available || needs)}
            description={!available ? unavailable : needs ? copy(key === 'changes_accept' ? 'needsEdit' : 'needsRead') : undefined}
            onChange={value => toggle(key, value)} />
    }
    const canReview = current && (current.mixed || current.groups.some(g => isMcpEditGroup(g) && (isMcpOnly(g) || policy.toolsets[g])))
    const section = canReview ? view ?? 'changes' : 'permissions'
    const permissions = <>
        <p className="text-sm">{copy('intro')}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-parchment-50">{copy('permissions')}</h3>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => {
                setDraft(undefined); setCurrent(undefined); setError(false); setSaved(false); setRevision(v => v + 1)
            }}>{copy('refresh')}</Button>
        </div>
        {error && <p role="alert">{copy('failed')}</p>}
        {current && access && <>
            {current.mixed && <p className="text-amber-500">{copy('mixed')}</p>}
            <div className="grid items-start gap-2 sm:grid-cols-2">
                {groups.map(switchFor)}
            </div>
            <section aria-labelledby="mcp-collections" className="space-y-2">
                <h4 id="mcp-collections" className="font-semibold text-parchment-50">{copy('collections')}</h4>
                <p>{copy('collectionsHint')}</p>
                <div className="grid items-start gap-2 sm:grid-cols-2">
                    {collectionGroups.map(switchFor)}
                </div>
            </section>
            <section aria-labelledby="mcp-resources" className="space-y-2">
                <h4 id="mcp-resources" className="font-semibold text-parchment-50">{copy('resources')}</h4>
                <p>{copy('resourcesHint')}</p>
                <div className="grid items-start gap-2 sm:grid-cols-2">
                    {switchFor('resources_create')}
                </div>
            </section>
            <section aria-labelledby="mcp-accept" className="space-y-2">
                <h4 id="mcp-accept" className="font-semibold text-parchment-50">{copy('accepting')}</h4>
                <p>{copy('acceptingHint')}</p>
                <div className="grid items-start gap-2 sm:grid-cols-2">
                    {switchFor('changes_accept')}
                </div>
            </section>
            {access.groups.includes('novels_read') && <div className="space-y-2">
                <p>{access.novel_scope ? copy('boundary') : copy('allNovels')}</p>
                {access.novel_scope && <p className="break-all font-mono text-caption">
                    {access.novel_scope.story_id} · {access.novel_scope.anchor_scene_id}
                </p>}
                {scopeChanged && <Button size="sm" variant="secondary" className="max-w-full" disabled={busy || disabled}
                    onClick={() => edit({ ...access, novel_scope: scope })}>
                    <span className="whitespace-normal">{copy(scope ? 'sameScope' : 'shareAllNovels')}</span>
                </Button>}
            </div>}
            <Callout tone="warning" icon={<Icon icon={TriangleAlert} />}>{copy('review')}</Callout>
            <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={busy || disabled || !draft && !current.mixed} onClick={() => void save(access)}>{copy('save')}</Button>
                {draft && <Button variant="ghost" disabled={busy} onClick={() => { setDraft(undefined); setError(false) }}>{copy('discard')}</Button>}
                <Button variant="secondary" disabled={busy || disabled || (current.version > 0 && !current.groups.length)}
                    onClick={() => void save({ ...current, groups: [], novel_scope: null })}>{copy('revoke')}</Button>
            </div>
        </>}
    </>

    return <Modal open title={copy('title')} icon={<Icon icon={Plug} className="text-arcane-300" />}
        onClose={() => { if (!busy) onClose() }} size="lg" className="max-w-3xl!">
        <div className="space-y-4 font-ui text-label text-parchment-200">
            <div className="flex flex-wrap items-center justify-between gap-2 empty:hidden">
                {canReview && <SegmentedControl aria-label={copy('title')} showLabels value={section}
                    onChange={value => { if (!busy) setView(value) }}
                    options={[
                        { value: 'changes', label: copy('changes'), icon: <Icon icon={Inbox} size={16} /> },
                        { value: 'permissions', label: copy('settings'), icon: <Icon icon={SlidersHorizontal} size={16} /> },
                    ]} />}
                {workspaceName && <p className="flex min-w-0 items-center gap-2 text-parchment-200">
                    <Icon icon={Layers} size={15} className="shrink-0" /><bdi className="wrap-anywhere">{workspaceName}</bdi>
                </p>}
            </div>
            {saved && <Callout tone="success" role="status" icon={<Icon icon={CheckCheck} />}>
                <p className="font-semibold text-parchment-50">{copy('saved')}</p>
                <p>{copy('savedNext')}</p>
            </Callout>}
            {!current && !error ? <p role="status">{t('appAssistantTools.loading')}</p>
                : section === 'permissions' ? permissions : <>
                    {draft && <Callout tone="warning">{copy('unsaved')}</Callout>}
                    <Reviews api={api} onBusy={setBusy} disabled={busy || !!draft || !!disabled} />
                </>}
        </div>
    </Modal>
}

function Reviews({ api, disabled, onBusy }: { api: Api; disabled: boolean; onBusy: (busy: boolean) => void }) {
    const copy = useCopy()
    const [pendingOnly, setPendingOnly] = useState(true)
    const [expanded, setExpanded] = useState<string>()
    const [notice, setNotice] = useState<string>()
    const [deciding, setDeciding] = useState(false)
    const feedback = useRef<HTMLParagraphElement>(null)
    const load = useCallback((signal: AbortSignal, cursor?: string) =>
        api.listMcpOperations(signal, cursor, { pendingOnly }), [api, pendingOnly])
    const page = useAssistantPages(load, { immediate: true })
    const rows = page.value?.operations
    const active = expanded ?? (rows?.length === 1 ? rows[0].review_hash : undefined)
    const blocked = disabled || page.loading
    // Only a background read takes the open change away: every action here closes it first.
    const gone = !!expanded && !!rows && !page.loading && !rows.some(row => row.review_hash === expanded)

    useEffect(() => {
        if (notice) feedback.current?.focus()
    }, [notice])

    // Read the page on screen again when the author comes back and while they watch. It never
    // interrupts a decision, and unsaved permission edits live outside this list.
    const live = !!rows && !page.loading && !deciding
    const { refresh } = page
    useEffect(() => {
        if (!live) return
        const update = () => { if (isPageVisible()) refresh() }
        const timer = window.setInterval(update, REVIEW_REFRESH_MS)
        window.addEventListener('focus', update)
        document.addEventListener('visibilitychange', update)
        return () => {
            window.clearInterval(timer)
            window.removeEventListener('focus', update)
            document.removeEventListener('visibilitychange', update)
        }
    }, [live, refresh])

    const reset = () => { setExpanded(undefined); setNotice(undefined) }
    const decided = (item: McpOperation, next: McpOperation | 'saved' | null) => {
        // A saved change leaves the queue. Only an older server returns one that still waits.
        const waiting = next && next !== 'saved' ? next : null
        page.update(before => ({ ...before, operations: before.operations.flatMap(row =>
            row !== item ? [row] : waiting && !pendingOnly ? [waiting] : []) }))
        setExpanded('')
        setNotice(next === 'saved' ? 'applied' : !next ? 'rejected' : next.decided_by === 'app' ? 'acceptedByApp' : 'approved')
    }

    return <section aria-label={copy('pending')} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
            <Chip active={pendingOnly} aria-pressed={pendingOnly} className="min-h-11" icon={<Icon icon={Clock3} size={15} className="hidden sm:block" />}
                disabled={disabled} onClick={() => { reset(); setPendingOnly(true) }}>{copy('pendingOnly')}</Chip>
            <Chip active={!pendingOnly} aria-pressed={!pendingOnly} className="min-h-11"
                disabled={disabled} onClick={() => { reset(); setPendingOnly(false) }}>{copy('allOpen')}</Chip>
            <IconButton label={copy('refresh')} size="lg" className="ml-auto" disabled={blocked}
                onClick={() => { reset(); page.start() }}><Icon icon={RefreshCw} className={page.loading ? 'animate-spin' : ''} /></IconButton>
        </div>
        {rows?.some(row => row.review_hash === active && row.state === 'pending') &&
            <p className="text-sm text-parchment-200">{copy('explain')}</p>}
        {notice && <Callout tone="success" icon={<Icon icon={CheckCheck} />}>
            <p role="status" ref={feedback} tabIndex={-1}>{copy(notice)}</p>
        </Callout>}
        {gone && <Callout tone="info" role="status">{copy('goneElsewhere')}</Callout>}
        {page.failed && <Callout tone="warning" role="alert">{copy('failedLoad')}</Callout>}
        {page.loading && <p role="status">{copy('loading')}</p>}
        {rows?.length === 0 && !page.loading && !page.failed && <div className="rounded-xl bg-ink-800 p-6 text-center">
            <Icon icon={Inbox} size={26} className="mx-auto mb-2 text-parchment-300" />
            <p role="status" className="text-body font-semibold text-parchment-50">{copy(page.previous || page.next ? 'emptyPage' : pendingOnly ? 'empty' : 'emptyAll')}</p>
            {pendingOnly && !page.previous && !page.next && <p className="mt-1 text-label">{copy('emptyHint')}</p>}
        </div>}
        {!page.loading && !!rows?.length && <div className="divide-y divide-line-faint border-y border-line-faint">
            {rows.map(item => <McpReviewCard key={item.preparation_id + item.review_hash}
                api={api} item={item} disabled={blocked || !!page.failed} onDecision={next => decided(item, next)}
                onBusy={busy => { setDeciding(busy); onBusy(busy) }}
                expanded={!page.failed && active === item.review_hash} onToggle={() => {
                    setNotice(undefined)
                    setExpanded(active === item.review_hash ? '' : item.review_hash)
                }} />)}
        </div>}
        <AssistantPageControls number={page.number} disabled={blocked}
            previous={page.previous && (() => { reset(); page.previous?.() })}
            next={page.next && (() => { reset(); page.next?.() })} />
    </section>
}
