import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, RefreshCw } from 'lucide-react'
import { Button, Callout, Icon } from '@/ui/primitives'
import { utc } from './detectionFormat'

// Bound aggregate API load to two reads a minute per active panel.
const REFRESH_MS = 30_000
const STALE_MS = 3 * REFRESH_MS

export function OpsRefresh({ asOf, loading, cooldown, reload, frozen }: {
    asOf?: string; loading: boolean; cooldown: number; reload: () => void; frozen?: boolean
}) {
    const { t, i18n } = useTranslation()
    const [paused, setPaused] = useState(false)
    const [clock, setClock] = useState(Date.now)
    useEffect(() => {
        function tick() {
            if (document.hidden) return
            setClock(Date.now())
            if (!loading && !paused && !cooldown && !frozen) reload()
        }
        const timer = window.setInterval(tick, REFRESH_MS)
        document.addEventListener('visibilitychange', tick)
        return () => {
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', tick)
        }
    }, [loading, paused, cooldown, reload, frozen])
    return <>
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
            <span role="status" className="mr-auto">{asOf ? t('moderation.cutoff', { at: utc(asOf, i18n.language) }) : t('moderation.loading')}</span>
            {!paused && !frozen && <span>{t('moderation.ops.auto')}</span>}
            {!frozen && <Button variant="ghost" size="sm" iconLeft={<Icon icon={paused ? Play : Pause} size={14} />}
                onClick={() => setPaused(!paused)}>{t(paused ? 'moderation.ops.resume' : 'moderation.ops.pause')}</Button>}
            <Button variant="secondary" size="sm" disabled={loading || cooldown > 0}
                iconLeft={<Icon icon={RefreshCw} size={14} />} onClick={reload}>{t('moderation.refresh')}</Button>
        </div>
        {asOf && clock - Date.parse(asOf) > STALE_MS && <Callout tone="warning">{t('moderation.ops.stale')}</Callout>}
    </>
}
