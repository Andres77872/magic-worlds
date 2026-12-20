import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plug } from 'lucide-react'
import { Button, Modal, SwitchRow } from '@/ui/primitives'
import type { ApiService } from '@/infrastructure/api'
import { studioReview } from '@/infrastructure/api/appAssistantToolsContract'
import { PendingImage } from '@/features/charaStudio/StudioImports'
import type { AppAssistantTools, AppToolCapabilities, AssistantToolsets, McpAccess, McpGroup, McpOperation } from '@/shared/types/appAssistantTools.types'
import { MCP_ONLY_GROUPS, TOOLSET_SOURCES } from '@/shared/types/appAssistantTools.types'
import { useAssistantPages } from '../hooks/useAssistantPages'
import { isMcpEditGroup, mcpDependencyMet, withoutMcpGroup } from '../toolCatalog'
import { AssistantPageControls } from './AssistantPageControls'
import { AssistantToolGroup } from './AssistantToolGroup'

type Api = Pick<ApiService, 'getMcpAccess' | 'saveMcpAccess' | 'listMcpOperations' | 'decideMcpOperation' | 'getMcpStudioPreview'>
type Group = keyof AssistantToolsets
type Props = { api: Api; policy: AppAssistantTools; capabilities: AppToolCapabilities; disabled?: boolean }

const groups = Object.keys(TOOLSET_SOURCES) as Group[]
const collectionGroups = ['collections_read', 'collections_edit', 'collection_members_edit'] as const
const isMcpOnly = (group: McpGroup): group is typeof MCP_ONLY_GROUPS[number] => (MCP_ONLY_GROUPS as readonly string[]).includes(group)

function useCopy() {
    const { t } = useTranslation()
    return (key: string) => t('appAssistantTools.mcp.' + key)
}

export function AssistantMcp(props: Props) {
    const copy = useCopy()
    const [open, setOpen] = useState(false)
    return <>
        <Button iconLeft={<Plug size={16} strokeWidth={1.75} />} full variant="secondary" disabled={props.disabled} onClick={() => setOpen(true)}>{copy('title')}</Button>
        {open && <Modal open title={copy('title')} onClose={() => setOpen(false)} size="lg">
            <Connections {...props} />
        </Modal>}
    </>
}

function Connections({ api, policy, capabilities, disabled }: Props) {
    const { t } = useTranslation()
    const copy = useCopy()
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
    // Accepting follows the edit groups it is shared with.
    const offered = (key: McpGroup) => key === 'changes_accept' || (isMcpOnly(key)
        ? policy.toolsets.cards_read && capabilities.sources.includes('library')
        : policy.toolsets[key] && capabilities.sources.includes(TOOLSET_SOURCES[key])
            && (key !== 'cards_edit' || capabilities.cards_edit) && (key !== 'lorebooks_edit' || capabilities.lorebooks_edit))
    const switchFor = (key: McpGroup) => {
        const checked = access?.groups.includes(key) ?? false
        const available = offered(key)
        const needs = !mcpDependencyMet(key, access?.groups ?? [])
        const unavailable = isMcpOnly(key) ? copy('needsCards') : copy('disabled')
        return <AssistantToolGroup key={key} mcp group={key} checked={checked}
            disabled={busy || disabled || !checked && (!available || needs)}
            description={!available ? unavailable : needs ? copy(key === 'changes_accept' ? 'needsEdit' : 'needsRead') : undefined}
            onChange={value => toggle(key, value)} />
    }
    return <div className="space-y-4 font-ui text-label text-parchment-200">
        <p>{copy('intro')}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-parchment-50">{copy('permissions')}</h3>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => {
                setDraft(undefined); setCurrent(undefined); setError(false); setSaved(false); setRevision(v => v + 1)
            }}>{copy('refresh')}</Button>
        </div>
        {error && <p role="alert">{copy('failed')}</p>}
        {saved && <p role="status">{copy('saved')}</p>}
        {!current && !error && <p role="status">{t('appAssistantTools.loading')}</p>}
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
            <p>{copy('review')}</p>
            <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={busy || disabled || !draft && !current.mixed} onClick={() => void save(access)}>{copy('save')}</Button>
                <Button variant="secondary" disabled={busy || disabled || (current.version > 0 && !current.groups.length)}
                    onClick={() => void save({ ...current, groups: [], novel_scope: null })}>{copy('revoke')}</Button>
            </div>
            {(current.mixed || current.groups.some(g => isMcpEditGroup(g) && (isMcpOnly(g) || policy.toolsets[g]))) &&
                <Reviews key={current.version + ':' + revision} api={api} disabled={busy || !!draft || !!disabled} />}
        </>}
    </div>
}

function Reviews({ api, disabled }: { api: Api; disabled: boolean }) {
    const copy = useCopy()
    const { t, i18n } = useTranslation()
    const load = useCallback((signal: AbortSignal, cursor?: string) => api.listMcpOperations(signal, cursor), [api])
    const page = useAssistantPages(load, { immediate: true })
    const rows = page.value?.operations
    const [confirmed, setConfirmed] = useState<string[]>([])
    const [preview, setPreview] = useState<string>()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(false)
    const decide = async (item: McpOperation, approve: boolean) => {
        setBusy(true); setError(false)
        try {
            const decided = await api.decideMcpOperation(item, approve, approve && confirmed.includes(item.review_hash))
            page.update(before => ({ ...before, operations: before.operations.flatMap(row =>
                row !== item ? [row] : decided ? [decided] : []) }))
        } catch { setError(true) } finally { setBusy(false) }
    }
    return <section className="space-y-3">
        <h3 className="font-semibold text-parchment-50">{copy('pending')}</h3>
        {(error || page.failed) && <p role="alert">{copy('failed')}</p>}
        {page.loading && <p role="status">{copy('loading')}</p>}
        {rows?.length === 0 && !page.loading && <p>{copy(page.previous || page.next ? 'emptyPage' : 'empty')}</p>}
        {rows?.map(row => {
            const image = studioReview(row)
            const deletes = row.changes.some(c => c.op === 'delete')
            const checked = confirmed.includes(row.review_hash)
            return <article key={row.review_hash} className="space-y-3 rounded-lg bg-ink-700 p-4">
                <h4 className="break-words font-semibold">{row.title ?? row.target.kind}</h4>
                <p className="break-all font-mono text-caption">{row.target.kind} · {row.target.id ?? copy('create')}</p>
                {image ? <div className="space-y-2">
                    <p>{t('charaStudio.imports.help')}</p>
                    <Button variant="secondary" size="sm" aria-expanded={preview === row.review_hash}
                        onClick={() => setPreview(preview === row.review_hash ? undefined : row.review_hash)}>
                        {t('charaStudio.imports.preview')} · {t('charaStudio.' + image.kind)} · {image.width} × {image.height}
                    </Button>
                    {preview === row.review_hash && <PendingImage api={api} item={row} />}
                </div> : row.group === 'cards_edit' && <p>{copy(row.target.id ? 'draft' : 'created')}</p>}
                {row.group === 'lorebooks_edit' && row.target.id && <p>{copy('lorebookDraft')}</p>}
                {(row.group === 'collections_edit' || row.group === 'collection_members_edit') && <p>{copy('organizes')}</p>}
                {row.expires_at && <p className="text-caption text-parchment-300">
                    {t('appAssistantTools.mcp.expires', { date: new Date(row.expires_at).toLocaleString(i18n.language) })}
                </p>}
                {!image && row.changes.map((change, index) => <div key={index} className="space-y-1">
                    <p className="break-all font-mono">{[change.op, change.id, change.field].filter(Boolean).join(' · ')}</p>
                    {(['before', 'after'] as const).map(key => <div key={key}>
                        <span className="text-caption text-parchment-300">{copy(key)}</span>
                        <pre dir="auto" className="whitespace-pre-wrap break-words rounded-md bg-ink-900 p-3 font-ui">{JSON.stringify(change[key], null, 2)}</pre>
                    </div>)}
                </div>)}
                {row.state === 'approved' ? <p role="status">{copy(row.decided_by === 'app' ? 'acceptedByApp' : 'approved')}</p> : deletes &&
                    <SwitchRow checked={checked} label={copy('confirm')} disabled={disabled || busy || page.loading}
                        onChange={value => setConfirmed(values => value ? [...values, row.review_hash] : values.filter(v => v !== row.review_hash))} />}
                <div className="flex flex-wrap gap-2">
                    {row.state === 'pending' && <Button variant="primary" disabled={busy || disabled || page.loading || deletes && !checked}
                        onClick={() => void decide(row, true)}>{copy('approve')}</Button>}
                    <Button variant="secondary" disabled={busy || disabled || page.loading} onClick={() => void decide(row, false)}>{copy('reject')}</Button>
                </div>
            </article>
        })}
        <AssistantPageControls number={page.number} previous={page.previous} next={page.next} disabled={busy || disabled || page.loading} />
    </section>
}
