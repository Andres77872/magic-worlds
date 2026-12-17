import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import type { Continuity, LocalFact, LoreChange, LoreFamily, LorePolicy, LoreReport } from '@/infrastructure/api/loreContext'
import { Button, Callout, Field, Input, Select, SwitchRow, Textarea } from '@/ui/primitives'
import { generateUUID } from '@/utils/uuid'
import { PublishFact } from './PublishFact'
import { LoreDecisionList } from './LoreDecisionList'

interface Props {
    family: LoreFamily
    sessionId: number
    workspaceId?: string | null
    messageId?: number
    readOnly: boolean
}
const initial: LocalFact = { subject: '', property: '', value: '', audience: 'fact' }
const changed = 'lorebook:continuity'
export function SessionContinuity(props: Props) {
    const { t } = useTranslation()
    const [open, setOpen] = useState(false)
    return <details onToggle={e => setOpen(e.currentTarget.open)} className="my-2 min-w-0 font-ui text-xs text-parchment-300">
        <summary className="cursor-pointer py-1 text-arcane-300">{t(props.messageId ? 'lorePlan.trace' : 'lorePlan.continuity')}</summary>
        {open && <SessionBody key={JSON.stringify([props.workspaceId, props.family, props.sessionId, props.messageId])} {...props} />}
    </details>
}

function SessionBody({ family, sessionId, workspaceId, messageId, readOnly }: Props) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const [state, setState] = useState<Continuity>()
    const [report, setReport] = useState<LoreReport>()
    const [page, setPage] = useState(0)
    const [refresh, setRefresh] = useState(0)
    const [fact, setFact] = useState(initial)
    const [undo, setUndo] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [request, setRequest] = useState<{ key: string; id: string }>()
    useEffect(() => {
        if (!api) return
        let live = true
        const reload = () => setRefresh(n => n + 1)
        const fail = () => { if (live) setError('error') }
        void api.sessionLore(family, sessionId).then(value => { if (live) setState(value) }).catch(fail)
        if (messageId) void api.replyLore(family, sessionId, messageId, page).then(value => {
            if (live) setReport(value)
        }).catch(fail)
        window.addEventListener(changed, reload)
        return () => { live = false; window.removeEventListener(changed, reload) }
    }, [api, family, sessionId, messageId, page, refresh])
    const write = async (data: LoreChange) => {
        if (!api || !state || busy || readOnly) return
        setBusy(true)
        setError('')
        const key = JSON.stringify([state.revision, data])
        const requestId = request?.key === key ? request.id : generateUUID()
        setRequest({ key, id: requestId })
        try {
            const next = await api.sessionLore(family, sessionId, { ...data, revision: state.revision, requestId })
            setState(next)
            setRequest(undefined)
            setUndo('')
            if (data.op === 'fact') setFact(initial)
            window.dispatchEvent(new Event(changed))
        } catch { setError('conflict') }
        finally { setBusy(false) }
    }
    const policy = (patch: Partial<LorePolicy>) => {
        if (state) void write({ op: 'policy', policy: { ...state.policy, ...patch } })
    }
    const options = (keys: string[]) => keys.map(value => ({ value, label: t(`lorePlan.${value}`) }))
    const facts = state?.facts ?? []
    const choices = report?.decision?.results.filter(r => r.entryType === 'state' && r.status === 'activated') ?? []
    const selected = messageId ? facts.filter(f => f.sourceMessageId === messageId || report?.decision?.factIds?.includes(f.id)) : facts
    return <div className="grid gap-3 rounded-md border border-line bg-ink-800 p-3">
        {error && <Callout tone="warning">{t(`lorePlan.${error}`)}
            <Button size="sm" variant="ghost" onClick={() => { setError(''); setRefresh(n => n + 1) }}>{t('lorePlan.retry')}</Button>
        </Callout>}
        {report && <>
            <p>{t(`lorePlan.${report.state}`)}</p>
            {report.decision && <LoreDecisionList data={report.decision} muted={state?.muted}
                onMute={!state || busy || readOnly ? undefined : target => void write({ op: 'mute', target, muted: !state.muted.includes(target) })} />}
            <div className="flex gap-2">
                {page > 0 && <Button size="sm" variant="ghost" onClick={() => setPage(page - 100)}>{t('lorePlan.prev')}</Button>}
                {page + 100 < report.total && <Button size="sm" variant="ghost" onClick={() => setPage(page + 100)}>{t('lorePlan.more')}</Button>}
            </div>
        </>}
        {state && !messageId && <fieldset disabled={busy || readOnly} className="grid min-w-0 gap-2">
            <SwitchRow variant="plain" label={t('lorePlan.policy')} checked={state.policy.version === 2}
                onChange={on => policy({ version: on ? 2 : 1, history: 'current', includePersona: false })} />
            {state.policy.version === 2 && <>
                <Field label={t('lorePlan.history')}><Select size="sm" value={state.policy.history} options={options(['current','user','both'])}
                    onChange={history => policy({ history: history as LorePolicy['history'] })} /></Field>
                {family === 'character-chats' && <SwitchRow variant="plain" label={t('lorePlan.includePersona')}
                    checked={state.policy.includePersona} onChange={includePersona => policy({ includePersona })} />}
            </>}
            {state.muted.map(target => <Button key={target} variant="ghost" size="sm" onClick={() => void write({ op: 'mute', target, muted: false })}>
                {t('lorePlan.unmute')} · {target}
            </Button>)}
        </fieldset>}
        {selected.map(row => <div key={row.id} className="grid gap-1 border-t border-line py-2">
            <strong className="break-words text-parchment-100">{row.subject} · {row.property}</strong>
            <p className="whitespace-pre-wrap break-words">{row.value}</p>
            <p>{t(`lorePlan.${row.audience}`)} · {t(`lorePlan.${row.status}`)} {row.sourceMessageId && `· #${row.sourceMessageId}`}</p>
            {row.once && <span>{t('lorePlan.once')}</span>}
            {row.previousId && <p>{t('lorePlan.previous')} · {facts.find(f => f.id === row.previousId)?.value}</p>}
            {row.overrides && <p>{t('lorePlan.override')} · {row.overrides.entryId}</p>}
            {!readOnly && row.status !== 'consumed' && (undo === row.id ?
                <div className="grid gap-1">
                    <p>{t('lorePlan.impact', { count: facts.filter(f => f.requires === row.id && f.status === 'active').length })}</p>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => void write({ op: 'undo', target: row.id })}>{t('lorePlan.undo')}</Button>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setUndo('')}>{t('common.cancel')}</Button>
                </div> : <Button variant="ghost" size="sm" disabled={busy} onClick={() => setUndo(row.id)}>{t('lorePlan.undo')}</Button>)}
            {!readOnly && row.status === 'active' && row.audience === 'fact' &&
                <PublishFact fact={row} workspaceId={workspaceId} />}
        </div>)}
        {state && !readOnly && <details>
            <summary className="cursor-pointer text-parchment-100">{t(messageId ? 'lorePlan.sourceFact' : 'lorePlan.add')}</summary>
            <fieldset disabled={busy} className="mt-2 grid min-w-0 gap-2">
                <p>{t('lorePlan.note')}</p>
                {(['subject', 'property'] as const).map(k => <Field key={k} label={t(`lorePlan.${k}`)}><Input
                    value={fact[k]} onChange={e => setFact({ ...fact, [k]: e.target.value })} /></Field>)}
                <Field label={t('lorePlan.value')}><Textarea value={fact.value} onChange={e => setFact({ ...fact, value: e.target.value })} /></Field>
                <Field label={t('lorePlan.audience')}><Select value={fact.audience} options={options(['fact','claim','private'])}
                    onChange={value => setFact({ ...fact, audience: value as LocalFact['audience'], once: value === 'private' ? false : fact.once, overrides: value === 'fact' ? fact.overrides : undefined })} /></Field>
                {choices.length > 0 && fact.audience === 'fact' && <Field label={t('lorePlan.override')}>
                    <Select value={fact.overrides ? JSON.stringify(fact.overrides) : 'none'} options={[...options(['none']),
                        ...choices.map(({ entryId, lorebookId, title }) => ({ value: JSON.stringify({ entryId, lorebookId }), label: title }))]}
                        onChange={v => setFact({ ...fact, overrides: v === 'none' ? undefined : JSON.parse(v) })} />
                </Field>}
                {fact.audience !== 'private' && <SwitchRow variant="plain" label={t('lorePlan.once')}
                    checked={!!fact.once} onChange={once => setFact({ ...fact, once })} />}
                {family === 'adventure-sessions' && <Field label={t('lorePlan.depends')}><Select value={fact.requires || 'none'}
                    options={[...options(['none']), ...facts.filter(f => f.status === 'active' && f.audience !== 'private')
                        .map(f => ({ value: f.id, label: [f.subject, f.property, f.value].join(' · ') }))]}
                    onChange={value => setFact({ ...fact, requires: value === 'none' ? null : value })} /></Field>}
                <Button size="sm" disabled={!!error || !fact.value.trim() || !fact.subject.trim() || !fact.property.trim()}
                    onClick={() => void write({ ...fact, op: 'fact', sourceMessageId: messageId })}>{t('lorePlan.add')}</Button>
            </fieldset>
        </details>}
    </div>
}
