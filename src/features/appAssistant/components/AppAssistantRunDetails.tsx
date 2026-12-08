import { useTranslation } from 'react-i18next'
import { Badge, Card } from '@/ui/primitives'
import { splitAppHash } from '@/features/gallery/galleryLinks'
import type { AppAssistantRun, AppEvidence } from '@/shared/types/appAssistantTools.types'
import { AssistantReplyLink } from './AssistantReplyLink'

const evidenceLabels: Readonly<Record<string, string>> = {
    verified_summary: 'verifiedSummary',
    approved_fact: 'approvedFact',
    draft: 'draft',
    published: 'published',
    conversation_title: 'conversationTitleEvidence',
    conversation_participant: 'conversationParticipantEvidence',
}

function evidenceHref(source: AppEvidence): string {
    if (source.ref.kind !== 'novel' || source.basis !== 'saved' || source.start === undefined || !source.section) {
        return source.href
    }
    const { path, params } = splitAppHash(source.href)
    if (path !== '/story' || params.get('story') !== source.ref.id) return source.href
    params.set('scene', source.section)
    return `#${path}?${params.toString()}`
}

/** Checked evidence and committed receipts are shown with their own chat reply. */
export function AppAssistantRunDetails({ run }: { run: AppAssistantRun }) {
    const { t } = useTranslation()
    const copy = (key: string) => t('appAssistantTools.' + key)
    return <div className="space-y-3 px-1">
        {run.actions.map(action => <Card key={action.action_id} className="space-y-2 p-3">
            <Badge tone="live">{copy('committed')}</Badge>
            <p className="font-ui text-label text-parchment-100">
                <AssistantReplyLink href={action.href}>{action.title}</AssistantReplyLink>
            </p>
        </Card>)}
        {Boolean(run.coverage.history_omitted) && <p>{t('appAssistantTools.historyOmitted', { count: run.coverage.history_omitted })}</p>}
        {!run.coverage.complete && <Badge tone="arcane">{copy('partial')}</Badge>}
        {run.evidence.length > 0 && <details className="rounded-lg border border-parchment-50/10 p-3">
            <summary className="cursor-pointer font-ui text-label text-parchment-200">{copy('sources')} · {run.evidence.length}</summary>
            <div className="mt-3 space-y-3">{run.evidence.map(source => <figure key={source.id} className="space-y-2">
                <figcaption className="font-ui text-label text-parchment-100">
                    <AssistantReplyLink href={evidenceHref(source)}>{source.title}</AssistantReplyLink>
                    <span className="ml-2 text-caption text-parchment-400">{source.message_role
                        ? t('appAssistantTools.messageEvidence', { sequence: source.sequence, role: copy(source.message_role === 'user' ? 'messageUser' : 'messageAssistant') })
                        : copy(evidenceLabels[source.basis] ?? 'savedSource')}</span>
                </figcaption>
                {source.basis !== 'conversation_title' &&
                    <blockquote className="whitespace-pre-wrap break-words font-narrative text-body text-parchment-200">{source.text}</blockquote>}
            </figure>)}</div>
        </details>}
        {run.maps.map((map, index) => {
            const labels = new Map(map.nodes.map(node => [node.id, node.label + (node.basis?.endsWith('_snapshot') ? ' (' + copy('snapshot') + ')' : '')]))
            return <details key={map.ref.id + ':' + index} className="rounded-lg border border-parchment-50/10 p-3">
                <summary className="cursor-pointer font-ui text-label text-parchment-200">{copy('maps')} · {map.nodes[0]?.label}</summary>
                <ul className="mt-3 space-y-2 font-ui text-label text-parchment-200">
                    {map.edges.map((edge, n) => <li key={n}>{labels.get(edge.source)} · {copy(edge.relation)} · {labels.get(edge.target)}</li>)}
                    {!map.edges.length && map.nodes.map(node => <li key={node.id}>{node.label}</li>)}
                </ul>
                {!map.coverage.complete && <Badge tone="arcane" className="mt-2">{copy('partial')}</Badge>}
            </details>
        })}
        {run.steps.length > 0 && <details className="rounded-lg border border-parchment-50/10 p-3">
            <summary className="cursor-pointer font-ui text-label text-parchment-200">{copy('steps')}</summary>
            <ol className="mt-3 list-inside list-decimal space-y-2 font-ui text-label text-parchment-200">
                {run.steps.map((step,index) => <li key={index}>{step.response}</li>)}
            </ol>
        </details>}
    </div>
}
