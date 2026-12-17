import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Field, Select } from '@/ui/primitives'
import { TOOLSET_SOURCES } from '@/shared/types/appAssistantTools.types'
import type { AppAssistantTools, AppToolCapabilities, AssistantToolsets } from '@/shared/types/appAssistantTools.types'
import { groupAvailable } from '../toolCatalog'
import { AssistantToolGroup } from './AssistantToolGroup'

export interface AppAssistantToolsPanelProps {
    policy: AppAssistantTools; capabilities: AppToolCapabilities | null; disabled?: boolean; loading?: boolean; failed?: boolean
    onChange: (policy: AppAssistantTools) => void
    onScenes?: (storyId: string, signal: AbortSignal) => Promise<Array<{ id: string; title: string }>>
    novels?: Array<{ id: string; title: string }>
}

const TOOLSETS = Object.keys(TOOLSET_SOURCES) as Array<keyof AssistantToolsets>

export function AppAssistantToolsPanel({ policy, capabilities, disabled, loading, failed, onChange, onScenes, novels = [] }: AppAssistantToolsPanelProps) {
    const { t } = useTranslation()
    const copy = (key: string, values?: Record<string, unknown>) => t('appAssistantTools.' + key, values)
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
    const eligible = (id: keyof AssistantToolsets) => groupAvailable(id, policy, capabilities)
    const toggle = (id: keyof AssistantToolsets, checked: boolean) => {
        const toolsets = { ...policy.toolsets, [id]: checked }
        if (id === 'cards_read' && !checked) toolsets.cards_edit = false
        if (id === 'lorebooks_read' && !checked) toolsets.lorebooks_edit = false
        onChange({ ...policy, toolsets })
    }
    return <section aria-label={copy('title')} className="space-y-3">
        {loading && <p role="status" className="font-ui text-caption text-parchment-400">{copy('loading')}</p>}
        {failed && <p role="alert" className="font-ui text-caption text-parchment-300">{copy('failed')}</p>}
        {!loading && !failed && capabilities && !capabilities.enabled && <p className="font-ui text-caption text-parchment-400">{copy('unavailable')}</p>}
        {TOOLSETS.map(id => {
            const available = eligible(id)
            return <AssistantToolGroup key={id} group={id} policy={policy} available={capabilities ? available : null}
                disabled={busy || !available} description={capabilities?.enabled && !available ? copy('readDependency') : undefined}
                onChange={checked => toggle(id, checked)} />
        })}
        <p className="font-ui text-caption text-parchment-300">{copy('novelReadOnly')}</p>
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
