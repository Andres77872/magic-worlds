import { useTranslation } from 'react-i18next'
import type { LoreDecision } from '@/infrastructure/api/loreContext'
import { Badge, Button } from '@/ui/primitives'

export function LoreDecisionList({ data, onSelect, onMute, muted = [] }: {
    data: LoreDecision
    onSelect?: (book: string, entry: string) => void
    onMute?: (id: string) => void
    muted?: string[]
}) {
    const { t } = useTranslation()
    const rows = [...data.results].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity))
    return <div className="grid min-w-0 gap-2 break-words font-ui text-xs text-parchment-200">
        <strong>{t('lorePlan.total', { used: data.totalEstimatedTokens, budget: data.tokenBudget })}</strong>
        {data.sources?.map(book => <div key={book.lorebookId} className="flex flex-wrap items-center gap-2">
            <span title={book.revision}>{book.name} · {book.revision.slice(0, 8)} · {book.budget}</span>
            {onMute && <Button size="sm" variant="ghost" onClick={() => onMute(book.lorebookId)}>
                {t(muted.includes(book.lorebookId) ? 'lorePlan.unmute' : 'lorePlan.mute')}
            </Button>}
        </div>)}
        {rows.map(r => <div key={JSON.stringify([r.lorebookId, r.entryId])} className="grid gap-1 border-t border-line py-2">
            <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.status === 'activated' ? 'live' : 'neutral'}>
                    {t(r.status === 'activated' ? 'lorebookStudio.activationPreview.statusActivated' : 'lorebookStudio.activationPreview.statusSkipped')}
                </Badge>
                <strong>{r.position != null && `${r.position + 1}. `}{r.title}</strong> · ≈ {r.estimatedTokens}
                {onSelect && <Button variant="ghost" size="sm" onClick={() => onSelect(r.lorebookId, r.entryId)}>{t('lorePlan.go')}</Button>}
            </div>
            <p>{[data.sources?.find(b => b.lorebookId === r.lorebookId)?.name ?? r.lorebookId,
                r.source && t(`lorePlan.${r.source}`), r.pass && t('lorePlan.step', { number: r.pass }),
                r.remaining != null && t('lorePlan.left', { count: r.remaining })].filter(Boolean).join(' · ')}</p>
            {!!r.parents?.length && <p>{t('lorePlan.depends')} · {r.parents.map(id =>
                rows.find(parent => parent.lorebookId === r.lorebookId && parent.entryId === id)?.title ?? id).join(', ')}</p>}
            {r.matchedKeys.length > 0 && <p className="text-arcane-300">{r.matchedKeys.join(' · ')}</p>}
            {r.status === 'skipped' && <p className="text-ember-300">{r.reasonCode ? t(`lorePlan.${r.reasonCode}`) : r.reason}</p>}
        </div>)}
        {data.promptPreview && <details><summary className="cursor-pointer">{t('lorePlan.prompt')}</summary>
            <p className="whitespace-pre-wrap font-narrative text-sm">{data.promptPreview}</p>
        </details>}
    </div>
}
