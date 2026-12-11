import { useEffect,useImperativeHandle,useMemo,useRef,useState, type ReactNode,type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, MessageSquareText, SlidersHorizontal, SquarePen, Wand2 } from 'lucide-react'
import type { StoryOutline } from '@/shared/types/storyStudio.types'
import type { StoryAnnotationSelection } from '@/shared/types/storyAnnotation.types'
import type { NovelAssistantRecord } from '@/shared/types/storyAssistant.types'
import { AssistantBanner } from '@/features/creation/common/components/assistant/AssistantBanner'
import { AssistantComposer } from '@/features/creation/common/components/assistant/AssistantComposer'
import { AssistantMessageList } from '@/features/creation/common/components/assistant/AssistantMessageList'
import { ConversationMenu } from '@/features/creation/common/components/assistant/ConversationMenu'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { useResolvedProfile } from '@/shared/ai/resolvedProfile'
import { Badge, Button, Callout, Card, Chip, Drawer, Eyebrow, Field, Icon, IconButton, Input } from '@/ui/primitives'
import { downloadBlob, safeFilename } from '@/utils/download'
import { useNovelAssistant } from '../hooks/useNovelAssistant'
import type { NovelAssistantSource } from '../hooks/useNovelAssistantSource'
import type { StoryWorkspace } from '../hooks/useStoryWorkspace'
import { NovelAssistantSourceFields } from './NovelAssistantSourceFields'
import { NovelAssistantActions } from './NovelAssistantActions'
import { NovelAssistantScope } from './NovelAssistantScope'
import { ASSISTANT_STARTERS, applyAssistantStarter } from '../utils/assistantStarters'
import { NovelAssistantPreferences,type AssistantPreferencesApi } from './NovelAssistantPreferences'
import { NovelAssistantPresets,type AssistantPresetsApi } from './NovelAssistantPresets'
import { NovelPresetProvenance } from './NovelPresetProvenance'
import { NovelAssistantTurnReview } from './NovelAssistantTurnReview'
import { NovelAssistantEvidence } from './NovelAssistantEvidence'
import { NovelRefinementSummary } from './NovelRefinementSummary'
import {activeAssistantPreset, initialAssistantSettings, withoutAction, canRetireAssistantDraft, profileAssistantLimits, withProfileLimits} from '../persistence/assistantDraftJournal'
import { NovelAssistantRequestState } from './NovelAssistantRequestState'
import type {StoryGeneration} from '@/shared'
import type {StoryVariantRecord} from '@/shared/types/storyVariant.types'
import type { PlanItems } from '../hooks/usePlanItems'
import type { BulkScenes } from './NovelBulkScenes'
import type { SceneSummaryWriter } from './NovelAssistantSummaries'
import type { NovelCopyWriter } from './NovelAssistantCopy'
import type { SuggestionsTogether } from '../hooks/useSuggestionsTogether'

interface Props {
    open: boolean; onClose: () => void; source: NovelAssistantSource; workspace: StoryWorkspace; story: StoryOutline
    anchorSceneId: string; selection: StoryAnnotationSelection | null; readOnly: boolean; onAuthRequired: () => void
    onReviewSuggestion?: (record: NovelAssistantRecord, signal: AbortSignal) => Promise<boolean>
    onAuthorVersions?: (generation:StoryGeneration,startEditing:boolean)=>void
    facts?: PlanItems<'fact'>
    tasks?: PlanItems<'task'>
    /** The novel's stash, where a suggestion is saved for reuse; absent where it cannot change. */
    stash?: PlanItems<'stash'>
    /** Applies a reply's proposed outline changes; absent where the outline cannot change. */
    structure?: BulkScenes
    /** Saves a reply's scene summaries as scene summaries; absent where scene details cannot change. */
    summaries?: SceneSummaryWriter
    /** Opens the outline import with a reply's chapter plan (S18); absent where the outline cannot change. */
    outline?: (text: string) => void
    /** Saves a reviewed blurb or synopsis as the novel's description or synopsis (A26); absent where the novel's details cannot change. */
    copy?: NovelCopyWriter
    /** The novel's Codex reference labels, to show which @references a proposal keeps (A10). */
    referenceLabels?: readonly string[]
    /** Accepts the latest suggestion of several scenes as one manuscript change; absent where the manuscript cannot change. */
    together?: SuggestionsTogether
}
export interface NovelAssistantHandle {
    refineGeneration:(generation:StoryGeneration,signal:AbortSignal,selection?:StoryAnnotationSelection|null)=>Promise<boolean>
    refineVariant:(record:StoryVariantRecord,signal:AbortSignal)=>Promise<boolean>
    preserve:()=>boolean
    primeTarget:(sceneId:string,selection:StoryAnnotationSelection|null)=>void
    /** Primes a reviewed Summary request over these scenes; the drawer shows why when it cannot. */
    refreshSummaries:(sceneIds:string[],book:boolean,fromSummaries?:boolean)=>boolean
}
export function NovelAssistantDrawer({ref,...props}: Props&{ref?:Ref<NovelAssistantHandle>}) {
    const model = useNovelAssistant(props)
    const [focusRevision,setFocusRevision]=useState(0)
    useImperativeHandle(ref,()=>({refineGeneration:async(generation,signal,selection)=>{
        const ready=await model.refineGeneration(generation,signal,selection)
        if(ready)setFocusRevision(value=>value+1)
        return ready
    },refineVariant:async(record,signal)=>{
        const ready=await model.refineVariant(record,signal)
        if(ready)setFocusRevision(value=>value+1)
        return ready
    },refreshSummaries:(sceneIds,book,fromSummaries)=>{
        const ready=model.refreshSummaries(sceneIds,book,fromSummaries)
        if(ready)setFocusRevision(value=>value+1)
        return ready
    },preserve:model.preserve,primeTarget:(sceneId,selection)=>{
        if(model.draft.sequence===0&&!model.draft.message&&!model.draft.conversationId&&!model.draft.pending)
            model.save({settings:initialAssistantSettings(sceneId,selection)})
    }}),[model])
    // Reply preferences belong to the account; the workspace client only keeps a switch from writing through a stale view.
    const {workspace}=props
    const preferencesApi=useMemo<AssistantPreferencesApi>(()=>{
        const client=()=>{const api=workspace.isCurrent()?workspace.detachedApi():null;if(!api)throw new Error('Novel workspace changed');return api}
        return {get:(signal)=>client().getStoryAssistantPreferences({signal}),save:(preferences,version)=>client().saveStoryAssistantPreferences(preferences,version),
            clear:(version)=>client().clearStoryAssistantPreferences(version)}
    },[workspace])
    const presetsApi=useMemo<AssistantPresetsApi>(()=>{
        const client=()=>{const api=workspace.isCurrent()?workspace.detachedApi():null;if(!api)throw new Error('Novel workspace changed');return api}
        return {list:(signal)=>client().listStoryAssistantPresets({signal}),create:(id,name,definition)=>client().createStoryAssistantPreset(id,name,definition),
            update:(id,name,definition,revision)=>client().updateStoryAssistantPreset(id,name,definition,revision),
            setTrashed:(id,trashed,revision)=>client().setStoryAssistantPresetTrashed(id,trashed,revision),remove:(id,revision)=>client().deleteStoryAssistantPreset(id,revision)}
    },[workspace])
    return <NovelAssistantDrawerView {...props} focusRevision={focusRevision} model={model} preferencesApi={preferencesApi} presetsApi={presetsApi} onClose={() => { if(model.preserve()){model.close();props.onClose()} }} />
}
export function NovelAssistantDrawerView({ open, onClose, source, story, readOnly, model, onReviewSuggestion, onAuthorVersions, profileControl,focusRevision=0,facts,tasks,stash,structure,summaries,outline,copy,referenceLabels,together,preferencesApi,presetsApi }: Pick<Props, 'open' | 'onClose' | 'source' | 'story' | 'readOnly' | 'onReviewSuggestion' | 'onAuthorVersions' | 'facts' | 'tasks' | 'stash' | 'structure' | 'summaries' | 'outline' | 'copy' | 'referenceLabels' | 'together'> & { model: ReturnType<typeof useNovelAssistant>; profileControl?: ReactNode;focusRevision?:number;preferencesApi?:AssistantPreferencesApi;presetsApi?:AssistantPresetsApi }) {
    const { t } = useTranslation(), text = (key: string) => t('novelEditor.assistant.' + key)
    const [discarding, setDiscarding] = useState<string | null>(null)
    const composer=useRef<HTMLDivElement>(null)
    const [focusComposer,setFocusComposer]=useState<{scope:string;serial:number}|null>(null)
    const scope=JSON.stringify([source.key,story.id])
    const focusDraft=()=>setFocusComposer(previous=>({scope,serial:(previous?.serial??0)+1}))
    useEffect(()=>{
        if((!focusComposer||focusComposer.scope!==scope)&&!focusRevision||!open||readOnly)return
        const frame=requestAnimationFrame(()=>{if(source.isCurrent())composer.current?.querySelector('textarea')?.focus()})
        return()=>cancelAnimationFrame(frame)
    },[focusComposer,focusRevision,scope,source,open,readOnly])
    const { assistant, draft } = model
    const preset = activeAssistantPreset(draft)
    // The budgets of the model this draft runs on. A caller that supplies its own control (a story) reads nothing.
    const effective = useResolvedProfile('novel_assistant', draft.selection, !profileControl)
    const fitted = effective ? profileAssistantLimits(effective.roles.primary.settings) : null
    // The server rejects a reserve below the profile's output limit; offer the fitted budget instead.
    const reserveShort = Boolean(fitted && Number(draft.settings.limits.outputTokens) < Number(fitted.outputTokens))
    // A reserve below the profile's output limit can only fail, so the draft takes the profile's own budgets as soon as
    // they are known. The notice below stays for a draft that cannot change right now (a prepared request, read-only).
    const profileSettings = effective?.roles.primary.settings
    const adoptProfileLimits = reserveShort && !model.busy && !readOnly && !draft.pending
    const { save, draft: { settings: draftSettings } } = model
    useEffect(() => {
        const adopted = adoptProfileLimits && profileSettings ? withProfileLimits(draftSettings, profileSettings) : null
        if (adopted) save({ settings: adopted })
    }, [adoptProfileLimits, profileSettings, save, draftSettings])
    const streaming = assistant.status === 'streaming'
    const retained = model.journals.items.filter(record => record.storageKey !== model.record.storageKey && (record.write.message.length || record.write.pending || record.write.creation && !record.write.conversationId))
    const download = () => downloadBlob(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }), safeFilename(draft.title || 'assistant-draft') + '.json')
    // The conversation, or everything that shapes a message before it is sent.
    const [view, setView] = useState<'chat' | 'settings'>('chat')
    const [tasksOpen, setTasksOpen] = useState(false)
    const locked = model.busy || readOnly || Boolean(draft.pending)
    const cannotSend = locked || !model.valid || assistant.unavailable
    // A starter fills the message box, so it is offered only while there is nothing of the author's to replace.
    const startersHidden = locked || assistant.unavailable || Boolean(draft.message.trim()) || Boolean(draft.refinement)
    const title = assistant.activeConversation?.title || draft.title
    const toChat = () => { setView('chat'); focusDraft() }
    const send = () => { setView('chat'); void model.send() }
    const action = draft.settings.action
    return <Drawer open={open} onClose={onClose} title={text('title')} eyebrow={<Eyebrow tone="arcane">{story.title}</Eyebrow>} icon={<Icon icon={MessageSquareText} />} size="xl" footer={view === 'chat' && <div className="w-full min-w-0 space-y-2">
        {!draft.refinement && (tasksOpen || action) && <NovelAssistantActions value={draft.settings} message={draft.message} disabled={locked || assistant.unavailable} onChange={(settings, message) => model.save({ settings, message })} />}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            <NovelAssistantScope value={draft.settings} story={story} disabled={locked} onChange={readOnly ? undefined : () => setView('settings')} />
            {!draft.refinement && <Chip icon={<Icon icon={Wand2} size={14} />} active={tasksOpen || Boolean(action)} aria-expanded={tasksOpen || Boolean(action)} disabled={locked || assistant.unavailable}
                onClick={() => { if (action) model.save({ settings: withoutAction(draft.settings) }); setTasksOpen(action ? false : !tasksOpen) }}>
                {action ? t('novelEditor.assistantActions.kinds.' + action.kind) : text('tasks')}</Chip>}
            <span className="ml-auto">{profileControl ?? <ModelPicker feature="novel_assistant" disabled={locked} selection={draft.selection} onSelectionChange={selection => model.save({ selection })} />}</span>
        </div>
        <div ref={composer}><AssistantComposer bare value={draft.message} onValueChange={message => model.save({ message })} clearOnSubmit={false} submitLabel={text(model.working ? 'sending' : 'send')} streaming={streaming} disabled={cannotSend} placeholder={text('question')} onSend={send} onStop={() => void model.stop()} notice={<KeyBar features="novel_assistant" className="mb-2" />} /></div>
    </div>}>
        {view === 'chat' ? <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-label text-parchment-300" title={title || undefined}>{title}</p>
                <div className="flex shrink-0 items-center gap-1">
                    <IconButton label={text('newDraft')} size="sm" disabled={model.busy} onClick={model.newDraft}><Icon icon={SquarePen} size={16} /></IconButton>
                    <ConversationMenu conversations={assistant.conversations} activeId={assistant.activeConversation?.conversation_id ?? null} disabled={model.busy} onSelect={id => void model.selectConversation(id)} onNew={model.newDraft} onDelete={readOnly || draft.pending ? undefined : id => void model.deleteConversation(id)} />
                    <IconButton label={text('settings')} size="sm" onClick={() => setView('settings')}><Icon icon={SlidersHorizontal} size={16} /></IconButton>
                </div>
            </div>
            {readOnly && <Callout tone="info">{text('readOnly')}</Callout>}
            <NovelAssistantEvidence turns={assistant.turns} story={story} source={source} readOnly={readOnly} onReviewSuggestion={onReviewSuggestion} onAuthorVersions={onAuthorVersions} facts={facts} tasks={tasks} stash={stash} structure={structure} summaries={summaries} outline={outline} copy={copy} referenceLabels={referenceLabels} together={together}
                refineDisabled={model.busy||Boolean(draft.pending)||Boolean(assistant.activeConversation?.active_request_id)}
                onRefineSuggestion={async(record,signal)=>{const ready=await model.refine(record,signal);if(ready)focusDraft();return ready}}
                onDraftStep={readOnly?undefined:step=>{const ready=model.draftStep(step.sceneId,step.instruction,step.number);if(ready)focusDraft();return ready}}>
                {actions => <div className="flex min-h-48 flex-1 flex-col"><AssistantMessageList turns={assistant.turns} status={assistant.status} suggestions={startersHidden ? [] : ASSISTANT_STARTERS} renderDetails={actions}
                    onSuggestion={id => { const starter = applyAssistantStarter(t, id, draft.settings); if (starter) { model.save(starter); focusDraft() } }}
                    conversationKey={assistant.activeConversation?.conversation_id ?? null} emptyTitle={text('emptyTitle')} emptyDescription={text('emptyDescription')} /></div>}
            </NovelAssistantEvidence>
            {assistant.unavailable && <AssistantBanner notice={{ kind: 'info', message: t('creation.common.assistant.notices.unavailable') }} />}
            {assistant.notice && !(draft.pending?.stopRequested || draft.pending?.terminal || !draft.pending && draft.outcome) && <AssistantBanner notice={assistant.notice} onReload={() => void assistant.reloadConversation({ currentHead: true })} onDismiss={assistant.clearNotice} />}
            {model.notice && <Callout tone="info" role="status">{model.notice}</Callout>}
            {draft.refinement&&<NovelRefinementSummary value={draft.refinement} disabled={model.busy||Boolean(draft.pending)||readOnly} onClear={()=>{model.save({refinement:null});focusDraft()}} />}
            {reserveShort && fitted && <Callout tone="warning" role="status"><span>{t('novelEditor.assistant.reserveShort', { tokens: Number(fitted.outputTokens).toLocaleString() })}</span>
                <Button variant="secondary" size="sm" className="mt-2" disabled={locked}
                    onClick={() => model.save({ settings: { ...draft.settings, limits: { ...draft.settings.limits, ...fitted } } })}>{text('useProfileLimits')}</Button></Callout>}
            {preset ? <NovelPresetProvenance value={preset} /> : draft.preset && <p className="text-caption text-parchment-400">{t('novelEditor.assistantPresets.edited', { name: draft.preset.name })}</p>}
            {model.record.storageFailed && <><p className="text-caption text-parchment-300" role="status">{text('storageFailed')}</p>
                <div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" onClick={download}>{text('downloadDraft')}</Button><Button variant="secondary" size="sm" onClick={()=>model.preserve()}>{text('retryStorage')}</Button></div></>}
            <NovelAssistantRequestState pending={draft.pending} outcome={draft.outcome} live={streaming} busy={model.busy} stopping={model.stopping}
                canResume={!readOnly && assistant.activeConversation?.conversation_id === draft.pending?.conversationId}
                canStop={!model.working && assistant.status !== 'switching'} onStop={() => void model.stop()} onCheck={() => void model.checkResult()} onResume={() => void model.resume()} />
            {assistant.activeConversation?.active_request_id && !draft.pending && <Callout tone="info" role="status"><p>{text('activeElsewhere')}</p>
                {draft.conversationId === assistant.activeConversation.conversation_id && <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" disabled={model.busy} onClick={() => void model.checkActive()}>{text('checkResult')}</Button>
                    <Button variant="secondary" size="sm" disabled={model.busy} onClick={() => void model.stopActive()}>{text('stopRequest')}</Button></div>}</Callout>}
        </div> : <div className="space-y-6">
            <Button variant="ghost" size="sm" iconLeft={<Icon icon={ArrowLeft} size={16} />} onClick={toChat}>{text('back')}</Button>
            <section className="space-y-4"><h3 className="font-display text-h3">{text('sources')}</h3>
                <p className="text-body text-parchment-200">{t('novelEditor.assistantContext.savedOnly')}</p>
                <NovelAssistantSourceFields value={draft.settings} story={story} disabled={locked} onChange={settings => model.save({ settings })} />
                {!draft.conversationId && <Field label={text('draftTitle')} helper={text('draftTitleHelp')}><Input maxLength={255} value={draft.creation?.title ?? draft.title} disabled={Boolean(draft.creation) || readOnly} onChange={event => model.save({ title: event.target.value })} /></Field>}
            </section>
            <section className="space-y-3"><h3 className="font-display text-h3">{text('review')}</h3>
                <p className="text-body text-parchment-200">{text('reviewHelp')}</p>
                {model.notice && <Callout tone="info" role="status">{model.notice}</Callout>}
                <Button variant="secondary" size="sm" disabled={cannotSend} onClick={() => void model.prepare()}>{text(model.working ? 'preparing' : 'prepare')}</Button>
                {model.review && !model.reviewSent && <NovelAssistantTurnReview preview={model.review} story={story} current={model.reviewCurrent} />}
            </section>
            <NovelAssistantPreferences api={preferencesApi} disabled={readOnly} />
            <NovelAssistantPresets api={presetsApi} disabled={readOnly} settings={draft.settings} selection={draft.selection} activePresetId={preset?.id ?? null}
                useDisabled={model.busy || Boolean(draft.pending) || assistant.unavailable || Boolean(draft.refinement) || Boolean(assistant.activeConversation?.active_request_id)}
                onUse={(value, values, replace) => { const result = model.applyPreset(value, values, replace); if (result === 'applied') toChat(); return result }} />
            {retained.length > 0 && <details><summary className="mb-3 cursor-pointer text-label">{text('retained')} · {retained.length}</summary><div className="space-y-3">{retained.map(record => <Card key={record.storageKey ?? record.write.id} className="space-y-2 p-3"><p className="text-label">{record.write.title || text('draftFallback')}</p><p className="line-clamp-3 whitespace-pre-wrap break-words text-body text-parchment-200">{record.write.message}</p>{record.write.pending && <Badge tone="arcane">{text('pending')}</Badge>}<div className="flex flex-wrap gap-2"><Button variant="secondary" size="sm" disabled={model.busy} onClick={() => void model.recover(record)}>{text('recover')}</Button><Button variant="danger-ghost" size="sm" disabled={model.busy || !canRetireAssistantDraft(record.write, draft.outcome)} onClick={() => { const key = record.storageKey ?? record.write.id; if (discarding === key) { model.journals.remove(record, draft.outcome); setDiscarding(null) } else setDiscarding(key) }}>{text(discarding === (record.storageKey ?? record.write.id) ? 'discardConfirm' : 'discard')}</Button></div></Card>)}</div></details>}
        </div>}
    </Drawer>
}
