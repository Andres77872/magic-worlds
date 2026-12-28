import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { NovelAssistantRecord } from '@/shared/types/storyAssistant.types'
import { Callout } from '@/ui/primitives'

// Cross-check literal codes in the cited snapshots, including saved answers
// from earlier versions. A match says nothing about the meaning of a source.
const identifiers = (value: string) =>
    new Set(value.match(/(?<![\p{L}\p{N}_-])\p{L}+(?:-\p{L}+)*-[0-9]+(?![\p{L}\p{N}_-])/gu) ?? [])

function comparisons({ answer, citations }: NovelAssistantRecord['result']) {
    const pins = citations.flatMap(pin => pin.type === 'pin' && pin.title.trim() ? [{
        id: pin.referenceId, title: pin.title, name: pin.title.trim().toLowerCase(), codes: identifiers(pin.text),
    }] : [])
    if (pins.length < 2) return []
    return answer.split('\n').flatMap(line => {
        const codes = identifiers(line)
        if (codes.size !== 1) return []
        const [code] = codes
        const text = line.toLowerCase()
        const sources = pins.filter(pin => text.includes(pin.name))
        if (sources.length < 2) return []
        return [{ code, sources, missing: sources.some(pin => !pin.codes.has(code)) }]
    })
}

export function NovelCitationChecks({ record }: { record: NovelAssistantRecord }) {
    const { t } = useTranslation()
    const rows = useMemo(() => comparisons(record.result), [record.result])
    if (!rows.length) return null
    const mismatch = rows.some(row => row.missing)
    return (
        <div className="w-full min-w-0 space-y-2 text-caption wrap-anywhere">
            {mismatch && <Callout tone="warning" role="status">{t('novelEditor.assistant.codeMismatch')}</Callout>}
            <details open={mismatch}>
                <summary className="cursor-pointer text-fg-muted">{t('novelEditor.assistant.codeChecks', { count: rows.length })}</summary>
                <p className="mt-2 text-fg-muted">{t('novelEditor.assistant.codeScope')}</p>
                {rows.map(({ code, sources, missing }, index) => (
                    <section key={index} className="mt-2 border-t border-line-faint pt-2">
                        <strong className={missing ? 'text-amber-400' : 'text-parchment-100'}>{code}</strong>
                        <ul>{sources.map(source => (
                            <li key={source.id}>{source.title} · {source.codes.has(code)
                                ? t('novelEditor.assistant.codeFound')
                                : t('novelEditor.assistant.codeAbsent', { codes: [...source.codes].join(', ') || '—' })}</li>
                        ))}</ul>
                    </section>
                ))}
            </details>
        </div>
    )
}
