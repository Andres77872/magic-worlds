import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/app/hooks'
import { apiService } from '@/infrastructure/api'
import { narrationCost } from '@/shared/ai/narrationCost'
import { CREDIT_POLICY, type NarrationEstimate, type CreditBalance, type CreditPrompt, type NarrationPrompt, type TaskCredit } from '@/shared/types/credits.types'
import { Button, Chip, Modal } from '@/ui/primitives'
import { validCompactCredit } from '@/infrastructure/api/creditsContract'
import { CreditLine } from './CreditActivity'
import { CREDIT_REFRESH_CHANNEL, CreditsContext } from './context'

export function CreditsProvider({ children }: { children: ReactNode }) {
    const { user, isAuthenticated } = useAuth()
    const owner = isAuthenticated ? user?.user_hash : null
    return <AccountCredits key={owner ?? ''} signedIn={!!owner}>{children}</AccountCredits>
}

export function AccountCredits({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
    const { t } = useTranslation()
    const [balance, setBalance] = useState<CreditBalance | null>(null)
    const [failed, setFailed] = useState(false)
    const [lastReceipt, setLastReceipt] = useState<TaskCredit | null>(null)
    const latest = useRef<CreditBalance | null>(null)
    const lastRead = useCallback(() => latest.current, [])
    const [dialog, setDialog] = useState<CreditPrompt | NarrationPrompt | null>(null)
    const pending = useRef<CreditPrompt | NarrationPrompt | null>(null)
    const generation = useRef<symbol | null>(null)
    const reload = useCallback(() => {
        if (!signedIn) return
        const current = Symbol()
        generation.current = current
        void apiService.getCredits().then(next => {
            if (generation.current !== current) return
            if (next.contract_version !== 2) throw new Error('CREDIT_POLICY_UNAVAILABLE')
            if (next.policy_revision !== CREDIT_POLICY || (next.mode !== 'active' && next.mode !== 'paused'))
                throw new Error('CREDIT_POLICY_UNAVAILABLE')
            const previous = latest.current
            if (previous && previous.policy_hash !== next.policy_hash) throw new Error('CREDIT_POLICY_UNAVAILABLE')
            if (previous && (previous.activation_revision > next.activation_revision
                || previous.account_sequence > next.account_sequence || previous.as_of > next.as_of)) return
            if (next.mode === 'paused' || previous && (previous.activation_revision !== next.activation_revision
                || previous.day.id !== next.day.id || previous.cycle.id !== next.cycle.id)) pending.current?.resolve(null)
            latest.current = next
            setBalance(next)
            setFailed(false)
        }).catch(() => {
            if (current !== generation.current) return
            pending.current?.resolve(null)
            setFailed(true)
        })
    }, [signedIn])

    useEffect(() => {
        if (!signedIn) return
        // React verifies the mount lifecycle twice in development. Only the live
        // instance may start the initial account read.
        let mounted = true
        queueMicrotask(() => { if (mounted) reload() })
        const ask = (event: Event) => {
            const request = (event as CustomEvent<CreditPrompt | NarrationPrompt>).detail
            if (!request || pending.current) return
            event.preventDefault()
            const bind = <T,>(item: { resolve: (choice: T | null) => void }) => {
                const finish = item.resolve
                item.resolve = choice => {
                    if (pending.current === request) {
                        pending.current = null
                        setDialog(null)
                    }
                    finish(choice)
                }
            }
            if ('segments' in request) bind(request)
            else bind(request)
            pending.current = request
            setDialog(request)
        }
        window.addEventListener('credits:consent', ask)
        window.addEventListener('focus', reload)
        window.addEventListener('online', reload)
        return () => {
            mounted = false
            generation.current = null
            pending.current?.resolve(null)
            window.removeEventListener('credits:consent', ask)
            window.removeEventListener('focus', reload)
            window.removeEventListener('online', reload)
        }
    }, [signedIn, reload])

    const asOf = balance?.as_of
    const nextDay = balance?.day.end
    useEffect(() => {
        if (!signedIn) return
        let channel: BroadcastChannel | undefined
        try { channel = new BroadcastChannel(CREDIT_REFRESH_CHANNEL) } catch { /* storage fallback */ }
        let refresh: number | undefined
        const schedule = () => {
            // A balance read that began before the operation can no longer
            // replace the receipt or the preview allowance we just received.
            generation.current = null
            window.clearTimeout(refresh)
            refresh = window.setTimeout(reload, 250)
        }
        const changed = (event: Event) => {
            const receipt = (event as CustomEvent<unknown>).detail
            if (validCompactCredit(receipt)) setLastReceipt(receipt)
            // Other tabs may belong to another account. Share only the invalidation.
            if (channel) channel.postMessage('refresh')
            else {
                try { localStorage.setItem(CREDIT_REFRESH_CHANNEL, String(Math.random())) }
                catch { /* Local invalidation still works without storage. */ }
            }
            schedule()
        }
        const onStorage = (event: StorageEvent) => {
            if (event.key === CREDIT_REFRESH_CHANNEL) schedule()
        }
        if (channel) channel.onmessage = schedule
        else window.addEventListener('storage', onStorage)
        window.addEventListener('credits:changed', changed)
        window.addEventListener('hashchange', schedule)
        return () => {
            channel?.close()
            window.removeEventListener('storage', onStorage)
            window.clearTimeout(refresh)
            window.removeEventListener('credits:changed', changed)
            window.removeEventListener('hashchange', schedule)
        }
    }, [signedIn, reload])

    useEffect(() => {
        if (!signedIn || !nextDay || !asOf) return
        // Use server time even on a device with a skewed clock.
        const rollover = window.setTimeout(reload, Math.max(1000, Date.parse(nextDay) - Date.parse(asOf) + 100))
        return () => window.clearTimeout(rollover)
    }, [signedIn, asOf, nextDay, reload])

    const prompt = dialog && 'options' in dialog ? dialog : null
    const included = prompt?.options[0]?.source === 'included'
    return <CreditsContext.Provider value={{ balance, failed, reload, lastRead }}>
        {children}
        <span className="sr-only" role="status" aria-atomic="true">
            {balance && !failed && lastReceipt && <CreditLine key={lastReceipt.action_id} credit={lastReceipt} />}
        </span>
        {dialog && 'segments' in dialog && <NarrationChoice prompt={dialog} />}
        {prompt && <Modal open size="sm" title={t(included ? 'accountCredits.confirmIncluded' : 'accountCredits.confirm')} onClose={() => prompt.resolve(null)}
            footer={<Button variant="ghost" onClick={() => prompt.resolve(null)}>{t('common.cancel')}</Button>}>
            <div className="flex flex-col gap-4">
                <p className="text-body text-parchment-200">{t(included ? 'accountCredits.includedHint' : 'accountCredits.confirmHint', {
                    name: t(`accountCredits.operations.${prompt.operation}`),
                })}</p>
                {prompt.narration ? <NarrationPrice estimate={prompt.narration} /> : prompt.unit === 'characters' && !!prompt.quantity &&
                    <p className="text-label text-parchment-300">{t('accountCredits.narrationQuantity', { count: prompt.quantity })}</p>}
                {prompt.options.map(option => <div key={option.source} className="flex flex-col gap-1 text-center">
                    <Button onClick={() => prompt.resolve(option.quote_id)}>
                        {t('accountCredits.spend', { amount: option.max_credits, source: t(`accountCredits.${option.source}`) })}
                    </Button>
                    {Number.isSafeInteger(option.remaining_after) && <span className="text-caption text-parchment-300">
                        {t('accountCredits.afterSpend', { amount: option.remaining_after })}
                    </span>}
                </div>)}
            </div>
        </Modal>}
    </CreditsContext.Provider>
}

function NarrationPrice({ estimate, chosen }: { estimate: NarrationEstimate; chosen?: number[] }) {
    const { t } = useTranslation()
    const cost = narrationCost(estimate, chosen)
    if (!cost.lines.length) return null
    return <div className="flex flex-col gap-1 font-ui text-label text-parchment-200" aria-live="polite" aria-atomic>
        <p>{t('accountCredits.narrationEstimate', { amount: cost.credits })}</p>
        {cost.lines.map(line => <p key={JSON.stringify([line.provider_name, line.model_id, line.unit])}
            className="break-words text-caption text-parchment-300">
            {line.provider_name} · {line.model_name} · {t(line.unit === 'utf8_bytes'
                ? 'accountCredits.narrationBytes' : 'accountCredits.narrationQuantity', { count: line.units })}
        </p>)}
    </div>
}

function NarrationChoice({ prompt }: { prompt: NarrationPrompt }) {
    const { t } = useTranslation()
    const [chosen, setChosen] = useState<number[]>([])
    const used = prompt.segments.reduce((sum, row) => sum + (chosen.includes(row.index) ? row.characters : 0), 0)
    return <Modal open size="sm" title={t('accountCredits.chunks')} onClose={() => prompt.resolve(null)}
        footer={<>
            <Button variant="ghost" onClick={() => prompt.resolve(null)}>{t('common.cancel')}</Button>
            <Button disabled={!chosen.length} onClick={() => prompt.resolve([...chosen].sort((a, b) => a - b))}>
                {t('accountCredits.checkPrice')}
            </Button>
        </>}>
        <div className="flex flex-col gap-4">
            <p className="text-body text-parchment-200">{t('accountCredits.chunksHint', { count: prompt.max_segments })}</p>
            <div className="flex flex-wrap gap-2">
                {prompt.segments.map(({ index, characters }) => {
                    const active = chosen.includes(index)
                    const blocked = !active && (used + characters > prompt.available || chosen.length >= prompt.max_segments)
                    return <Chip key={index} active={active} aria-pressed={active} disabled={blocked}
                        className="disabled:cursor-not-allowed disabled:opacity-50"
                        onClick={() => setChosen(active ? chosen.filter(n => n !== index) : [...chosen, index])}>
                        {t('accountCredits.chunk', { n: index + 1, count: characters })}
                    </Chip>
                })}
            </div>
            {prompt.narration && <NarrationPrice estimate={prompt.narration} chosen={chosen} />}
            <p aria-live="polite" className="text-label text-parchment-200">
                {t('accountCredits.chars', { used, max: prompt.available })}
            </p>
        </div>
    </Modal>
}
