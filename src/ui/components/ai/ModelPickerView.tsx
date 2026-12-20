/**
 * The model picker: the one control that shows which model an activity uses
 * and changes it. Three presentations, one panel.
 *
 * - `chip`: composer toolbars.
 * - `row`: settings lists and the call setup.
 * - `field`: inside a form, under a `Field` label.
 *
 * A pure view over a `ModelChoice`: it holds no request state. The trigger has
 * a fixed box from first paint, so nothing around it moves when the model
 * arrives. Arcane marks the model (the AI side); ember marks the user's pick.
 */
import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { useCredits } from '@/features/credits/context'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ChevronRight, CloudOff, KeyRound, Sparkles } from 'lucide-react'
import { applyModelPick, type ModelChoice } from '@/shared/ai/useModelChoice'
import { builtinTextChoice } from '@/shared/ai/builtinSelection'
import type { AiModel, AiPick } from '@/shared/types/aiContext.types'
import { KeyField } from './KeyField'
import { useAssignmentRefusal, useRefusalReason } from './refusalReason'
import { PickerView } from './PickerView'
import type { PickerTone as Tone } from './pickerParts'
import {
    Badge, Button, Callout, Chip, Icon, Toast, cx,
    type ComboboxGroup, type ComboboxOption,
} from '@/ui/primitives'

export type { PickerVariant as ModelPickerVariant } from './pickerParts'
import type { PickerVariant as ModelPickerVariant } from './pickerParts'

export interface ModelPickerViewProps {
    choice: ModelChoice
    variant?: ModelPickerVariant
    /** Changing is off (a reply is being written). The panel still opens, read-only. */
    disabled?: boolean
    /** Root is told where to set the app's model when nothing is set. */
    isRoot?: boolean
    /** Opens the model settings. The footer link is absent without it. */
    onManage?: () => void
    /**
     * Root only. While nothing is set for the activity, a pick is not the viewer's own choice: it becomes the
     * app's model for everyone. Rejects with the server's reason.
     */
    onAssign?: (profileId: string) => Promise<void>
    /**
     * The model in use runs on the viewer's own key: whether that key is held in this tab, how to drop it, and how
     * to enter it. `canHold` is false when this connection cannot carry a key. `onEnter` throws the reason a key
     * cannot be kept. `provider` names whose key it is; `local` says the key goes to a local API, not over HTTPS.
     */
    ownKey?: { held: boolean; onForget: () => void; canHold?: boolean; onEnter?: (key: string) => void; provider?: string; local?: boolean }
    /** What the control is for, when it is not one activity ("everything", a group of activities). Replaces the activity's name. */
    label?: string
    /**
     * `app`: the control edits the app's own assignment (root's settings), so its words are about the app
     * ("App default", "Set for this activity") and a stored assignment that cannot run reads as needing a choice.
     */
    wording?: 'own' | 'app'
    /**
     * Chats only. `choice` is then what this chat runs on, and the foot of the panel asks what a pick is for:
     * this chat (the default every time the panel opens) or every chat of its kind (`all`: the caller's saved
     * choice for the activity). The trigger always names what this chat runs on.
     */
    scope?: { kind: ModelPickerChatKind; all: ModelChoice }
    /** Called once a change is saved, with what is stored now (`inherit`: the pick was given up). */
    onChanged?: (stored: AiPick) => void
    /** Called with the reason when a change is refused or not saved. Replaces the toast: the host shows it in place. */
    onRefused?: (reason: string) => void
    /** Starts open (stories and visual review). */
    defaultOpen?: boolean
    className?: string
}

/** The kinds of chat a pick can be for: each has its own activity. */
export type ModelPickerChatKind = 'adventure' | 'character' | 'group'

/** The value of the row that gives up the activity's own pick. A profile id is never empty. */
const FOLLOW = ''
/** The value of the row that stores the app's choice, whatever the viewer's default is. A profile id has no colon. */
const APP = ':app'

/** Prefer the published spelling. A distinct model vendor still helps tell matching names apart. */
function modelSource(model: AiModel) {
    const provider = model.offer?.provider_name
    const vendor = model.vendor ?? (model.key_endpoint?.custom ? model.key_endpoint.label : null)
    if (provider && provider.trim().toLowerCase() === vendor?.trim().toLowerCase()) return provider
    return [provider, vendor].filter(Boolean).join(' · ')
}

/** 200000 → "200K": a size to compare at a glance, not a count to act on. */
function compact(tokens: number) {
    return tokens >= 1_000_000 ? `${Math.round(tokens / 100_000) / 10}M` : tokens >= 1_000 ? `${Math.round(tokens / 1_000)}K` : String(tokens)
}

function codeOf(error: unknown): string | null {
    const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : null
    return typeof code === 'string' ? code : null
}

export function ModelPickerView(props: ModelPickerViewProps) {
    // All panel state, including open filters and error actions, belongs to one login and destination.
    return <TextPicker key={props.choice.panelKey ?? props.choice.feature} {...props} />
}

function TextPicker({ choice, variant = 'chip', disabled = false, isRoot = false, onManage, onAssign, ownKey, label, wording = 'own',
    scope, onChanged, onRefused, defaultOpen = false, className }: ModelPickerViewProps) {
    const { t } = useTranslation()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const unavailableId = useId()
    const problemId = useId()
    const [showUnavailable, setShowUnavailable] = useState(false)
    const change = useRef(0)
    const [notice, setNotice] = useState<string | null>(null)
    /** What a pick in the open panel is for. Only a chat asks. */
    const [target, setTarget] = useState<'chat' | 'all'>('chat')
    /** What the list shows and changes. The trigger keeps reading `choice`: what runs here. */
    const editing = scope && target === 'all' ? scope.all : choice

    const activity = label ?? t(`llmProfiles.features.${choice.feature}`, { defaultValue: choice.name })
    const title = t('aiModels.label', { activity })
    const app = wording === 'app'
    /** Where a model comes from, in the words of whoever owns the choice shown. */
    const originText = (origin: 'pick' | 'default' | 'recommended') => t(`aiModels.${app ? 'appOrigin' : 'origin'}.${origin}`)

    const reason = useRefusalReason()
    const assignmentRefusal = useAssignmentRefusal()

    const { balance } = useCredits()
    // Unfit is computed with every role used by each activity. The main model is a search hint only.
    const price = useCallback((model: AiModel) => {
        if (!balance) return ''
        const prices = (editing.activities ?? [editing.feature]).flatMap(feature => {
            const amount = balance.prices.text[feature]
            return amount === undefined || editing.coverage?.[model.profile_id]?.[feature] ? [] : [amount]
        })
        if (!prices.length) return ''
        const min = Math.min(...prices)
        const max = Math.max(...prices)
        return t('accountCredits.price', { amount: model.credential_mode === 'user_byok' ? 0 : min === max ? min : `${min}–${max}` })
    }, [balance, editing, t])

    const partial = useCallback((model: AiModel) => {
        if (!editing.coverage || model.scope !== 'system') return ''
        const missing = (editing.activities ?? []).flatMap(feature => {
            const refusal = editing.coverage?.[model.profile_id]?.[feature]
            return refusal ? [`${t(`llmProfiles.features.${feature}`)} (${reason(refusal)})`] : []
        })
        return missing.length ? t('aiModels.partial', { activities: missing.join(', ') }) : ''
    }, [editing, t, reason])

    const facts = useCallback((model: AiModel) => [
        price(model),
        modelSource(model),
        model.context_tokens ? t('aiModels.facts.context', { size: compact(model.context_tokens) }) : null,
        t(model.credential_mode === 'user_byok' ? 'aiModels.facts.byok' : 'aiModels.facts.platform'),
    ].filter(Boolean).join(' · '), [t, price])

    // A stored choice stopped: the viewer's own, or (root's settings) the app's assignment.
    const stopped = (read: ModelChoice) => !!read.problem?.profile_id
    const stoppedOnOwn = stopped(editing)
    // Nothing is set for anyone and the viewer is the one who sets it: the list assigns, it does not pick.
    const assigns = (read: ModelChoice) => !!onAssign && read.status === 'ready' && !read.current && !stopped(read)
    const assigning = assigns(editing)
    // The first row of a chat's own list gives up the chat's model: it leads to the choice for every chat of its kind.
    const chatKind = scope && target === 'chat' ? scope.kind : null

    const groups = useMemo((): ComboboxGroup[] => {
        const { fallback, recommend } = editing
        // A fixed publication and a moving recommendation are two different choices even when their names agree.
        const led = new Set([fallback?.model?.profile_id, recommend?.model?.profile_id])
        const listed = (model: AiModel) => (!!model.offer && !editing.held) || !led.has(model.profile_id) || model.profile_id === editing.pickedId
        // Announce the identity and price first. A long label plus a badge can be reduced to its first line by a reader.
        const spoken = (model: AiModel, intent: string, detail?: string) => model.offer
            ? [model.name, modelSource(model), price(model), intent, detail].filter(Boolean).join(' · ')
            : undefined
        const option = (model: AiModel): ComboboxOption => {
            const recommended = model.profile_id === editing.recommendedId
            const fixed = model.offer && led.has(model.profile_id) ? t('aiModels.fixed') : ''
            const gaps = partial(model)
            const description = [fixed, facts(model), gaps].filter(Boolean).join(' · ')
            return {
                value: model.profile_id, label: model.name, description,
                accessibleLabel: spoken(model, fixed, gaps),
                keywords: [model.vendor ?? '', model.main_model ?? '', model.offer?.provider_name ?? ''],
                trailing: recommended ? <span aria-hidden={model.offer ? true : undefined}><Badge tone="arcane">{t('aiModels.recommended')}</Badge></span> : undefined,
            }
        }
        if (assigning || !fallback) return [{ id: 'app', label: t('aiModels.groups.app'), options: editing.app.map(option) }]
        const oneCall = editing.held && editing.feature === 'callbot'
        const followText = oneCall ? t('aiModels.callDefault') : chatKind ? t(`aiModels.scope.all.${chatKind}`) : t(`aiModels.${app ? 'appOrigin' : 'origin'}.${fallback.origin}`)
        const leadsTo = oneCall ? t('aiModels.callDefault') : chatKind ? t(`aiModels.scope.follow.${chatKind}`) : t(`aiModels.${app ? 'appFallback' : 'fallback'}.${fallback.origin}`)
        return [
            // The app's choice as a stored one: a row of its own only where giving up the pick leads to the viewer's default.
            ...(recommend ? [{ id: 'recommended', label: t('aiModels.groups.recommended'), options: [{
                value: APP,
                label: recommend.model?.name ?? t('aiModels.origin.recommended'),
                accessibleLabel: recommend.model ? spoken(recommend.model, t('aiModels.fallback.recommended'),
                    recommend.refusal ? reason(recommend.refusal) : undefined) : undefined,
                description: recommend.refusal ? reason(recommend.refusal)
                    : recommend.model ? `${t('aiModels.fallback.recommended')} · ${facts(recommend.model)}`
                        : t(recommend.varies ? 'aiModels.fallback.varies' : 'aiModels.fallback.none'),
                keywords: [recommend.model?.vendor ?? '', recommend.model?.main_model ?? '', t('aiModels.origin.recommended')],
                disabled: !!recommend.refusal || (!recommend.model && !recommend.varies),
            }] }] : []),
            { id: 'follow', label: app || chatKind || oneCall ? followText : t(`aiModels.groups.${fallback.origin}`), options: [{
                value: FOLLOW,
                label: fallback.model?.name ?? followText,
                accessibleLabel: fallback.model ? spoken(fallback.model, leadsTo,
                    fallback.refusal ? reason(fallback.refusal) : undefined) : undefined,
                description: fallback.refusal ? reason(fallback.refusal)
                    : fallback.model ? `${leadsTo} · ${facts(fallback.model)}`
                        : t(fallback.varies ? 'aiModels.fallback.varies' : 'aiModels.fallback.none'),
                keywords: [fallback.model?.vendor ?? '', fallback.model?.main_model ?? '', followText],
                // A row that leads to a different model per activity can still be chosen: each one has its own.
                disabled: !!fallback.refusal || (!fallback.model && !fallback.varies),
            }] },
            { id: 'app', label: t('aiModels.groups.app'), options: editing.app.filter(listed).map(option) },
            { id: 'own', label: t('aiModels.groups.own'), options: editing.own.filter(listed).map(option) },
        ]
    }, [editing, assigning, app, chatKind, facts, reason, t, partial, price])
    const count = groups.reduce((total, group) => total + group.options.length, 0)

    if (choice.status === 'hidden') return null

    const selectedText = builtinTextChoice(choice)
    const failed = choice.status === 'unavailable'
    const shown: { label: string; tone: Tone; state: string; struck?: boolean } = failed
        ? { label: t('aiModels.trigger.fallback'), tone: 'muted', state: t('aiModels.state.failed') }
        : choice.current ? { label: [choice.current.name, price(choice.current)].filter(Boolean).join(' · '), tone: 'model',
            state: choice.saving ? t('aiModels.state.saving') : choice.offline ? t('aiModels.state.offline') : selectedText?.providerName ?? '' }
            : choice.problem && stopped(choice) ? { label: choice.problem.model?.name ?? t('aiModels.trigger.fallback'), tone: 'amber',
                state: t('aiModels.state.stopped'), struck: !!choice.problem.model }
                // Several activities and no one model to name: nothing is wrong, so nothing is coloured.
                : !choice.problem && choice.several ? { label: t(`aiModels.several.${choice.several}.label`), tone: 'muted',
                    state: choice.saving ? t('aiModels.state.saving') : t(`aiModels.several.${choice.several}.state`) }
                    : { label: t('aiModels.trigger.notSet'), tone: 'red', state: t('aiModels.state.notSet') }
    const sameLabel = choice.current && choice.applied && choice.current.name === choice.applied.name
        && choice.current.profile_id !== choice.applied.profile_id
    const applied = !choice.saving ? null : choice.applied ? [choice.applied.name, sameLabel && choice.applied.offer?.provider_name].filter(Boolean).join(' · ')
        : choice.appliedSeveral ? t(`aiModels.several.${choice.appliedSeveral}.label`)
            : choice.applied === null ? t('aiModels.trigger.notSet') : null
    const pending = [shown.label, sameLabel && choice.current?.offer?.provider_name].filter(Boolean).join(' · ')
    const leading = choice.offline && !choice.saving ? CloudOff : Sparkles
    const origin = choice.current && choice.origin ? originText(choice.origin) : ''
    const readOnly = disabled || editing.offline
    // Activities on different models have no one row to mark.
    const selected = assigning || editing.several === 'mixed' ? null
        : editing.pickedId ?? (editing.recommend?.chosen ? APP : editing.fallback ? FOLLOW : null)
    // The foot of a chat's panel: offered while a pick is the viewer's own, in either list.
    const scoped = scope && choice.canChoose && !assigns(choice) ? scope : null
    // This chat keeps a model of its own while the list shows the choice for all of them: a pick there does not change it.
    const keptHere = scoped && target === 'all' && choice.pickedId ? choice.current ?? choice.problem?.model ?? null : undefined

    const announce = (value: string) => {
        const model = value === FOLLOW ? editing.fallback?.model : value === APP ? editing.recommend?.model
            : [...editing.app, ...editing.own].find(item => item.profile_id === value)
        if (!model) return ''
        const name = model.offer && editing.app.some(item => item.name === model.name && item.profile_id !== model.profile_id)
            ? `${model.name} · ${model.offer.provider_name}` : model.name
        return scoped && target === 'all' ? t(`aiModels.scope.changed.${scoped.kind}`, { name }) : t('aiModels.changed', { name })
    }

    const save = async (value: string) => {
        if (value === APP && !editing.followApp) return
        const serial = ++change.current
        const stored: AiPick = value === APP ? { kind: 'recommended' }
            : value === FOLLOW ? { kind: 'inherit' } : { kind: 'profile', profile_id: value }
        try {
            if (assigning && onAssign) await onAssign(value)
            else await applyModelPick(editing, stored)
        } catch (error) {
            if (serial !== change.current || !triggerRef.current) return
            const code = codeOf(error)
            const role = (error as { details?: { role?: unknown } } | null)?.details?.role
            const why = assignmentRefusal(error) ?? (code ? reason({ code, role: role === 'preflight' || role === 'metadata' ? role : undefined })
                : t('aiModels.refused.notSaved'))
            if (onRefused) onRefused(why)
            else setNotice(why)
            return
        }
        if (serial !== change.current || !triggerRef.current) return
        onChanged?.(stored)
        return true
    }

    // The one way out of a pick that stopped: the row it would fall back to when that works, else the app's own choice,
    // stored as the app's choice where the activity follows a default (so it moves when the app's does).
    const recommended = editing.app.find(model => model.profile_id === editing.recommendedId)
    const appRow = editing.followApp && editing.recommend?.model && !editing.recommend.refusal ? editing.recommend.model : null
    const wayOut: { name: string; value: string } | null = !editing.problem || !stoppedOnOwn || !editing.canChoose || readOnly ? null
        : (editing.problem.source === 'user_feature' || editing.problem.source === 'system_feature') && editing.fallback?.model && !editing.fallback.refusal
            ? { name: editing.fallback.model.name, value: FOLLOW }
            : appRow ? { name: appRow.name, value: APP }
                : recommended ? { name: recommended.name, value: recommended.profile_id } : null

    const unavailable = editing.unavailable.length > 0 && <div className="px-1.5 pb-1.5">
        <button type="button" aria-expanded={showUnavailable} aria-controls={unavailableId} onClick={() => setShowUnavailable(value => !value)}
            className="flex w-full items-center gap-1.5 rounded-sm px-2 py-2 text-left font-ui text-caption text-fg-subtle transition-colors hover:bg-ink-700">
            <Icon icon={ChevronRight} size={13} className={cx('shrink-0 transition-transform', showUnavailable && 'rotate-90')} />
            {t('aiModels.unavailable', { count: editing.unavailable.length })}
        </button>
        {showUnavailable && <ul id={unavailableId} className="flex flex-col">
            {editing.unavailable.map(({ model, refusal, feature }) => <li key={model.profile_id} className="px-2 py-1.5 font-ui">
                <span className="block truncate text-label text-fg-faint">{model.name}</span>
                {model.offer && <span className="block text-caption text-fg-subtle">{modelSource(model)}</span>}
                <span className="block text-caption leading-snug text-fg-faint">{feature && `${t(`llmProfiles.features.${feature}`)} · `}{reason(refusal)}</span>
            </li>)}
        </ul>}
    </div>

    const notes = (pick: (value: string) => void) => <>
        {applied && <p role="status" className="px-3 pb-2 font-ui text-caption text-fg-subtle">
            {t('aiModels.pendingDetail', { current: applied, next: pending })}
        </p>}
        {editing.problem && <Callout tone={stoppedOnOwn ? 'warning' : 'danger'} role="status" className="mx-3 mb-2 shrink-0"
            icon={<Icon icon={AlertTriangle} size={14} />}>
            <div className="flex min-w-0 flex-col items-start gap-2">
                <span id={problemId}>{!stoppedOnOwn ? t(!isRoot ? 'aiModels.problem.notSet' : !assigning ? 'aiModels.problem.notSetRootSettings'
                    : count > 0 ? 'aiModels.problem.notSetRoot' : 'aiModels.problem.notSetRootEmpty')
                    : editing.problem.model ? t('aiModels.problem.stopped', { name: editing.problem.model.name, reason: reason(editing.problem) })
                        : t('aiModels.problem.stoppedUnknown')}</span>
                {wayOut && <span className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" aria-describedby={problemId} onClick={() => pick(wayOut.value)}>{t('aiModels.problem.use', { name: wayOut.name })}</Button>
                    {editing.canChoose && <span className="text-fg-subtle">{t('aiModels.problem.choose')}</span>}
                </span>}
            </div>
        </Callout>}
        {keptHere !== undefined && <p role="status" className="px-3 pb-2 font-ui text-caption text-fg-subtle">
            {keptHere ? t('aiModels.scope.kept', { name: keptHere.name }) : t('aiModels.scope.keptUnnamed')}
        </p>}
        {editing.offline && <p role="status" className="flex items-start gap-1.5 px-3 pb-2 font-ui text-caption text-fg-subtle">
            <Icon icon={CloudOff} size={13} className="mt-0.5 shrink-0" />{t('aiModels.offline')}
        </p>}
        {disabled && !editing.saving && !editing.offline && editing.canChoose && <p className="px-3 pb-2 font-ui text-caption text-fg-subtle">{t('aiModels.readOnly')}</p>}
        {/* The key belongs to the model that runs here: it is not shown beside a list that names another one. */}
        {ownKey && choice.current?.credential_mode === 'user_byok' && editing.current?.profile_id === choice.current.profile_id && <div className="flex flex-col gap-2 px-3 pb-2">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-ui text-caption text-fg-subtle">
                <Icon icon={KeyRound} size={13} className="shrink-0" />
                <span className="min-w-0 flex-1">{t(ownKey.held ? 'aiModels.key.held'
                    : ownKey.canHold === false ? 'aiModels.key.noTransport' : ownKey.onEnter ? 'aiModels.key.needed' : 'aiModels.key.asked')}</span>
                {ownKey.held && <Button variant="ghost" size="sm" onClick={ownKey.onForget}>{t('aiModels.key.forget')}</Button>}
            </p>
            {!ownKey.held && ownKey.onEnter && ownKey.canHold !== false && <>
                <KeyField label={t('aiModels.key.label', { provider: ownKey.provider ?? choice.current.name })} onSubmit={ownKey.onEnter} />
                <p className="font-ui text-caption text-fg-faint">{t(ownKey.local ? 'aiModels.key.noteLocal' : 'aiModels.key.note')}</p>
            </>}
        </div>}
    </>

    const scopes = scoped && <div role="group" aria-label={t('aiModels.scope.label')}
        className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-line px-3 py-2">
        <span aria-hidden className="mr-0.5 font-ui text-caption text-fg-subtle">{t('aiModels.scope.label')}</span>
        <Chip active={target === 'chat'} aria-pressed={target === 'chat'} onClick={() => setTarget('chat')}>{t('aiModels.scope.chat')}</Chip>
        <Chip active={target === 'all'} aria-pressed={target === 'all'} onClick={() => setTarget('all')}>
            {t(`aiModels.scope.all.${scoped.kind}`)}
        </Chip>
    </div>
    const summary = !editing.canChoose && !assigning && <div className="px-3">
        {choice.current && <>
            <p className="truncate text-label text-fg">{choice.current.name}</p>
            <p className="mt-0.5 text-caption text-fg-subtle">{facts(choice.current)}</p>
        </>}
        <p className="mt-2 text-caption text-fg-subtle">{t('aiModels.appManaged')}</p>
    </div>
    return <>
        <PickerView triggerRef={triggerRef} label={title} variant={variant} icon={leading} className={className}
            wrapField={!!choice.current?.offer}
            status={choice.status === 'unavailable' ? 'failed' : choice.status} saving={choice.saving} disabled={readOnly} value={selected}
            shown={{ name: applied ?? shown.label, state: applied ? t('aiModels.pendingChoice', { name: pending }) : shown.state,
                tone: applied ? 'model' : shown.tone, struck: !applied && shown.struck, origin }}
            groups={groups} listKey={target} onChange={save} announce={announce}
            notes={notes} summary={summary} scope={scopes} detail={unavailable} onRetry={choice.retry}
            failedText={t('aiModels.failed')} loadingLabel={t('aiModels.loading')} emptyText=""
            manage={!failed && onManage ? { label: t('aiModels.manage'), onClick: onManage } : undefined}
            onOpen={() => { setTarget('chat'); setShowUnavailable(false) }} defaultOpen={defaultOpen} />
        <Toast open={notice !== null} tone="error" title={t('aiModels.refused.title')} message={notice} onClose={() => setNotice(null)}
            action={{ label: t('aiModels.refused.action'), onClick: () => { setNotice(null); triggerRef.current?.click() } }} />
    </>
}
