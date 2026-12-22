import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCheck, Layers, Plug, RefreshCw } from 'lucide-react'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import type { McpReviewNotice } from '@/shared/types/appAssistantTools.types'
import { McpReviewCard } from '@/features/appAssistant/components/McpReviewCard'
import { useAssistantPages } from '@/features/appAssistant/hooks/useAssistantPages'
import { Button, Callout, Drawer, Icon, IconButton } from '@/ui/primitives'

interface Props {
    notice: McpReviewNotice
    workspace: string
    onClose: (refresh: boolean) => void
    onNext?: () => void
    onDecided?: (decision: 'saved' | 'approved' | 'rejected') => void
    /** Where closing goes when the review was not opened from Notifications. */
    backLabel?: string
}

/** The account inbox only has a pointer. Read, preview and decide with the same
 * captured workspace client, without switching the user's current workspace. */
export function McpNotificationReview({ notice, workspace, onClose, onNext, onDecided, backLabel }: Props) {
    const { t } = useTranslation()
    const api = useScopedApi(notice.workspace_id)
    const [busy, setBusy] = useState(false)
    const [decisionBar, setDecisionBar] = useState<HTMLDivElement | null>(null)
    const [decision, setDecision] = useState<'saved' | 'approved' | 'rejected'>()
    const back = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (decision) back.current?.focus()
    }, [decision])
    const load = useCallback(async (signal: AbortSignal) => {
        if (!api) throw new Error('Missing workspace')
        const page = await api.listMcpOperations(signal, undefined, { preparationId: notice.preparation_id })
        const [item] = page.operations
        if (item && (item.preparation_id !== notice.preparation_id || item.group !== notice.group || item.action !== notice.action
            || item.target.kind !== notice.target_type || item.changes.length !== notice.change_count)) {
            throw new Error('MCP review does not match the notification')
        }
        return page
    }, [api, notice])
    const page = useAssistantPages(load, { immediate: true })
    const item = page.value?.operations[0]
    const resolved = !!page.value && item?.state !== 'pending'
    const close = () => { if (!busy) onClose(resolved) }

    return <Drawer open onClose={close} title={t('appAssistantTools.mcp.reviewTitle')} size="xl"
        icon={<Icon icon={Plug} className="hidden shrink-0 text-arcane-300 sm:block" />} bodyClassName="space-y-2 py-2! max-sm:px-4!"
        footer={resolved ? <>
            <Button size="sm" className="min-h-11" variant={onNext ? 'ghost' : 'primary'} ref={back}
                aria-label={backLabel ?? t('sidebar.notifications.back')} disabled={busy} onClick={close}>
                {backLabel ?? t(onNext ? 'sidebar.notifications.backShort' : 'sidebar.notifications.back')}
            </Button>
            {onNext && <Button size="sm" className="min-h-11" disabled={busy} onClick={onNext}>
                {t('sidebar.notifications.next')}
            </Button>}
        </>
            : !page.loading && !page.failed && item && <div className="w-full space-y-2">
                <p className="text-label text-parchment-200">{t('appAssistantTools.mcp.explain')}</p>
                <div ref={setDecisionBar} />
            </div>}>
        <div className="flex items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-sm text-parchment-200">
                <Icon icon={Layers} className="shrink-0" /><bdi className="wrap-anywhere">{workspace}</bdi>
            </p>
            {decision !== 'rejected' && decision !== 'saved' && <IconButton label={t('appAssistantTools.mcp.refresh')} disabled={busy || page.loading}
                onClick={page.start}><Icon icon={RefreshCw} size={16} /></IconButton>}
        </div>
        {page.loading ? <p role="status">{t('appAssistantTools.mcp.loading')}</p>
            : page.failed ? <Callout tone="warning" role="alert">{t('appAssistantTools.mcp.failedLoad')}</Callout>
            : decision === 'rejected' || decision === 'saved' ? <Callout tone="success" role="status" icon={<Icon icon={CheckCheck} />}>
                {t('appAssistantTools.mcp.' + (decision === 'saved' ? 'applied' : 'rejected'))}
            </Callout>
            : item && api ? <McpReviewCard api={api} item={item} expanded disabled={busy} onBusy={setBusy} decisionBar={decisionBar}
                    onDecision={next => {
                        const made = next === 'saved' ? 'saved' : next ? 'approved' : 'rejected'
                        setDecision(made)
                        onDecided?.(made)
                        page.update(() => ({ operations: next && next !== 'saved' ? [next] : [], next_cursor: null }))
                    }} />
                : <Callout tone="warning" role="status">{t('appAssistantTools.mcp.stale')}</Callout>}
    </Drawer>
}
