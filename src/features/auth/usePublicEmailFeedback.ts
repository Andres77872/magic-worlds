import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/infrastructure/api'

/** Display only local copy. A countdown never submits an operation on its own. */
export function usePublicEmailFeedback() {
    const { t } = useTranslation()
    const [failure, setFailure] = useState<string | null>(null)
    const [waiting, setWaiting] = useState(0)
    const [limit, setLimit] = useState(0)

    useEffect(() => {
        if (!limit) return
        const timer = window.setInterval(() => {
            const left = Math.max(0, Math.ceil((limit - Date.now()) / 1000))
            setWaiting(left)
            if (!left) setLimit(0)
        }, 1000)
        return () => window.clearInterval(timer)
    }, [limit])

    const report = useCallback((error: unknown) => {
        if (error instanceof ApiError && error.status === 429) {
            const seconds = error.retryAfterSeconds
            if (seconds && Number.isSafeInteger(seconds) && seconds > 0) {
                setLimit(Date.now() + seconds * 1000)
                setWaiting(seconds)
                setFailure(null)
            } else {
                setFailure('emailAction.limited')
            }
        } else if (error instanceof ApiError && error.code === 'VAL_3007') {
            setFailure('passwordReset.weak')
        } else if (error instanceof ApiError && error.status === 403) {
            setFailure('emailAction.origin')
        } else if (error instanceof ApiError && [400, 422].includes(error.status)) {
            setFailure('emailAction.invalid')
        } else {
            setFailure('emailAction.interrupted')
        }
    }, [])

    return {
        report, waiting,
        clear: () => setFailure(null),
        error: waiting ? t('emailAction.wait', { seconds: waiting }) : failure ? t(failure) : null,
    }
}
