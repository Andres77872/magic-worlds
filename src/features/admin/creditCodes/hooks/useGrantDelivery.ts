import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService, ApiError } from '@/infrastructure/api'
import type { EmailCreditGrant } from '@/shared'
import { dateFromApiTimestamp } from '@/utils/time'

// Match the API's local observation window. An open tab must also age a fresh result.
const FRESH_MS = 300_000

function denied(err: unknown) {
    return err instanceof ApiError && (err.status === 401 || err.status === 403)
}

export function useGrantDelivery(setRows: Dispatch<SetStateAction<EmailCreditGrant[]>>) {
    const { t } = useTranslation()
    const active = useRef<AbortController | null>(null)
    const [syncing, setSyncing] = useState(false)
    const [warning, setWarning] = useState<string | null>(null)
    const [accessLost, setAccessLost] = useState(false)
    const [waiting, setWaiting] = useState(0)
    const [retry, setRetry] = useState<EmailCreditGrant | null>(null)
    const [sending, setSending] = useState(false)
    const pauseUntil = useRef(0)
    const sendingRef = useRef(false)
    useEffect(() => {
        const timer = window.setInterval(() => {
            const now = Date.now()
            setRows(rows => rows.some(row => row.email_delivery_sync === 'fresh') ? rows.map(row => {
                const checked = dateFromApiTimestamp(row.email_delivery_checked_at ?? '')
                return row.email_delivery_sync === 'fresh' && (!checked || now - checked.getTime() > FRESH_MS)
                    ? { ...row, email_delivery_sync: 'stale' } : row
            }) : rows)
        }, 60_000)
        return () => {
            window.clearInterval(timer)
            active.current?.abort()
        }
    }, [setRows])
    useEffect(() => {
        if (!waiting) return
        const id = window.setTimeout(() => setWaiting(Math.max(0, Math.ceil((pauseUntil.current - Date.now()) / 1000))), 1000)
        return () => window.clearTimeout(id)
    }, [waiting])

    const cancel = useCallback(() => {
        active.current?.abort()
        setSyncing(false)
        setWarning(null)
    }, [])

    const refuse = useCallback((err: unknown) => {
        if (!denied(err)) return false
        active.current?.abort()
        setAccessLost(true)
        setRows([])
        return true
    }, [setRows])

    const refresh = useCallback(async (page: EmailCreditGrant[]) => {
        const ids = page.filter(row => row.email_message_id).map(row => row.grant_id)
        if (!ids.length || Date.now() < pauseUntil.current) return
        active.current?.abort()
        const controller = new AbortController()
        active.current = controller
        setSyncing(true)
        setWarning(null)
        try {
            const response = await apiService.refreshEmailGrantStatus(ids, controller.signal)
            if (controller.signal.aborted) return
            const byId = new Map(response.items.map(row => [row.grant_id, row]))
            if (byId.size !== response.items.length || [...byId.keys()].some(id => !ids.includes(id))) {
                throw new Error('Invalid status page')
            }
            if (response.unavailable || response.rejected || response.ignored || byId.size !== ids.length) {
                setWarning(t('admin.creditCodes.emailGrants.partial'))
            }
            setRows(rows => rows.map(row => {
                const item = byId.get(row.grant_id)
                if (!item || row.email_message_id !== item.email_message_id || row.batch_id !== item.batch_id
                    || (item.email_delivery_revision ?? 0) < (row.email_delivery_revision ?? 0)) return row
                // A status read cannot overwrite a concurrent edit or a successful claim.
                return { ...row, email_delivery_status: item.email_delivery_status,
                    email_delivery_checked_at: item.email_delivery_checked_at,
                    email_delivery_revision: item.email_delivery_revision,
                    email_delivery_uncertain: item.email_delivery_uncertain,
                    email_delivery_sync: item.email_delivery_sync }
            }))
        } catch (err) {
            if (controller.signal.aborted || refuse(err)) return
            if (err instanceof ApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
                pauseUntil.current = Date.now() + err.retryAfterSeconds * 1000
                setWaiting(err.retryAfterSeconds)
            }
            setWarning(t('admin.creditCodes.emailGrants.partial'))
            setRows(rows => rows.map(row => ids.includes(row.grant_id) && row.email_message_id
                ? { ...row, email_delivery_sync: 'unavailable' } : row))
        } finally {
            if (!controller.signal.aborted) setSyncing(false)
        }
    }, [refuse, setRows, t])

    const confirm = useCallback(async () => {
        if (!retry || sendingRef.current) return
        sendingRef.current = true
        setSending(true)
        cancel()
        setRetry(null)
        try {
            const updated = await apiService.recoverEmailGrantNotice(retry.grant_id, retry.email_message_id ?? undefined)
            setRows(rows => rows.map(row => row.grant_id === updated.grant_id && row.batch_id === updated.batch_id
                && row.email_message_id === retry.email_message_id ? updated : row))
        } catch (err) {
            if (!refuse(err)) setWarning(t('admin.creditCodes.emailGrants.interrupted'))
        } finally {
            setSending(false)
            sendingRef.current = false
        }
    }, [cancel, refuse, retry, setRows, t])

    return { accessLost, syncing, sending, refresh, cancel, warning, refuse, waiting, retry, setRetry, confirm }
}
