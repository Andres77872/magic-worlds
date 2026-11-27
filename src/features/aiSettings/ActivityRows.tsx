/**
 * "What each activity uses": one line per activity (or group of activities),
 * each a model picker that saves the moment it changes.
 *
 * - `personal`: the caller's own choices. **Everything** is their default; a
 *   group follows it until it gets a pick of its own, and opens to its
 *   activities for the few who want one model each.
 * - `app`: root's assignment for everyone. The same lines, writing the app's
 *   policy; every activity is listed.
 *
 * There is no Save button. A saved change can be undone for a few seconds; a
 * refused one goes back, with the reason on its line. A line whose model
 * cannot run it says why and offers the way out.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ChevronRight } from 'lucide-react'
import { modelContext, type ModelContextStore } from '@/shared/ai/modelContext'
import { useDefaultChoice, useGroupChoice, useModelChoice, usePolicyChoice, type ModelChoice } from '@/shared/ai/useModelChoice'
import { isLlmFeatureEnabled } from '@/shared/featureFlags'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import type { AiActivity, AiActivityGroup, AiPick } from '@/shared/types/aiContext.types'
import type { LlmFeature } from '@/shared/types/llm.types'
import { ModelPickerView } from '@/ui/components/ai/ModelPickerView'
import { useRefusalReason } from '@/ui/components/ai/refusalReason'
import { Button, Icon, Toast, cx } from '@/ui/primitives'

export type ActivityRowsScope = 'personal' | 'app'

/** Reading order. `media` and `internal` are the app's to assign: only root's list has them. */
const GROUP_ORDER: readonly AiActivityGroup[] = ['roleplay', 'writing', 'creation', 'assistant', 'voice', 'media', 'internal']
/** How long a saved change can be undone: long enough to read the notice and reach the button. */
const UNDO_MS = 4_000

interface Saved { text: string; undo: (() => Promise<void>) | null }
/** Reports a saved change to the list, which offers to undo it. */
const SavedContext = createContext<(saved: Saved) => void>(() => {})
const StoreContext = createContext<ModelContextStore>(modelContext)

interface RowProps {
    label: string
    hint?: string
    choice: ModelChoice
    wording: 'own' | 'app'
    /** What the stored choice is now, as a way to put it back. Null when there is nothing to go back to. */
    restorePoint: () => (() => Promise<void>) | null
    /** The model to offer when this line's cannot run it. */
    wayOut?: { name: string; apply: () => Promise<void> } | null
    indent?: boolean
    /** A control at the end of the line (a group's "show each activity"). */
    trailing?: ReactNode
    isRoot: boolean
    children?: ReactNode
}

function Row({ label, hint, choice, wording, restorePoint, wayOut, indent = false, trailing, isRoot, children }: RowProps) {
    const { t } = useTranslation()
    const reason = useRefusalReason()
    const report = useContext(SavedContext)
    const undo = useRef<(() => Promise<void>) | null>(null)
    const [refused, setRefused] = useState<string | null>(null)

    // The way back is taken before the change goes out: afterwards the document already reads as changed.
    const tracked = useMemo((): ModelChoice => {
        const { followApp } = choice
        return {
            ...choice,
            select: profileId => { undo.current = restorePoint(); setRefused(null); return choice.select(profileId) },
            reset: () => { undo.current = restorePoint(); setRefused(null); return choice.reset() },
            followApp: followApp && (() => { undo.current = restorePoint(); setRefused(null); return followApp() }),
        }
    }, [choice, restorePoint])

    const saved = (stored: AiPick) => {
        if (stored.kind === 'recommended') { report({ text: t('aiSettings.rows.savedApp', { label }), undo: undo.current }); return }
        const model = stored.kind === 'profile' ? [...choice.app, ...choice.own].find(item => item.profile_id === stored.profile_id) : choice.fallback?.model
        report({
            text: model ? t('aiSettings.rows.saved', { label, name: model.name }) : t('aiSettings.rows.savedFollow', { label }),
            undo: undo.current,
        })
    }

    if (choice.status === 'hidden') return null
    // The stored choice this line edits stopped: say so here, without opening anything.
    const stopped = choice.problem && !choice.several && (wording === 'app' ? !!choice.problem.profile_id
        : choice.problem.source === 'user_feature' || choice.problem.source === 'user_default') ? choice.problem : null

    return <li className={cx('flex flex-col gap-2 py-3', indent && 'pl-4 sm:pl-6')}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-col gap-0.5 sm:w-56 sm:shrink-0">
                <span className={cx('font-ui text-parchment-50', indent ? 'text-label' : 'text-body font-semibold')}>{label}</span>
                {hint && <span className="font-ui text-caption text-parchment-400">{hint}</span>}
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <ModelPickerView choice={tracked} variant="row" label={label} wording={wording} isRoot={isRoot}
                    onChanged={saved} onRefused={setRefused} className="min-w-0 flex-1" />
                {trailing}
            </div>
        </div>
        {refused && <p role="alert" className="font-ui text-caption text-blood-300 sm:pl-60">{t('aiSettings.rows.refused', { reason: refused })}</p>}
        {stopped && <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-ui text-caption text-amber-500 sm:pl-60">
            <span className="flex min-w-0 items-start gap-1.5">
                <Icon icon={AlertTriangle} size={13} className="mt-0.5 shrink-0" />
                {stopped.model ? t('aiSettings.rows.cannotRun', { model: stopped.model.name, label, reason: reason(stopped) })
                    : t('aiSettings.rows.gone', { label })}
            </span>
            {wayOut && <Button variant="secondary" size="xs" disabled={choice.saving || choice.offline}
                onClick={() => { undo.current = restorePoint(); setRefused(null); void wayOut.apply().then(() => report({
                    text: t('aiSettings.rows.saved', { label, name: wayOut.name }), undo: undo.current }), () => setRefused(t('aiModels.refused.notSaved'))) }}>
                {t('aiSettings.rows.useRecommended')}</Button>}
        </div>}
        {children}
    </li>
}

/** What is stored for one activity, read at the moment of asking. */
function storedPick(store: ModelContextStore, feature: LlmFeature): AiPick {
    return store.getSnapshot().context?.activities.find(activity => activity.feature === feature)?.pick ?? { kind: 'inherit' }
}

/** Stores `pick` again for these activities: the way back from a change. */
function restore(store: ModelContextStore, features: readonly LlmFeature[], pick: AiPick): Promise<void> {
    return pick.kind === 'recommended' ? store.pickRecommended(features)
        : store.pickFor(features, pick.kind === 'profile' ? pick.profile_id : null)
}

/**
 * The way out of a stored choice that stopped: the app's choice. Where the activity follows a default it is stored
 * as the app's choice, so it moves when the app's does; elsewhere the app's model is picked by name.
 */
function appWayOut(choice: ModelChoice): { name: string; apply: () => Promise<void> } | null {
    if (choice.followApp && choice.recommend?.model && !choice.recommend.refusal) return { name: choice.recommend.model.name, apply: choice.followApp }
    const recommended = choice.app.find(model => model.profile_id === choice.recommendedId)
    return recommended ? { name: recommended.name, apply: () => choice.select(recommended.profile_id) } : null
}

function ActivityRow({ activity, indent, isRoot }: { activity: AiActivity; indent?: boolean; isRoot: boolean }) {
    const { t } = useTranslation()
    const store = useContext(StoreContext)
    const choice = useModelChoice(activity.feature, store)
    const restorePoint = useCallback(() => {
        const before = storedPick(store, activity.feature)
        return () => restore(store, [activity.feature], before)
    }, [store, activity.feature])
    return <Row label={t(`llmProfiles.features.${activity.feature}`, { defaultValue: activity.name })} choice={choice} wording="own"
        hint={activity.user_choice === 'app_models' ? t('aiSettings.rows.appModelsOnly') : undefined}
        restorePoint={restorePoint} indent={indent} isRoot={isRoot} wayOut={appWayOut(choice)} />
}

function GroupRow({ group, activities, isRoot }: { group: AiActivityGroup; activities: AiActivity[]; isRoot: boolean }) {
    const { t } = useTranslation()
    const store = useContext(StoreContext)
    const features = useMemo(() => activities.map(activity => activity.feature), [activities])
    const choice = useGroupChoice(features, store)
    // Open by itself while the activities differ: a line that says "Mixed" shows what it is made of.
    const [opened, setOpened] = useState<boolean | null>(null)
    const open = opened ?? choice.several === 'mixed'
    const restorePoint = useCallback(() => {
        const before = features.map(feature => [feature, storedPick(store, feature)] as const)
        return async () => {
            // One write per choice they were on: the group may have been mixed.
            const byPick = new Map<string, { pick: AiPick; members: LlmFeature[] }>()
            for (const [feature, pick] of before) {
                const key = pick.kind === 'profile' ? pick.profile_id : pick.kind
                byPick.set(key, { pick, members: [...byPick.get(key)?.members ?? [], feature] })
            }
            for (const { pick, members } of byPick.values()) await restore(store, members, pick)
        }
    }, [store, features])
    const label = t(`aiSettings.groups.${group}`)
    return <Row label={label} hint={t(`aiSettings.groupHints.${group}`)} choice={choice} wording="own" restorePoint={restorePoint} isRoot={isRoot}
        wayOut={appWayOut(choice)}
        trailing={<Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpened(!open)}
            iconLeft={<Icon icon={ChevronRight} size={14} className={cx('transition-transform', open && 'rotate-90')} />}>
            {t('aiSettings.rows.each', { count: activities.length })}</Button>}>
        {open && <ul aria-label={t('aiSettings.rows.eachOf', { label })} className="flex flex-col divide-y divide-line-faint border-t border-line-faint">
            {activities.map(activity => <ActivityRow key={activity.feature} activity={activity} indent isRoot={isRoot} />)}
        </ul>}
    </Row>
}

function EverythingRow({ isRoot }: { isRoot: boolean }) {
    const { t } = useTranslation()
    const store = useContext(StoreContext)
    const choice = useDefaultChoice(store)
    const restorePoint = useCallback(() => {
        const before = store.getSnapshot().context?.preferences.default_profile_id ?? null
        return () => store.pickDefault(before)
    }, [store])
    return <Row label={t('aiSettings.rows.everything')} hint={t('aiSettings.rows.everythingHint')} choice={choice} wording="own"
        restorePoint={restorePoint} isRoot={isRoot} />
}

function PolicyRow({ target, label, hint, indent }: { target: LlmFeature | 'default'; label: string; hint?: string; indent?: boolean }) {
    const store = useContext(StoreContext)
    const choice = usePolicyChoice(target, store)
    const restorePoint = useCallback(() => {
        const policy = store.getSnapshot().context?.policy
        const before = target === 'default' ? policy?.default_profile_id ?? null : policy?.feature_profiles[target] ?? null
        // The app default cannot be cleared, so a first default has nothing to go back to.
        return target === 'default' && !before ? null : () => store.setPolicy(target, before)
    }, [store, target])
    return <Row label={label} hint={hint} choice={choice} wording="app" restorePoint={restorePoint} indent={indent} isRoot />
}

interface ActivityRowsProps {
    scope: ActivityRowsScope
    isRoot?: boolean
    /** The store to read and write (tests and stories pass their own). */
    store?: ModelContextStore
    className?: string
}

export function ActivityRows({ scope, isRoot = false, store = modelContext, className }: ActivityRowsProps) {
    const { t } = useTranslation()
    const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    useFeatureFlags()
    const [saved, setSaved] = useState<(Saved & { key: number }) | null>(null)
    const [undoFailed, setUndoFailed] = useState(false)
    const report = useCallback((next: Saved) => { setUndoFailed(false); setSaved({ ...next, key: Date.now() }) }, [])

    const activities = (snapshot.context?.activities ?? []).filter(activity => isLlmFeatureEnabled(activity.feature)
        && (scope === 'app' || activity.user_choice !== 'none'))
    const groups = GROUP_ORDER.map(group => ({ group, activities: activities.filter(activity => activity.group === group) }))
        .filter(entry => entry.activities.length > 0)
    const appAssigned = scope === 'personal' && (snapshot.context?.activities ?? []).some(activity => activity.user_choice === 'none'
        && activity.group === 'media' && isLlmFeatureEnabled(activity.feature))

    return <SavedContext.Provider value={report}><StoreContext.Provider value={store}>
        <div className={cx('flex flex-col gap-3', className)}>
            {snapshot.status === 'loading' && <p role="status" className="font-ui text-label text-parchment-300">{t('aiSettings.rows.loading')}</p>}
            {snapshot.status === 'unavailable' && <div className="flex flex-wrap items-center gap-3">
                <p role="alert" className="font-ui text-label text-parchment-200">{t('aiModels.failed')}</p>
                <Button variant="secondary" size="sm" onClick={() => { void store.refresh() }}>{t('aiModels.retry')}</Button>
            </div>}
            {snapshot.context && (scope === 'personal'
                ? <ul aria-label={t('aiSettings.rows.title')} className="flex flex-col divide-y divide-line-faint">
                    <EverythingRow isRoot={isRoot} />
                    {groups.map(({ group, activities: members }) => members.length === 1
                        ? <ActivityRow key={group} activity={members[0]} isRoot={isRoot} />
                        : <GroupRow key={group} group={group} activities={members} isRoot={isRoot} />)}
                </ul>
                : <ul aria-label={t('aiSettings.rows.appTitle')} className="flex flex-col divide-y divide-line-faint">
                    <PolicyRow target="default" label={t('aiSettings.rows.appDefault')} hint={t('aiSettings.rows.appDefaultHint')} />
                    {groups.map(({ group, activities: members }) => <li key={group} className="flex flex-col py-3">
                        <span className="font-ui text-body font-semibold text-parchment-50">{t(`aiSettings.groups.${group}`)}</span>
                        <ul aria-label={t(`aiSettings.groups.${group}`)} className="flex flex-col divide-y divide-line-faint">
                            {members.map(activity => <PolicyRow key={activity.feature} target={activity.feature} indent
                                label={t(`llmProfiles.features.${activity.feature}`, { defaultValue: activity.name })} />)}
                        </ul>
                    </li>)}
                </ul>)}
            {appAssigned && <p className="font-ui text-caption text-parchment-400">{t('aiSettings.rows.appAssigned')}</p>}
        </div>
        <Toast key={saved?.key} open={saved !== null} tone={undoFailed ? 'error' : 'success'} autoCloseMs={UNDO_MS}
            title={undoFailed ? t('aiSettings.rows.undoFailed') : saved?.text ?? ''} onClose={() => setSaved(null)}
            action={saved?.undo && !undoFailed ? { label: t('aiSettings.rows.undo'), onClick: () => {
                const undo = saved.undo!
                void undo().then(() => setSaved(null), () => setUndoFailed(true))
            } } : undefined} />
    </StoreContext.Provider></SavedContext.Provider>
}
