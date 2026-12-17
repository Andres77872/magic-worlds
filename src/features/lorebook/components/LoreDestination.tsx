import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Destination } from '@/infrastructure/api/loreContext'
import type { LorebookTargetKind } from '@/shared'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Button, Field, Input, Select } from '@/ui/primitives'

export function LoreDestination({ workspaceId, kind, value, onChange }: {
    workspaceId?: string | null; kind: LorebookTargetKind; value: string; onChange: (id: string) => void
}) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const [q, setQuery] = useState('')
    const [rows, setRows] = useState<Destination[]>([])
    const [skip, setSkip] = useState(0)
    const [more, setMore] = useState(false)
    const [error, setError] = useState(false)
    useEffect(() => {
        if (!api) return
        let live = true
        const timer = setTimeout(() => {
            void api.loreDestinations(kind, q.trim(), skip).then(page => {
                if (!live) return
                setRows(prev => skip ? [...prev, ...page] : page)
                setMore(page.length === 100)
                setError(false)
            }).catch(() => { if (live) setError(true) })
        }, 200)
        return () => { live = false; clearTimeout(timer) }
    }, [api, kind, q, skip])
    return <div className="grid gap-2">
        <Input type="search" aria-label={t('lorePlan.target')} placeholder={t('lorePlan.target')} value={q}
            onChange={e => { setQuery(e.target.value); setSkip(0); setRows([]); setMore(false); onChange('') }} />
        <Field label={t('lorePlan.choose')}>
            <Select size="sm" value={value} onChange={onChange} placeholder={t('lorePlan.choose')}
                options={rows.map(r => ({ value: r.id, label: [r.label, r.id].filter(Boolean).join(' · ') }))} />
        </Field>
        {more && <Button variant="ghost" size="sm" onClick={() => setSkip(rows.length)}>{t('lorePlan.more')}</Button>}
        {error && <p role="alert">{t('lorePlan.error')}</p>}
    </div>
}
