import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Lorebook } from '@/shared'
import type { Simulation, SimulationTarget } from '@/infrastructure/api/loreContext'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import { Button, Callout, Field, Select, SwitchRow } from '@/ui/primitives'
import { generateUUID } from '@/utils/uuid'
import { LoreDestination } from './LoreDestination'
import { LoreDecisionList } from './LoreDecisionList'

interface Example { id: string; entryId: string; content: string; expected: boolean }
export interface ComparisonActions {
    onExamples?: (examples: Example[]) => void
    onEvidence?: (text: string) => void
    onEntry?: (entryId: string) => void
}

export function LoreComparison({ book, sample, onSample, workspaceId, onExamples, onEvidence, onEntry }: ComparisonActions & {
    book: Lorebook; sample: string; onSample: (value: string) => void; workspaceId?: string | null
}) {
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const { capture, isCurrent } = useWorkspace()
    const [kind, setKind] = useState<SimulationTarget>('isolated')
    const [id, setId] = useState('')
    const [entry, setEntry] = useState('')
    const [expected, setExpected] = useState(true)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(false)
    const [test, setTest] = useState<{ book: Lorebook; key: string; data: Simulation } | null>(null)
    const key = JSON.stringify([sample, kind, id, workspaceId])
    const result = test?.book === book && test.key === key ? test.data : null
    const examples: Example[] = Array.isArray(book.metadata?.examples) ? book.metadata.examples.filter(e => e && typeof e.content === 'string') : []
    const bookId = book.id || 'draft'
    const run = async () => {
        if (!api) return
        const owner = capture()
        setBusy(true)
        setError(false)
        setTest(null)
        try {
            const data = await api.simulateLore({ ...book, id: bookId }, sample, kind, id || null)
            if (isCurrent(owner)) setTest({ book, key, data })
        } catch { if (isCurrent(owner)) setError(true) }
        finally { setBusy(false) }
    }
    const explain = () => {
        if (!result || !onEvidence) return
        // Only this book's decision fields, without sample, resources, private facts or other books.
        const rows = result.after.results.filter(r => r.lorebookId === bookId && !r.entryId.startsWith('resource:'))
            .map(({ entryId, status, reasonCode, pass, estimatedTokens }) => ({ entryId, status, reasonCode, pass, estimatedTokens }))
        onEvidence(t('lorePlan.evidence') + '\n' + JSON.stringify({ source: 'simulation', policyVersion: 2,
            revision: result.after.sources?.find(s => s.lorebookId === bookId)?.revision, rows }, null, 2))
    }
    return <details className="border-y border-line py-3 font-ui text-sm text-parchment-200">
        <summary className="cursor-pointer font-semibold text-arcane-300">{t('lorePlan.compare')}</summary>
        <div className="mt-3 grid min-w-0 gap-3">
            <p className="text-xs text-parchment-300">{t('lorePlan.estimate')}</p>
            <Field label={t('lorebookStudio.attachPanel.targetKindLabel')}>
                <Select options={['isolated', 'character_chat', 'adventure_session'].map(value => ({ value, label: t(`lorePlan.${value}`) }))}
                    value={kind} onChange={v => { setKind(v as SimulationTarget); setId('') }} />
            </Field>
            {kind !== 'isolated' && <LoreDestination key={kind} kind={kind} workspaceId={workspaceId} value={id} onChange={setId} />}
            <Button size="sm" variant="arcane" disabled={busy || !sample.trim() || (kind !== 'isolated' && !id)}
                onClick={() => void run()}>{t('lorePlan.run')}</Button>
            {error && <p role="alert">{t('lorePlan.error')}</p>}
            {result && <>
                {result.frozen && <Callout tone="info">{t('lorePlan.frozen')}</Callout>}
                {result.hypothetical && <Callout tone="info">{t('lorePlan.hypothetical')}</Callout>}
                {(['before', 'after'] as const).map(side => <section key={side}>
                    <h4 className="mb-2 font-semibold">{t(`lorePlan.${side}`)}</h4>
                    <LoreDecisionList data={result[side]} onSelect={side === 'after' && onEntry
                        ? (bid, eid) => { if (bid === bookId && book.entries.some(e => e.id === eid)) onEntry(eid) } : undefined} />
                </section>)}
                {onEvidence && <Button variant="secondary" size="sm" onClick={explain}>{t('lorePlan.ask')}</Button>}
            </>}
            <h4 className="font-semibold">{t('lorePlan.examples')}</h4>
            {examples.map(e => {
                const row = result?.after.results.find(r => r.lorebookId === bookId && r.entryId === e.entryId)
                return <div key={e.id} className="grid gap-1 border-t border-line py-2">
                    <button type="button" className="break-words text-left text-arcane-300" onClick={() => onSample(e.content)}>{e.content}</button>
                    <p>{book.entries.find(x => x.id === e.entryId)?.title ?? e.entryId} · {t(e.expected ? 'lorePlan.expected' : 'lorePlan.unexpected')}</p>
                    {result && sample === e.content && <strong>{t(row && (row.status === 'activated') === e.expected ? 'lorePlan.passed' : 'lorePlan.failed')}</strong>}
                    {onExamples && <Button variant="ghost" size="sm" onClick={() => onExamples(examples.filter(x => x.id !== e.id))}>{t('lorePlan.remove')}</Button>}
                </div>
            })}
            {onExamples && book.entries.length > 0 && <>
                <Field label={t('lorePlan.entry')}><Select options={book.entries.map(e => ({ value: e.id, label: e.title || e.id }))}
                    value={entry} onChange={setEntry} /></Field>
                <SwitchRow variant="plain" label={t(expected ? 'lorePlan.expected' : 'lorePlan.unexpected')} checked={expected} onChange={setExpected} />
                <Button size="sm" variant="secondary" disabled={!sample.trim() || !book.entries.some(e => e.id === entry)}
                    onClick={() => onExamples([...examples, { id: generateUUID(), content: sample, entryId: entry, expected }])}>{t('lorePlan.remember')}</Button>
            </>}
        </div>
    </details>
}
