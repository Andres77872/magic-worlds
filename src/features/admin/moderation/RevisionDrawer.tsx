import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import type { ModerationConfig, ReviewRow, ReviewSettings } from '@/shared/types/adminModeration.types'
import type { OpsResponses, PolicyDraft } from '@/shared/types/moderationOps.types'
import { generateUUID } from '@/utils/uuid'
import { Badge, Button, Callout, Card, Disclosure, Drawer, Modal } from '@/ui/primitives'
import { utc } from './detectionFormat'
import { useModerationQuery, panelError, type AccessLost } from './useModerationQuery'

interface Props {
    config: ModerationConfig
    row: ReviewRow
    settings: ReviewSettings
    load: (settings: ReviewSettings) => void
    loseAccess: AccessLost
    close: () => void
    refresh: () => void
}

function Comparison({ current, settings }: { current: ReviewSettings; settings: ReviewSettings }) {
    const { t } = useTranslation()
    const describe = (v: ReviewSettings) => [
        t(v.enabled ? 'moderation.on' : 'moderation.off'),
        t(v.allow_profile_override ? 'moderation.profileOn' : 'moderation.profileOff'),
        ...Object.entries(v.engines).map(([m,e]) => t('moderation.types.' + m) + ' · ' + t('moderation.providers.' + e)),
        ...Object.entries(v.thresholds).flatMap(([m, fields]) => Object.entries(fields).map(([k,v]) =>
            t('moderation.types.' + m) + ' · ' + t('moderation.categories.' + k, { defaultValue: k }) + ' ' + v)),
    ]
    return <div className="grid gap-3 py-3 text-xs sm:grid-cols-2">
        {[current, settings].map((v,i) => <div key={i} className="space-y-1">
            <strong>{t(i ? 'moderation.compareLocal' : 'moderation.compareSaved')}</strong>
            {describe(v).map(line => <p key={line} className={describe(i ? current : settings).includes(line) ? 'text-fg-subtle' : 'text-ember-300'}>{line}</p>)}
        </div>)}
    </div>
}

export function RevisionDrawer({ config, row, settings, load, loseAccess, close, refresh }: Props) {
    const { t, i18n } = useTranslation()
    const [cursors, setCursors] = useState<string[]>([])
    const [preview, setPreview] = useState<OpsResponses['drafts/preview']>()
    const [confirm, setConfirm] = useState<number | 'publish'>()
    const [busy, setBusy] = useState(false)
    const [uncertain, setUncertain] = useState(false)
    const controller = useRef<AbortController | null>(null)
    useEffect(() => () => controller.current?.abort(), [])
    const { group_code, catalog_revision, capabilities } = config
    const { service } = row
    const read = useCallback(async (signal: AbortSignal) => {
        const [history, edit] = await Promise.all([
            apiService.moderationOps('revisions/search', { group_code, service, cursor: cursors[cursors.length - 1] }, signal),
            apiService.moderationOps('drafts/read', { group_code, service }, signal),
        ])
        return { ...history, draft: edit.draft }
    }, [group_code, service, cursors])
    const { data, error, loading, cooldown, reload, update } = useModerationQuery(read, loseAccess)
    const draft = data?.draft
    const locked = !data || loading || busy || !!error || uncertain
    const target = { group_code, service, base_version: Number(row.row_version) }
    const canEdit = capabilities?.can_edit_drafts === true
    const canPublish = capabilities?.can_publish && draft && draft.base_version === target.base_version &&
        draft.catalog_revision === catalog_revision && !draft.issues.length && preview && !preview.issues.length && Object.keys(preview.diff).length > 0

    async function run(action: 'save' | 'discard' | 'restore' | 'publish' | 'preview', source?: number) {
        if (locked || controller.current) return
        const request = new AbortController()
        controller.current = request
        setBusy(true)
        setConfirm(undefined)
        try {
            if (action === 'preview' && draft) {
                const result = await apiService.moderationOps('drafts/preview', { draft_id: draft.draft_id, version: draft.version, period: '24h' }, request.signal)
                if (!request.signal.aborted) setPreview(result)
                return
            }
            const mutation_id = generateUUID()
            const body = action === 'restore' ? { ...target, source_version: source, mutation_id }
                : action === 'save' ? { ...target, settings, catalog_revision, mutation_id }
                    : action === 'publish' ? { draft_id: draft?.draft_id, draft_version: draft?.version, base_version: draft?.base_version, catalog_revision, mutation_id }
                        : { draft_id: draft?.draft_id, mutation_id }
            const result = await apiService.moderationOps(action === 'restore' ? 'drafts/restore' : action === 'save' ? 'drafts/save'
                : action === 'publish' ? 'drafts/publish' : 'drafts/discard', body, request.signal,
                action === 'publish' ? target.base_version : draft?.version ?? 0)
            if (request.signal.aborted) return
            setPreview(undefined)
            if (action === 'publish') {
                close()
                refresh()
            } else update(last => ({ ...last, draft: result.draft }))
        } catch (err) {
            if (!request.signal.aborted && panelError(err, loseAccess) !== 'access') setUncertain(true)
        } finally {
            controller.current = null
            if (!request.signal.aborted) setBusy(false)
        }
    }
    function saved(value: PolicyDraft) {
        return <Card className="space-y-2 p-4">
            <Badge tone="warning">{t('moderation.ops.publication')} · {value.version}</Badge>
            <p>{t('moderation.ops.expires')} · {utc(value.expires_at, i18n.language)} UTC</p>
            <Comparison current={row} settings={value.settings} />
            {(value.base_version !== target.base_version || value.catalog_revision !== catalog_revision) &&
                <Callout tone="warning">{t('moderation.ops.changed')}</Callout>}
            {value.issues.length > 0 && <Callout tone="warning">{t('moderation.needsSetup')}</Callout>}
            <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={locked || value.catalog_revision !== catalog_revision}
                    onClick={() => load(value.settings)}>{t('moderation.ops.load')}</Button>
                <Button size="sm" variant="secondary" disabled={locked} onClick={() => void run('preview')}>{t('moderation.ops.preview')}</Button>
                {canEdit && <Button size="sm" variant="ghost" disabled={locked} onClick={() => void run('discard')}>{t('moderation.ops.discard')}</Button>}
            </div>
            {preview && <div className="space-y-2" role="status">
                <p>{t('moderation.ops.members')} · {preview.affected_members}</p>
                <p>{t('moderation.ops.observed')} · {preview.observed_operations}</p>
                <p>{t('moderation.ops.differences')} · {Object.keys(preview.diff).length}</p>
                <p>{t('moderation.ops.previewHint')}</p>
                {canPublish && <Button size="sm" disabled={locked} onClick={() => setConfirm('publish')}>{t('moderation.ops.publish')}</Button>}
            </div>}
        </Card>
    }

    return <Drawer open size="lg" title={t('moderation.ops.history')} eyebrow={t('moderation.services.' + row.service)} onClose={close}>
        <div className="flex flex-col gap-4 text-sm text-fg-subtle" aria-busy={loading || busy}>
            {error && <Callout tone="danger">{t('moderation.errors.' + error, {count: cooldown})}</Callout>}
            {uncertain && <Callout tone="warning">{t('moderation.ops.draftError')}</Callout>}
            {(error || uncertain) && <Button variant="secondary" disabled={!!cooldown} onClick={() => { setUncertain(false); setPreview(undefined); reload(); refresh() }}>{t('moderation.refresh')}</Button>}
            {!canEdit && <Callout tone="info">{t('moderation.ops.restricted')}</Callout>}
            <Comparison current={row} settings={settings} />
            {canEdit && <Button size="sm" disabled={locked} onClick={() => void run('save')}>{t('moderation.ops.save')}</Button>}
            {draft && saved(draft)}
            <h3 className="font-display text-h3 text-fg">{t('moderation.history')}</h3>
            {loading && <p role="status">{t('moderation.loading')}</p>}
            {data?.items.map(item => <Disclosure key={item.version} title={t('moderation.revision', { version: item.version })}
                summary={t('moderation.ops.' + item.source)} headingLevel={4}>
                <div className="p-3">
                    {item.recorded_at && <p>{utc(item.recorded_at, i18n.language)} UTC · {item.actor_label}</p>}
                    <Comparison current={row} settings={item.settings} />
                    {canEdit && <Button size="sm" variant="secondary" disabled={locked} onClick={() => setConfirm(item.version)}>{t('moderation.ops.prepare')}</Button>}
                </div>
            </Disclosure>)}
            <div className="flex justify-between">
                <Button size="sm" variant="ghost" disabled={locked || !cursors.length} onClick={() => setCursors(cursors.slice(0,-1))}>{t('moderation.previous')}</Button>
                <Button size="sm" variant="ghost" disabled={locked || !data?.next_cursor} onClick={() => data?.next_cursor && setCursors([...cursors,data.next_cursor])}>{t('moderation.next')}</Button>
            </div>
        </div>
        <Modal open={confirm !== undefined} title={t(confirm === 'publish' ? 'moderation.ops.publish' : 'moderation.ops.prepare')}
            onClose={() => setConfirm(undefined)} footer={<>
                <Button variant="ghost" onClick={() => setConfirm(undefined)}>{t('moderation.cancel')}</Button>
                <Button disabled={locked} onClick={() => confirm === 'publish' ? void run('publish') : void run('restore', confirm)}>
                    {t(confirm === 'publish' ? 'moderation.ops.publish' : 'moderation.ops.prepare')}</Button></>}>
            {t(confirm === 'publish' ? 'moderation.ops.publishHint' : 'moderation.ops.restoreHint')}
        </Modal>
    </Drawer>
}
