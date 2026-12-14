import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Input, Select, SwitchRow } from '@/ui/primitives'
import { TOOLSET_SOURCES } from '@/shared/types/appAssistantTools.types'
import type { AppAssistantTools, AppContentPage, AppToolCapabilities, AssistantContentKind, AssistantToolsets } from '@/shared/types/appAssistantTools.types'
import { useAssistantPages } from '../hooks/useAssistantPages'
import { AssistantPageControls } from './AssistantPageControls'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isContentTypeFeatureEnabled } from '@/shared/featureFlags'

export interface AppAssistantToolsPanelProps {
    policy: AppAssistantTools; capabilities: AppToolCapabilities | null; disabled?: boolean; loading?: boolean; failed?: boolean
    onChange: (policy: AppAssistantTools) => void
    onSearch?: (kind: AssistantContentKind, query: string, signal: AbortSignal, cursor?: string) => Promise<AppContentPage>
    onScenes?: (storyId: string, signal: AbortSignal) => Promise<Array<{ id: string; title: string }>>
    novels?: Array<{ id: string; title: string }>
}
const CARD_KINDS = ['character','persona','world','item','adventure_template'] as const

const TOOLSETS = Object.keys(TOOLSET_SOURCES) as Array<keyof AssistantToolsets>

export function AppAssistantToolsPanel({ policy, capabilities, disabled, loading, failed, onChange, onSearch, onScenes, novels = [] }: AppAssistantToolsPanelProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const copy = (key: string, values?: Record<string, unknown>) => t('appAssistantTools.' + key, values)
    const [query, setQuery] = useState(''), [kind, setKind] = useState<AssistantContentKind>('character')
    const [book, setBook] = useState(policy.novel_scope?.story_id ?? '')
    const [sceneList, setSceneList] = useState<{ book: string; scenes: Array<{ id: string; title: string }> | null }>()
    const scenes = sceneList?.book === book ? sceneList.scenes : undefined
    const sceneState = scenes === null ? 'failed' : book && onScenes && !scenes ? 'loading' : 'idle'
    useEffect(() => {
        if (!book || !onScenes) return
        const controller = new AbortController()
        void onScenes(book, controller.signal).then(value => {
            if (!controller.signal.aborted) setSceneList({ book, scenes: value })
        }).catch(() => { if (!controller.signal.aborted) setSceneList({ book, scenes: null }) })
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
    const load = useCallback(async (signal: AbortSignal, cursor?: string) => {
        if (!onSearch) throw new Error('Missing assistant search')
        return onSearch(searchKind, query, signal, cursor)
    }, [onSearch, searchKind, query])
    const page = useAssistantPages(load)
    const hits = page.value?.items ?? []
    const [selection, setSelection] = useState<AppContentPage['items'][number]>()
    const selectedTitle = selection && selection.ref.kind === policy.target?.kind && selection.ref.id === policy.target.id
        ? selection.title : undefined
    function choose(type: string, id: string) {
        setSelection(hits.find(hit => hit.ref.kind === type && hit.ref.id === id))
        onChange({ ...policy, target: { kind: type as NonNullable<AppAssistantTools['target']>['kind'], id: id || null } })
    }
    const toggle = (id: keyof AssistantToolsets, checked: boolean) => {
        const toolsets = { ...policy.toolsets, [id]: checked }
        if (id === 'cards_read' && !checked) toolsets.cards_edit = false
        if (id === 'lorebooks_read' && !checked) toolsets.lorebooks_edit = false
        const editing = policy.target ? policy.target.kind === 'lorebook'
            ? toolsets.lorebooks_read && toolsets.lorebooks_edit : toolsets.cards_read && toolsets.cards_edit
            : toolsets.cards_edit || toolsets.lorebooks_edit
        onChange({ ...policy, toolsets, ...(!editing ? { mode: 'ask' as const, target: null } : {}) })
    }
    return <section aria-label={copy('title')} className="space-y-3">
        {loading && <p role="status" className="font-ui text-caption text-parchment-400">{copy('loading')}</p>}
        {failed && <p role="alert" className="font-ui text-caption text-parchment-300">{copy('failed')}</p>}
        {!loading && !failed && capabilities && !capabilities.enabled && <p className="font-ui text-caption text-parchment-400">{copy('unavailable')}</p>}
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
                        ...(policy.target?.id && !hits.some(hit => hit.ref.kind === policy.target?.kind && hit.ref.id === policy.target.id)
                            ? [{ value: policy.target.kind + ':' + policy.target.id, label: copy('saved', { title: selectedTitle ?? copy('kinds.' + policy.target.kind) }) }] : []),
                    ]} onChange={value => {
                        const [type, id] = value.split(':')
                        choose(type, id)
                    }} />
            </Field>
            <Field label={copy('searchKind')}>
                <Select value={searchKind} disabled={busy} onChange={value => setKind(value as AssistantContentKind)}
                    options={editKinds.map(type => ({ value: type, label: copy('kinds.' + type) }))} />
            </Field>
            <Field label={copy('searchTarget')}><Input value={query} disabled={busy} onChange={event => setQuery(event.target.value)} /></Field>
            <Button size="sm" variant="secondary" disabled={busy || page.loading || !onSearch} onClick={page.start}>{copy(page.loading ? 'searching' : 'search')}</Button>
            {page.failed && <p role="alert" className="text-caption text-parchment-300">{copy('searchFailed')}</p>}
            {page.value && !page.loading && !page.failed && (
                !page.value.coverage.complete && !page.next
                    ? <p role="status">{copy('partial')}</p>
                    : !hits.length && !page.next && <p role="status">{copy('noResults')}</p>
            )}
            <div className="flex flex-col gap-1" aria-busy={page.loading}>
                {hits.map(hit => <Button key={hit.ref.kind + hit.ref.id} size="sm" variant="ghost" disabled={busy || page.loading || !editKinds.includes(hit.ref.kind)}
                    onClick={() => choose(hit.ref.kind, hit.ref.id)}>
                    <span className="min-w-0 truncate">{hit.title}</span>
                </Button>)}
            </div>
            <AssistantPageControls number={page.number} previous={page.previous} next={page.next} disabled={busy || page.loading} />
        </div>}
        {eligible('novels_read') && policy.toolsets.novels_read && novels.length > 0 && <details>
            <summary className="cursor-pointer font-ui text-label text-parchment-200">{copy('scope')}</summary>
            <div className="mt-3 space-y-3">
                <p className="text-caption text-parchment-300">{copy('scopeHint')}</p>
                <Field label={copy('novel')}><Select value={book} disabled={busy} placeholder={copy('whole')}
                    options={[{ value: '', label: copy('whole') }, ...novels.map(novel => ({ value: novel.id, label: novel.title }))]}
                    onChange={value => { setBook(value); setSceneList(undefined); onChange({ ...policy, novel_scope: null }) }} /></Field>
                {book && <Field label={copy('anchor')}><Select disabled={busy || sceneState === 'loading'} value={policy.novel_scope?.anchor_scene_id ?? ''} placeholder={copy('whole')}
                    options={[{ value: '', label: copy('whole') }, ...(scenes ?? []).map(scene => ({ value: scene.id, label: scene.title }))]}
                    onChange={value => onChange({ ...policy, novel_scope: value ? { story_id: book, anchor_scene_id: value, reveal_policy: 'through_anchor' } : null })} /></Field>}
                {book && sceneState !== 'idle' && <p role={sceneState === 'failed' ? 'alert' : 'status'} className="font-ui text-caption text-parchment-300">{copy(sceneState === 'failed' ? 'sceneFailed' : 'sceneLoading')}</p>}
            </div>
        </details>}
    </section>
}
