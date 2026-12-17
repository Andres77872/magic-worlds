import { isNovelsFeatureEnabled } from '@/shared/featureFlags'
import { useMemo, useState } from 'react'
import { Link2, Loader2, Pin, Plus, Save, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { Lorebook, LorebookAttachment, LorebookAttachmentMode, LorebookTargetKind } from '@/shared'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { ARCHIVED_WORKSPACE_MESSAGE_KEY } from '@/shared/hooks/useWorkspaceReadOnly'
import { ReadOnlyFieldset } from '@/features/creation/common/components/ReadOnlyFieldset'
import { Badge, Button, Field, Icon, SwitchRow, Select, type SelectOption } from '@/ui/primitives'
import { LoreDestination } from './LoreDestination'
import { lorebookResourcesFromMetadata } from '../lorebookResources'
import { normalizeLorebookAttachment } from '../lorebookTransforms'

interface LorebookAttachPanelProps {
    lorebook: Lorebook
    /** The book's workspace (attachments live there); defaults to the committed one. */
    workspaceId?: string | null
    onChange?: (attachments: LorebookAttachment[]) => void
    /** The book's workspace is archived: existing attachments stay listed; nothing can be attached or removed. */
    readOnly?: boolean
    dirty?: boolean
}

function captureLabel(t: TFunction, attachment: LorebookAttachment, current?: string) {
    const capture = attachment.snapshot?.metadata?.capture
    if (!capture || typeof capture !== 'object' || !('sourceStamp' in capture) || typeof capture.sourceStamp !== 'string')
        return t('lorebookStudio.attachPanel.snapshotMode')
    return [capture.sourceStamp.slice(0, 8), current && current !== capture.sourceStamp && t('lorePlan.sourceChanged'),
        'omittedPending' in capture && typeof capture.omittedPending === 'number' && capture.omittedPending > 0
            && t('lorePlan.omitted', { count: capture.omittedPending })].filter(Boolean).join(' · ')
}

function labelTarget(t: TFunction, targetKind: string, targetId?: string | null) {
    if (targetKind === 'global') return t('lorebookStudio.attachPanel.globalDefault')
    return `${targetKind.replace('_', ' ')}${targetId ? ` ${targetId.slice(0, 8)}` : ''}`
}

export function LorebookAttachPanel({ lorebook, workspaceId, onChange, dirty = false, readOnly = false }: LorebookAttachPanelProps) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const { workspaceEpoch, capture, isCurrent } = useWorkspace()
    const [targetKind, setTargetKind] = useState<LorebookTargetKind>('global')
    const [targetId, setTargetId] = useState('')
    const [omit, setOmit] = useState(false)
    const [mode, setMode] = useState<LorebookAttachmentMode>('linked')
    const pending = mode === 'snapshot' && lorebookResourcesFromMetadata(lorebook.metadata)
        .some(r => r.extractionStatus !== 'completed' || r.metadataOutdated)
    const needsSave = mode === 'snapshot' && (dirty || !lorebook.sourceStamp)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    // A committed switch drops the half-filled target form of the previous workspace.
    const [formEpoch, setFormEpoch] = useState(workspaceEpoch)
    if (formEpoch !== workspaceEpoch) {
        setFormEpoch(workspaceEpoch)
        setTargetId('')
        setError(null)
    }

    const targetOptions = useMemo<SelectOption[]>(
        () => [
            { value: 'global', label: t('lorebookStudio.attachPanel.targets.global') },
            { value: 'character', label: t('lorebookStudio.attachPanel.targets.character') },
            { value: 'world', label: t('lorebookStudio.attachPanel.targets.world') },
            { value: 'adventure_template', label: t('lorebookStudio.attachPanel.targets.adventureTemplate') },
            { value: 'adventure_session', label: t('lorebookStudio.attachPanel.targets.adventureSession') },
            { value: 'character_chat', label: t('lorebookStudio.attachPanel.targets.characterChat') },
        ],
        [t],
    )
    const modeOptions = useMemo<SelectOption[]>(
        () => [
            { value: 'linked', label: t('lorebookStudio.attachPanel.linkedBadge') },
            { value: 'snapshot', label: t('lorebookStudio.attachPanel.snapshotBadge') },
        ],
        [t],
    )

    const replaceAttachment = (attachment: LorebookAttachment) => {
        const next = [
            attachment,
            ...lorebook.attachments.filter((item) => item.id !== attachment.id),
        ]
        onChange?.(next)
    }

    const removeAttachment = async (attachmentId: string) => {
        if (readOnly) {
            setError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
            return
        }
        if (!api) return
        const scope = capture()
        setBusyId(attachmentId)
        setError(null)
        try {
            await api.deleteLorebookAttachment(attachmentId)
            if (!isCurrent(scope)) return
            onChange?.(lorebook.attachments.filter((attachment) => attachment.id !== attachmentId))
        } catch (err) {
            if (!isCurrent(scope)) return
            setError(err instanceof Error ? err.message : t('lorebookStudio.attachPanel.errors.deleteFailed'))
        } finally {
            setBusyId(null)
        }
    }

    const attach = async () => {
        if (readOnly) {
            setError(t(ARCHIVED_WORKSPACE_MESSAGE_KEY))
            return
        }
        if (!lorebook.id || !api) return
        const scope = capture()
        setBusyId('new')
        setError(null)
        try {
            const target = targetKind === 'global' ? null : targetId
            const attachment = mode === 'snapshot'
                ? await api.captureLorebook(lorebook, targetKind, target, pending && omit)
                : await api.putLorebookAttachment({ lorebookId: lorebook.id, targetKind, targetId: target, mode, snapshot: null })
            if (!isCurrent(scope)) return
            replaceAttachment(normalizeLorebookAttachment(attachment))
            setOmit(false)
            setTargetId('')
        } catch (err) {
            if (!isCurrent(scope)) return
            setError(err instanceof Error ? err.message : t('lorebookStudio.attachPanel.errors.attachFailed'))
        } finally {
            setBusyId(null)
        }
    }

    return (
        <section aria-label={t('lorebookStudio.attachPanel.title')} className="flex min-w-0 flex-col gap-4 border-t border-parchment-50/10 pt-6">
            <div>
                <h3 className="font-display text-h3 font-semibold text-parchment-50">{t('lorebookStudio.attachPanel.title')}</h3>
                <p className="mt-1 font-narrative text-sm text-parchment-300">
                    {t('lorebookStudio.attachPanel.description')}
                </p>
            </div>

            <ReadOnlyFieldset disabled={readOnly} className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={t('lorebookStudio.attachPanel.targetKindLabel')}>
                        <Select
                            options={targetOptions}
                            value={targetKind}
                            onChange={value => { setTargetId(''); setOmit(false); setTargetKind(value as LorebookTargetKind) }}
                            size="sm"
                        />
                    </Field>
                    <Field label={t('lorebookStudio.attachPanel.modeLabel')}>
                        <Select
                            options={modeOptions}
                            value={mode}
                            onChange={(value) => setMode(value as LorebookAttachmentMode)}
                            size="sm"
                        />
                    </Field>
                </div>
                {targetKind !== 'global' && <LoreDestination key={targetKind} workspaceId={workspaceId} kind={targetKind} value={targetId} onChange={setTargetId} />}
                {needsSave && <p role="status" className="font-ui text-sm text-ember-300">{t('lorePlan.saveFirst')}</p>}
                {pending && !needsSave && <SwitchRow variant="plain" checked={omit} onChange={setOmit} label={t('lorePlan.omit')} />}
                <Button
                    variant="secondary"
                    size="sm"
                    iconLeft={busyId === 'new' ? <Loader2 size={15} className="animate-spin" /> : <Icon icon={Plus} size={15} />}
                    disabled={!lorebook.id || busyId !== null || needsSave || (pending && !omit) || (targetKind !== 'global' && !targetId)}
                    onClick={attach}
                >
                    {lorebook.id ? t('lorebookStudio.attachPanel.attach') : t('lorebookStudio.attachPanel.saveFirst')}
                </Button>
                {error && (
                    <div className="rounded-md border border-blood-500/25 bg-blood-500/10 px-3 py-2 font-ui text-xs text-parchment-200">
                        {error}
                    </div>
                )}
            </ReadOnlyFieldset>

            {lorebook.id && isNovelsFeatureEnabled() && <NovelUses key={JSON.stringify([lorebook.id, workspaceId, workspaceEpoch])}
                bookId={lorebook.id} workspaceId={workspaceId} />}

            {lorebook.attachments.length === 0 ? (
                <div className="px-4 py-6 text-center">
                    <Icon icon={Pin} size={28} className="mx-auto text-arcane-300" />
                    <p className="mt-2 font-ui text-sm text-parchment-200">{t('lorebookStudio.attachPanel.emptyTitle')}</p>
                    <p className="mt-1 font-narrative text-sm text-parchment-400">
                        {t('lorebookStudio.attachPanel.emptyDescription')}
                    </p>
                </div>
            ) : (
                <div className="divide-y divide-parchment-50/10">
                    {lorebook.attachments.map((attachment) => (
                        <div key={attachment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                                <div className="font-ui text-sm font-semibold capitalize text-parchment-50">
                                    {labelTarget(t, attachment.targetKind, attachment.targetId)}
                                </div>
                                <p className="font-ui text-xs text-parchment-400">
                                    {attachment.mode === 'snapshot'
                                        ? captureLabel(t, attachment, lorebook.sourceStamp)
                                        : t('lorebookStudio.attachPanel.linkedMode')}
                                </p>
                            </div>
                            <Badge tone={attachment.mode === 'snapshot' ? 'ember' : 'arcane'} icon={<Icon icon={attachment.mode === 'snapshot' ? Save : Link2} size={11} />}>
                                {attachment.mode === 'snapshot'
                                    ? t('lorebookStudio.attachPanel.snapshotBadge')
                                    : t('lorebookStudio.attachPanel.linkedBadge')}
                            </Badge>
                            <Button
                                variant="ghost"
                                size="sm"
                                iconLeft={busyId === attachment.id ? <Loader2 size={14} className="animate-spin" /> : <Icon icon={Trash2} size={14} />}
                                disabled={busyId !== null || readOnly}
                                onClick={() => void removeAttachment(attachment.id)}
                            >
                                {t('common.delete')}
                            </Button>
                        </div>
                    ))}
                </div>
            )}
        </section>
    )
}


function NovelUses({ bookId, workspaceId }: { bookId: string; workspaceId?: string | null }) {
    const api = useScopedApi(workspaceId)
    const { t } = useTranslation()
    const [items, setItems] = useState<{ id: string; label: string; copies: number }[]>([])
    const [more, setMore] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(false)
    const [loaded, setLoaded] = useState(false)
    const read = async (offset: number) => {
        if (!api || busy) return
        setBusy(true)
        setError(false)
        try {
            const page = await api.loreNovelUsage(bookId, offset)
            setItems(previous => offset ? [...previous, ...page.items] : page.items)
            setMore(page.more)
            setLoaded(true)
        } catch { setError(true) }
        finally { setBusy(false) }
    }
    return <details className="text-sm text-parchment-200" onToggle={ev => { if (ev.currentTarget.open) void read(0) }}>
        <summary className="cursor-pointer font-ui text-arcane-300">{t('lorePlan.usage')}</summary>
        <p className="my-2 text-xs">{t('lorePlan.usageHelp')}</p>
        {error ? <p role="alert">{t('lorePlan.error')}</p> : loaded && !items.length && <p>{t('lorePlan.empty')}</p>}
        {items.map(row => <p key={row.id}>{row.label} · {t('lorePlan.copies', { count: row.copies })}</p>)}
        {more && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void read(items.length)}>{t('lorePlan.more')}</Button>}
    </details>
}
