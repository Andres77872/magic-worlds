import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronRight, Info, RefreshCw, Settings2, UsersRound } from 'lucide-react'
import { apiService, ApiError } from '@/infrastructure/api'
import { SERVICE_MODALITIES, type ReviewRow, type ModerationConfig, type ReviewModality } from '@/shared/types/adminModeration.types'
import { Badge, Button, Callout, Card, Drawer, Field, Icon, Input, Modal, Select, SwitchRow, cx } from '@/ui/primitives'
import { EngineChoice } from './EngineChoice'
import { editRow, mergeEdits, policyChange, probability, type Draft } from './policy'
import { PolicyComparison } from './PolicyComparison'
import { panelError, useModerationQuery, type AccessLost, type PanelError } from './useModerationQuery'

import { RevisionDrawer } from './RevisionDrawer'
import type { Selection } from './OverviewTab'

export function EnginesTab({ loseAccess, selection, active: visible }: { loseAccess: AccessLost; selection?: Selection; active: boolean }) {
    const { t, i18n } = useTranslation()
    const [group, setGroup] = useState(selection?.group ?? 'default')
    const [drafts, setDrafts] = useState<Map<string, Draft>>(new Map())
    const [next, setNext] = useState<string>()
    const [saving, setSaving] = useState(0)
    const read = useCallback(async (signal: AbortSignal) => {
        const fresh = await apiService.moderationConfig(group, signal, true)
        if (!signal.aborted) setDrafts(before => {
            const after = new Map(before)
            for (const row of fresh.services) {
                const draft = before.get(row.service)
                if (draft && !policyChange(row, fresh, draft).dirty) after.delete(row.service)
            }
            return after.size === before.size ? before : after
        })
        return fresh
    }, [group])
    const { data, loading, error, reload, update, cooldown } = useModerationQuery(read, loseAccess)
    const selected = data?.groups.find(g => g.group_code === group)
    const active = data?.services.filter(s => s.enabled) ?? []
    const missing = active.filter(s => s.availability !== 'available')
    const credentials = data?.engines.filter(e => !e.available).map(e => t(`moderation.providers.${e.engine}`))
    const displayTime = data && new Date(data.as_of).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })

    const [handled, setHandled] = useState(selection)
    if (visible && selection && handled !== selection && saving === 0) {
        setHandled(selection)
        if (selection.group !== group) {
            if (drafts.size) setNext(selection.group)
            else setGroup(selection.group)
        }
    }

    useEffect(() => {
        if (visible && selection?.group === group && selection.service && !loading && data) {
            document.getElementById('review-' + selection.service)?.scrollIntoView?.({ block: 'nearest' })
        }
    }, [visible, selection, group, loading, data])

    function swapGroup(code: string) {
        setDrafts(new Map())
        setGroup(code)
        setNext(undefined)
    }

    return (
        <div className="flex flex-col gap-4" aria-busy={loading}>
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex min-w-0 grow flex-wrap items-end gap-4">
                    <Field label={t('moderation.group')} className="w-full sm:max-w-xs">
                        <Select aria-label={t('moderation.group')} options={(data?.groups ?? []).map(g => ({
                            value: g.group_code, label: g.display_name, description: g.group_code,
                        }))} value={group} disabled={loading || !data || saving > 0}
                            placeholder={loading ? t('moderation.loading') : group}
                            onChange={value => {
                                if (group === value) return
                                if (drafts.size) setNext(value)
                                else swapGroup(value)
                            }} />
                    </Field>
                    {selected && (
                        <span className="flex items-center gap-2 pb-2 text-sm text-fg-subtle">
                            <Icon icon={UsersRound} size={16} />{t('moderation.members', { count: selected.members })}
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {displayTime && <span className="text-xs text-fg-subtle">{displayTime}</span>}
                    <Button size="sm" variant="secondary" onClick={reload} disabled={loading || saving > 0 || cooldown > 0}
                        iconLeft={<Icon icon={RefreshCw} size={15} className={loading ? 'animate-spin motion-reduce:animate-none' : undefined} />}>
                        {t('moderation.refresh')}
                    </Button>
                </div>
            </div>
            {error && <Callout tone="danger">{t(`moderation.errors.${error}`, { count: cooldown })}</Callout>}
            {loading && !data && <p role="status" className="py-6 text-fg-subtle">{t('moderation.loading')}</p>}
            {data && <>
                {!data.capabilities?.can_publish && <Callout tone="info">{t('moderation.ops.restricted')}</Callout>}
                <p className="text-sm leading-relaxed text-fg-subtle">{t('moderation.groupHelp')}</p>
                {!!credentials?.length && <Callout tone="warning" icon={<Icon icon={Info} size={17} />}>
                    {t('moderation.credentials', { engines: credentials.join(', ') })}
                </Callout>}
                <Card className="min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
                        <h2 className="font-display text-h3 font-semibold text-fg">{t('moderation.servicesTitle')}</h2>
                        <div className="flex flex-wrap gap-2">
                            <Badge tone={active.length ? 'arcane' : 'neutral'}>
                                {t('moderation.enabledCount', { count: active.length, total: data.services.length })}
                            </Badge>
                            {missing.length > 0 && <Badge tone="warning">{t('moderation.missing', { count: missing.length })}</Badge>}
                        </div>
                    </div>
                    <div className="divide-y divide-line">
                        {data.services.map(row => (
                            <ServiceRow key={group + '/' + row.service} row={row} config={data} loseAccess={loseAccess}
                                disabled={loading || !!error} refreshing={loading || !!saving || cooldown > 0}
                                onPending={pending => setSaving(n => n + (pending ? 1 : -1))}
                                local={drafts.get(row.service)}
                                setLocal={draft => setDrafts(before => {
                                    const after = new Map(before)
                                    if (draft) after.set(row.service, draft)
                                    else after.delete(row.service)
                                    return after
                                })}
                                onSaved={saved => update(current => ({ ...current,
                                    services: current.services.map(item => item.service === saved.service ? saved : item) }))}
                                onReload={reload} />
                        ))}
                    </div>
                </Card>
            </>}
            <Modal open={!!next} title={t('moderation.leaveTitle')} onClose={() => setNext(undefined)}
                footer={<>
                    <Button variant="ghost" onClick={() => setNext(undefined)}>{t('moderation.cancel')}</Button>
                    <Button variant="danger" onClick={() => next && swapGroup(next)}>{t('moderation.discard')}</Button>
                </>}>
                <p className="text-sm text-fg-subtle">{t('moderation.leaveGroup')}</p>
            </Modal>
        </div>
    )
}

interface RowProps {
    config: ModerationConfig
    row: ReviewRow
    loseAccess: AccessLost
    onPending: (working: boolean) => void
    onSaved: (row: ReviewRow) => void
    local?: Draft
    setLocal: (draft?: Draft) => void
    onReload: () => void
    disabled: boolean
    refreshing: boolean
}

function ServiceRow({ row, config, loseAccess, onSaved, local, setLocal, onPending, onReload, disabled, refreshing }: RowProps) {
    const { t } = useTranslation()
    const [showHistory, setShowHistory] = useState(false)
    const [failedRow, setFailedRow] = useState<ReviewRow>()
    const draft = local ?? editRow(row, config.catalog_revision)
    const change = policyChange(row, config, draft)
    const [dialog, setDialog] = useState<'settings' | 'disable'>()
    const [status, setStatus] = useState<'saving' | 'saved' | PanelError>()
    const [wait, setWait] = useState(0)
    const pending = useRef<AbortController | null>(null)
    useEffect(() => () => pending.current?.abort(), [])
    useEffect(() => {
        if (!wait) return
        const timer = window.setTimeout(() => setWait(n => n - 1), 1000)
        return () => window.clearTimeout(timer)
    }, [wait])
    const label = t(`moderation.services.${row.service}`)
    const busy = status === 'saving'
    const uncertain = status === 'conflict' || status === 'unavailable' || status === 'missing'
    const reloadFirst = uncertain && failedRow === row
    const compared = !reloadFirst && (uncertain || change.changedVersion)
    const locked = disabled || busy || reloadFirst || (compared && change.dirty) || !config.capabilities?.can_edit_drafts
    const turningOff = row.enabled && !draft.enabled
    const types: readonly ReviewModality[] = SERVICE_MODALITIES[row.service]
    const canOverride = !['voice_studio', 'image_upload'].includes(row.service)
    const usesClef = types.filter(type => draft.engines[type] === 'clef')
    function update(fields: Partial<Draft>) {
        const next = { ...draft, ...fields }
        const dirty = policyChange(row, config, next).dirty
        setLocal(dirty ? next : undefined)
        if (!wait) setStatus(undefined)
    }
    function reset() {
        setLocal(undefined)
        setStatus(undefined)
        setDialog(undefined)
    }
    async function save() {
        if (!config.capabilities?.can_publish || !change.canSave || pending.current || locked || wait) return
        const controller = new AbortController()
        pending.current = controller
        onPending(true)
        setStatus('saving')
        setDialog(undefined)
        try {
            const saved = await apiService.updateModeration(row.service, draft.version, {
                group_code: config.group_code, catalog_revision: draft.catalog, ...change.settings,
            }, config.threshold_categories, controller.signal)
            if (controller.signal.aborted) return
            onSaved(saved)
            setLocal(undefined)
            setStatus('saved')
        } catch (error) {
            if (controller.signal.aborted) return
            const reason = panelError(error, loseAccess)
            setFailedRow(row)
            if (error instanceof ApiError && reason === 'limited') setWait(error.retryAfterSeconds ?? 1)
            setStatus(reason)
        } finally {
            pending.current = null
            onPending(false)
        }
    }
    const saveButton = config.capabilities?.can_publish && (
        <Button size="sm" disabled={!change.canSave || locked || wait > 0}
            onClick={() => turningOff ? setDialog('disable') : void save()}>
            {busy ? t('moderation.saving') : t('moderation.save')}
        </Button>
    )
    return (
        <section id={'review-' + row.service} aria-label={label} className={cx('min-w-0 px-4 py-4 sm:px-5', change.dirty && 'bg-arcane-500/5')}>
            <div className="grid min-w-0 items-start gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
                <SwitchRow variant="plain" className="py-1" label={label} checked={draft.enabled} disabled={locked}
                    description={change.dirty ? t('moderation.unsaved') : !row.enabled ? t('moderation.off') :
                        row.availability === 'available' ? t('moderation.on') : t('moderation.needsSetup')}
                    onChange={enabled => update(enabled ? { enabled } : { ...(row.enabled ? editRow(row, config.catalog_revision) : draft), enabled })} />
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    {types.map(type => <EngineChoice key={type} config={config} row={row} draft={draft} type={type}
                        disabled={locked || turningOff}
                        onChange={key => update({ engines: { ...draft.engines, [type]: key } })} />)}
                </div>
                <div className="flex flex-wrap items-center gap-1 lg:flex-col lg:items-end">
                <Button variant="ghost" size="sm" className="justify-self-start lg:mt-2"
                    iconLeft={<Icon icon={Settings2} size={16} />} iconRight={<Icon icon={ChevronRight} size={14} />}
                    onClick={() => setDialog('settings')} aria-label={t('moderation.configure', { service: label })}>
                    {t('moderation.options')}
                </Button>
                <Button variant="ghost" size="sm" disabled={busy || disabled || change.invalid} onClick={() => setShowHistory(true)}>
                    {t('moderation.ops.history')}
                </Button>
                </div>
            </div>
            {(change.dirty || status || reloadFirst || wait > 0) && (
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2" role="status">
                    {reloadFirst ? <>
                        <span className="mr-auto text-sm text-amber-500">{t(status === 'unavailable'
                            ? 'moderation.uncertain' : 'moderation.errors.conflict')}</span>
                        <Button size="sm" variant="secondary" disabled={refreshing}
                            onClick={onReload}>{t('moderation.refresh')}</Button>
                    </> : compared && change.dirty ? (
                        <PolicyComparison row={row} config={config} draft={draft} disabled={disabled}
                            discard={reset} review={() => update(mergeEdits(row, config, draft))} />
                    ) : <>
                        {(status === 'saved' || compared) && <span className="flex items-center gap-1 text-sm text-verdant-500">
                            <Icon icon={Check} size={15} />{t(compared ? 'moderation.synced' : 'moderation.saved')}</span>}
                        {wait > 0 && <span className="text-sm text-amber-500">{t('moderation.errors.limited', { count: wait })}</span>}
                        {(status === 'invalid' || change.invalid || draft.enabled && !change.ready && change.dirty) &&
                            <span className="mr-auto text-sm text-amber-500">{t(change.invalid ? 'moderation.badThresholds' :
                                status === 'invalid' ? 'moderation.errors.invalid' : 'moderation.needsSetup')}</span>}
                        {change.dirty && <>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={reset}>{t('moderation.discard')}</Button>
                            {saveButton}
                        </>}
                    </>}
                </div>
            )}
            {showHistory && <RevisionDrawer row={row} settings={change.settings} config={config} loseAccess={loseAccess}
                close={() => setShowHistory(false)} refresh={onReload} load={settings => {
                    const candidate = editRow({ ...row, ...settings }, config.catalog_revision)
                    setLocal({ ...candidate, original: row })
                    setShowHistory(false)
                }} />}
            <Drawer open={dialog === 'settings'} title={label} eyebrow={t('moderation.options')}
                onClose={() => setDialog(undefined)} footer={<>
                    <Button variant="ghost" size="sm" onClick={() => setDialog(undefined)}>{t('moderation.close')}</Button>
                    {change.dirty && saveButton}
                </>}>
                <div className="flex flex-col gap-5 text-sm text-fg-subtle">
                    <p>{t(`moderation.scope.${row.service}`)}</p>
                    <p>{t('moderation.revision', { version: row.row_version })}</p>
                    {canOverride && <SwitchRow label={t('moderation.overrides')} description={t('moderation.overrideHelp')}
                        checked={draft.allow_profile_override} disabled={locked || turningOff}
                        onChange={allow_profile_override => update({ allow_profile_override })} />}
                    {types.map(type => {
                        const info = config.engines.find(e => e.engine === draft.engines[type])!
                        return (
                            <div key={type} className="flex flex-col gap-1">
                                <h3 className="font-semibold text-fg">{t(`moderation.types.${type}`)} · {info.model}</h3>
                                <span>{info.coverage[type]?.map(id => t(`moderation.categories.${id}`, { defaultValue: id })).join(' · ')}</span>
                            </div>
                        )
                    })}
                    {usesClef.length > 0 && <p>{t('moderation.thresholdHelp')}</p>}
                    {usesClef.map(type => (
                        <fieldset key={type} className="grid min-w-0 grid-cols-2 gap-3" disabled={locked || turningOff}>
                            <legend className="mb-3 font-semibold text-fg">
                                {t('moderation.thresholds', { type: t(`moderation.types.${type}`) })}
                            </legend>
                            {config.threshold_categories.map(id => {
                                const value = draft.fields[type]?.[id] ?? ''
                                return <Field key={id} label={t(`moderation.categories.${id}`, { defaultValue: id })}
                                    error={value && probability(value) === null ? t('moderation.invalidNumber') : undefined}>
                                    <Input inputMode="decimal" controlSize="sm" value={value} placeholder="0 – 1"
                                        onChange={e => update({ fields: { ...draft.fields,
                                            [type]: { ...draft.fields[type], [id]: e.target.value } } })} />
                                </Field>
                            })}
                        </fieldset>
                    ))}
                    {change.invalid && <Callout tone="warning">{t('moderation.badThresholds')}</Callout>}
                    {draft.enabled && !change.ready && <Callout tone="warning">{t('moderation.needsSetup')}</Callout>}
                </div>
            </Drawer>
            <Modal open={dialog === 'disable'} title={t('moderation.disableTitle', { service: label })}
                onClose={() => setDialog(undefined)} footer={<>
                    <Button variant="ghost" onClick={() => setDialog(undefined)}>{t('moderation.cancel')}</Button>
                    <Button variant="danger" onClick={() => void save()} disabled={locked || !change.canSave}>{t('moderation.disable')}</Button>
                </>}>
                <p className="text-sm leading-relaxed text-fg-subtle">{t('moderation.disableText', {
                    group: config.groups.find(g => g.group_code === config.group_code)?.display_name,
                    engines: [...new Set(types.map(type => t(`moderation.providers.${row.engines[type]}`)))].join(', '),
                })}</p>
            </Modal>
        </section>
    )
}
