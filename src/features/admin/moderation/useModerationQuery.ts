import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '@/infrastructure/api'

export type AccessLost = () => void
export type PanelError = 'access' | 'missing' | 'conflict' | 'unavailable' | 'invalid' | 'limited'

export function panelError(error: unknown, loseAccess: AccessLost): PanelError {
    if (error instanceof ApiError) {
        if ([401, 403].includes(error.status)) {
            loseAccess()
            return 'access'
        }
        if (error.status === 404) return 'missing'
        if ([409, 412, 428].includes(error.status)) return 'conflict'
        if (error.status === 422) return 'invalid'
        if (error.status === 429) return 'limited'
    }
    return 'unavailable'
}

/** Queries do not retain another group's data, even for the first render after a switch. */
export function useModerationQuery<T>(read: (signal: AbortSignal) => Promise<T>, loseAccess: AccessLost) {
    const [attempt, setAttempt] = useState(0)
    const [answer, setAnswer] = useState<{
        read: typeof read
        attempt: number
        data?: T
        error?: PanelError
    }>()
    const [cooldown, setCooldown] = useState(0)
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        read(signal).then(data => {
            if (!signal.aborted) setAnswer({ read, attempt, data })
        }, error => {
            if (signal.aborted) return
            const reason = panelError(error, loseAccess)
            if (reason === 'limited') setCooldown(error.retryAfterSeconds ?? 1)
            setAnswer(last => ({ read, attempt, error: reason, data: last?.read === read ? last.data : undefined }))
        })
        return () => controller.abort()
    }, [read, attempt, loseAccess])

    useEffect(() => {
        if (!cooldown) return
        const timer = window.setTimeout(() => setCooldown(left => left - 1), 1000)
        return () => window.clearTimeout(timer)
    }, [cooldown])
    const reload = useCallback(() => { if (!cooldown) setAttempt(n => n + 1) }, [cooldown])
    const same = answer?.read === read
    const current = same && answer.attempt === attempt
    return {
        data: same ? answer.data : undefined,
        loading: !current,
        error: current ? answer.error : undefined,
        cooldown,
        reload,
        update: (change: (data: T) => T) => setAnswer(last => last?.read === read && last.data
            ? { ...last, data: change(last.data) } : last),
    }
}
