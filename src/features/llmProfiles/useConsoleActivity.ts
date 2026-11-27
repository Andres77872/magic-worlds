/**
 * Root's secondary panel: how many models the catalog holds, the recent audit
 * trail, and refreshing the catalog from the providers. Read when the panel is
 * opened, with its own busy state.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import type { LlmAuditEvent } from '@/shared/types/llmProfile.types'
import { useProfileError } from './profileErrors'

export interface ConsoleActivity {
    /** Null until read. */
    modelCount: number | null
    audit: LlmAuditEvent[]
    loading: boolean
    syncing: boolean
    error: string
    notice: string
    /** The panel was opened: read what it shows. */
    show: () => void
    sync: () => void
    clearNotice: () => void
}

/** `stamp` changes when something on the console was saved: the trail is then read again, if it is showing. */
export function useConsoleActivity(stamp: number, onSynced: () => void): ConsoleActivity {
    const { t } = useTranslation()
    const message = useProfileError()
    const [wanted, setWanted] = useState(false)
    const [modelCount, setModelCount] = useState<number | null>(null)
    const [audit, setAudit] = useState<LlmAuditEvent[]>([])
    const [loading, setLoading] = useState(false)
    const [syncing, setSyncing] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [reads, setReads] = useState(0)

    useEffect(() => {
        if (!wanted) return
        let live = true
        setLoading(true)
        // The count needs no rows: one is asked for, and the total is read.
        Promise.all([apiService.getLlmAudit(), apiService.getLlmModels({ credential_mode: 'platform', limit: 1 })]).then(
            ([events, models]) => { if (live) { setAudit(events.items); setModelCount(models.total); setError('') } },
            failure => { if (live) setError(message(failure)) },
        ).finally(() => { if (live) setLoading(false) })
        return () => { live = false }
    }, [wanted, stamp, reads, message])

    const sync = useCallback(() => {
        setSyncing(true); setError(''); setNotice('')
        apiService.syncLlmCatalog().then(result => {
            setNotice(t('llmProfiles.activity.synced', { models: result.model_count, connections: result.connection_count }))
            setReads(value => value + 1)
            onSynced()
        }, failure => setError(message(failure))).finally(() => setSyncing(false))
    }, [message, onSynced, t])

    return { modelCount, audit, loading, syncing, error, notice, show: () => setWanted(true), sync, clearNotice: () => setNotice('') }
}
