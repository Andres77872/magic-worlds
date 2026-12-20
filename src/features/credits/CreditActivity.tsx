import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/app/hooks'
import { apiService } from '@/infrastructure/api'
import { validTaskCredit } from '@/infrastructure/api/creditsContract'
import type { CreditPage, TaskCredit } from '@/shared/types/credits.types'
import { Button, Callout } from '@/ui/primitives'

export function CreditLine({ credit, narration = false, compact = false, showNetOnRelease = false }: {
    credit: TaskCredit
    narration?: boolean
    compact?: boolean
    showNetOnRelease?: boolean
}) {
    const { t } = useTranslation()
    if (!validTaskCredit(credit)) return null
    const held = ['held', 'running', 'reconciling'].includes(credit.status)
    const amount = held ? credit.held_credits : credit.status === 'released' ? credit.released_credits : credit.net_credits
    const state = credit.status === 'running' ? 'held' : credit.status
    const parts = [
        narration ? t('accountCredits.turnTotal') : null,
        showNetOnRelease && state === 'released' ? t('accountCredits.receipt.settled', { count: credit.net_credits }) : null,
        t(`accountCredits.receipt.${state}`, { count: amount }),
        t(`accountCredits.${credit.source}`),
        credit.released_credits && state !== 'released' ? t('accountCredits.receipt.released', { count: credit.released_credits }) : null,
        credit.refunded_credits ? t('accountCredits.receipt.refunded', { count: credit.refunded_credits }) : null,
    ]
    const detail = parts.filter(Boolean).join(' · ')
    if (compact && state === 'settled') {
        return <span className="block text-caption text-parchment-100" title={detail}>
            {t('accountCredits.jobTotal', { amount })}
            <span className="sr-only"> · {detail}</span>
        </span>
    }
    return <span className="block text-caption text-parchment-200">{detail}</span>
}

/** Page by action ID so a new entry cannot move the next page or duplicate a receipt. */
export function CreditActivity({ sequence }: { sequence: number }) {
    const { t } = useTranslation()
    const { intlLocale } = useLanguage()
    const [before, setBefore] = useState<string>()
    const [version, setVersion] = useState(0)
    const [result, setResult] = useState<CreditPage | null>(null)
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        const controller = new AbortController()
        void apiService.getCreditHistory(before, controller.signal).then(page => {
            if (controller.signal.aborted) return
            setFailed(false)
            setResult(page)
        }).catch(() => {
            if (!controller.signal.aborted) setFailed(true)
        })
        return () => controller.abort()
    }, [before, sequence, version])
    const date = new Intl.DateTimeFormat(intlLocale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    const select = (id?: string) => {
        setResult(null)
        setFailed(false)
        setBefore(id)
    }
    if (failed) return <Callout role="alert" tone="warning"
        action={<Button variant="secondary" onClick={() => setVersion(v => v + 1)}>{t('common.tryAgain')}</Button>}>
        {t('accountCredits.historyFailed')}
    </Callout>
    if (!result || !result.items.length && !before) return null
    return <section className="flex flex-col gap-3">
        <h3 className="font-display text-h3 text-parchment-50">{t('accountCredits.history')}</h3>
        <ul className="divide-y divide-line-faint">
            {result.items.map(row => <li key={row.action_id} className="flex flex-col gap-1 py-3">
                <div className="flex flex-wrap justify-between gap-1">
                    <span className="font-semibold text-parchment-50">
                        {t(row.with_character_reference ? 'accountCredits.referenceScene' : `accountCredits.operations.${row.operation}`)}
                    </span>
                    <time className="text-caption text-parchment-300" dateTime={row.as_of}>{date.format(new Date(row.as_of))} · #{row.action_id}</time>
                </div>
                <CreditLine credit={{ ...row, source: row.sources[0] }} />
                {row.quantity > 0 && <span className="text-caption text-parchment-300">
                    {row.unit === 'milliseconds' ? t('accountCredits.ms', { count: row.quantity })
                        : t('accountCredits.narrationQuantity', { count: row.quantity })}
                </span>}
            </li>)}
        </ul>
        <div className="flex flex-wrap gap-2">
            {before && <Button variant="ghost" onClick={() => select()}>{t('accountCredits.latest')}</Button>}
            {result.next_before && <Button variant="secondary" onClick={() => select(result.next_before ?? undefined)}>
                {t('accountCredits.older')}
            </Button>}
        </div>
    </section>
}
