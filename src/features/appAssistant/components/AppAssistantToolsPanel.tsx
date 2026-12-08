import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Input, Select, SwitchRow } from '@/ui/primitives'
import type { AppAssistantTools, AppContentHit, AppToolCapabilities, AssistantContentKind, AssistantSource, AssistantToolsets } from '@/shared/types/appAssistantTools.types'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isContentTypeFeatureEnabled } from '@/shared/featureFlags'

export interface AppAssistantToolsPanelProps {
    policy: AppAssistantTools; capabilities: AppToolCapabilities | null; disabled?: boolean; loading?: boolean; failed?: boolean
    onChange: (policy: AppAssistantTools) => void
    onSearch?: (kind: AssistantContentKind, query: string, signal: AbortSignal) => Promise<AppContentHit[]>
    onScenes?: (storyId: string, signal: AbortSignal) => Promise<Array<{ id: string; title: string }>>
    novels?: Array<{ id: string; title: string }>
}
const CARD_KINDS = ['character','persona','world','item','adventure_template'] as const
const TOOLSET_SOURCES: Record<keyof AssistantToolsets, AssistantSource> = {
    guide_read: 'guide',
    cards_read: 'library',
    cards_edit: 'library',
    lorebooks_read: 'lorebooks',
    lorebooks_edit: 'lorebooks',
    resources_read: 'resources',
    novels_read: 'novels',
    conversations_read: 'conversations',
}
const TOOLSETS = Object.keys(TOOLSET_SOURCES) as Array<keyof AssistantToolsets>

export function AppAssistantToolsPanel({ policy, capabilities, disabled, loading, failed, onChange, onSearch, onScenes, novels = [] }: AppAssistantToolsPanelProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const copy = (key: string, values?: Record<string, unknown>) => t('appAssistantTools.' + key, values)
    const [query, setQuery] = useState(''), [kind, setKind] = useState<AssistantContentKind>('character')
    const [hits, setHits] = useState<AppContentHit[]>([]), [searching, setSearching] = useState(false), [error, setError] = useState(false)
    const searchRequest = useRef<AbortController | null>(null)
    const [book, setBook] = useState(policy.novel_scope?.story_id ?? ''), [scenes, setScenes] = useState<Array<{ id: string; title: string }>>([])
    const [sceneState, setSceneState] = useState<'idle' | 'loading' | 'failed'>('idle')
    useEffect(() => {
        setSearching(false)
        return () => searchRequest.current?.abort()
    }, [onSearch])
    useEffect(() => {
        if (!book || !onScenes) return
        const controller = new AbortController()
        setSceneState('loading')
        void onScenes(book, controller.signal).then(value => {
            if (!controller.signal.aborted) { setScenes(value); setSceneState('idle') }
        }).catch(() => { if (!controller.signal.aborted) { setScenes([]); setSceneState('failed') } })
        return () => controller.abort()
    }, [book, onScenes])
    const busy = Boolean(disabled || loading)
    const eligible = (id: keyof AssistantToolsets) => {
        const source = TOOLSET_SOURCES[id]
        if (!capabilities?.sources.includes(source) || !policy.sources.includes(source)) return false
        if (id === 'cards_edit') return policy.toolsets.cards_read && capabilities.cards_edit
        if (id === 'lorebooks_edit') return policy.toolsets.lorebooks_read && capabilities.lorebooks_edit
        return true
    }
    const editKinds: AssistantContentKind[] = [
        ...(eligible('cards_edit') && policy.toolsets.cards_edit ? CARD_KINDS.filter(type => isContentTypeFeatureEnabled(type)) : []),
        ...(eligible('lorebooks_edit') && policy.toolsets.lorebooks_edit ? ['lorebook' as const] : []),
    ]
    const searchKind = editKinds.includes(kind) ? kind : editKinds[0] ?? 'character'
    const toggle = (id: keyof AssistantToolsets, checked: boolean) => {
        const toolsets = { ...policy.toolsets, [id]: checked }
        if (id === 'cards_read' && !checked) toolsets.cards_edit = false
        if (id === 'lorebooks_read' && !checked) toolsets.lorebooks_edit = false
        const editing = policy.target ? policy.target.kind === 'lorebook'
            ? toolsets.lorebooks_read && toolsets.lorebooks_edit : toolsets.cards_read && toolsets.cards_edit
            : toolsets.cards_edit || toolsets.lorebooks_edit
        onChange({ ...policy, toolsets, ...(!editing ? { mode: 'ask' as const, target: null } : {}) })
    }
    const search = () => {
        if (!onSearch || searching) return
        searchRequest.current?.abort()
        const controller = new AbortController(); searchRequest.current = controller
        setSearching(true); setError(false)
        void onSearch(searchKind, query, controller.signal).then(value => {
            if (!controller.signal.aborted) setHits(value)
        }).catch(() => { if (!controller.signal.aborted) setError(true) }).finally(() => {
            if (!controller.signal.aborted && searchRequest.current === controller) setSearching(false)
        })
    }
    return <section aria-label={copy('title')} className="space-y-3">
        <SwitchRow label={copy('enabled')} description={copy('enabledHelp')} checked={policy.enabled}
            disabled={busy || !capabilities?.enabled} onChange={enabled => onChange({ ...policy, enabled, mode: 'ask', target: null })} />
        {loading && <p role="status" className="font-ui text-caption text-parchment-400">{copy('loading')}</p>}
        {failed && <p role="alert" className="font-ui text-caption text-parchment-300">{copy('failed')}</p>}
        {!loading && !failed && capabilities && !capabilities.enabled && <p className="font-ui text-caption text-parchment-400">{copy('unavailable')}</p>}
        {policy.enabled && <>
            {TOOLSETS.map(id => {
                const available = eligible(id)
                return <SwitchRow key={id} label={copy(id)} checked={policy.toolsets[id] ?? false} disabled={busy || !available}
                    description={available ? undefined : copy('readDependency')} onChange={checked => toggle(id, checked)} />
            })}
            <p className="font-ui text-caption text-parchment-300">{copy('novelReadOnly')}</p>
            {editKinds.length > 0 && <Field label={copy('mode')}>
                <Select value={policy.mode} disabled={busy} onChange={mode => onChange({ ...policy, mode: mode as 'ask' | 'edit', target: null })}
                    options={[{ value: 'ask', label: copy('ask') }, { value: 'edit', label: copy('edit') }]} />
            </Field>}
            {policy.mode === 'edit' && <div className="space-y-3">
                <Field label={copy('target')}>
                    <Select value={policy.target ? policy.target.kind + ':' + (policy.target.id ?? '') : ''} placeholder={copy('choose')} disabled={busy}
                        options={[
                            ...editKinds.map(type => ({ value: type + ':', label: copy('create', { kind: copy('kinds.' + type) }) })),
                            ...hits.filter(hit => editKinds.includes(hit.ref.kind)).map(hit => ({ value: hit.ref.kind + ':' + hit.ref.id, label: copy('saved', { title: hit.title }) })),
                            ...(policy.target?.id && !hits.some(hit => hit.ref.id === policy.target?.id) ? [{ value: policy.target.kind + ':' + policy.target.id, label: copy('saved', { title: copy('kinds.' + policy.target.kind) }) }] : []),
                        ]} onChange={value => {
                            const [type, id] = value.split(':')
                            onChange({ ...policy, target: { kind: type as NonNullable<AppAssistantTools['target']>['kind'], id: id || null } })
                        }} />
                </Field>
                <Field label={copy('searchKind')}>
                    <Select value={searchKind} disabled={busy} onChange={value => { searchRequest.current?.abort(); setSearching(false); setKind(value as AssistantContentKind); setHits([]) }}
                        options={editKinds.map(type => ({ value: type, label: copy('kinds.' + type) }))} />
                </Field>
                <Field label={copy('searchTarget')}><Input value={query} disabled={busy} onChange={event => setQuery(event.target.value)} /></Field>
                <Button size="sm" variant="secondary" disabled={busy || searching} onClick={search}>{copy(searching ? 'searching' : 'search')}</Button>
                {error && <p role="alert" className="text-caption text-parchment-300">{copy('searchFailed')}</p>}
                {hits.map(hit => <Button key={hit.ref.kind + hit.ref.id} size="sm" variant="ghost" disabled={busy || !editKinds.includes(hit.ref.kind)}
                    onClick={() => onChange({ ...policy, target: { kind: hit.ref.kind as NonNullable<AppAssistantTools['target']>['kind'], id: hit.ref.id } })}>{hit.title}</Button>)}
            </div>}
            {eligible('novels_read') && policy.toolsets.novels_read && novels.length > 0 && <details>
                <summary className="cursor-pointer font-ui text-label text-parchment-200">{copy('scope')}</summary>
                <div className="mt-3 space-y-3">
                    <Field label={copy('novel')}><Select value={book} disabled={busy} placeholder={copy('whole')}
                        options={[{ value: '', label: copy('whole') }, ...novels.map(novel => ({ value: novel.id, label: novel.title }))]}
                        onChange={value => { setBook(value); setScenes([]); onChange({ ...policy, novel_scope: null }) }} /></Field>
                    {book && <Field label={copy('anchor')}><Select disabled={busy || sceneState === 'loading'} value={policy.novel_scope?.anchor_scene_id ?? ''} placeholder={copy('whole')}
                        options={[{ value: '', label: copy('whole') }, ...scenes.map(scene => ({ value: scene.id, label: scene.title }))]}
                        onChange={value => onChange({ ...policy, novel_scope: value ? { story_id: book, anchor_scene_id: value, reveal_policy: 'through_anchor' } : null })} /></Field>}
                    {book && sceneState !== 'idle' && <p role={sceneState === 'failed' ? 'alert' : 'status'} className="font-ui text-caption text-parchment-300">{copy(sceneState === 'failed' ? 'sceneFailed' : 'sceneLoading')}</p>}
                </div>
            </details>}
        </>}
    </section>
}
