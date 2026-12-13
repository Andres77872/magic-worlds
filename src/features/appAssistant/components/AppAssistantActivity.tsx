import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { ChevronDown, ListChecks, Sparkles } from 'lucide-react'
import { Icon, cx } from '@/ui/primitives'
import type { AssistantActivity } from '@/features/creation/common/components/assistant/assistantModel'
import type { AppReadTool } from '@/shared/types/appAssistantTools.types'

const readLabels: Record<AppReadTool, string> = {
    mw_search_guide: 'searchingGuide',
    mw_search_content: 'searchingLibrary',
    mw_read_card: 'readingCard',
    mw_get_content: 'readingContent',
    mw_map_content: 'mapping',
    mw_search_conversations: 'searchingChats',
    mw_read_conversation: 'readingChat',
    mw_search_novels: 'searchingNovels',
}

interface Step { tool: string; response?: string }

function stepLabel(t: TFunction, { tool, response }: Step): string {
    // Only reads have user-facing descriptions during a run. An edit's response
    // can claim success before it commits, and app_reply is already in the thread.
    const readLabel = readLabels[tool as AppReadTool]
    if (typeof readLabel === 'string') {
        return (typeof response === 'string' && response.trim()) || t('appAssistantTools.' + readLabel)
    }
    switch (tool) {
        case 'mw_prepare_edit': return t('appAssistantTools.preparingEdit')
        case 'mw_patch_card':
        case 'mw_replace_card': return t('appAssistantTools.editingCard')
        case 'mw_propose_lorebook': return t('appAssistantTools.proposingLore')
        case 'mw_no_lorebook_change':
        case 'mw_no_card_change':
        case 'app_reply': return t('appAssistantTools.answering')
        default: return t('appAssistantTools.working')
    }
}

function activityLabel(t: TFunction, activity?: AssistantActivity) {
    if (activity?.stopping) return t('creation.common.assistant.stopping')
    const current = activity?.current
    if (!current) return t('creation.common.assistant.thinking')
    if (current.type === 'tool_progress') return stepLabel(t, current)
    if (current.stage === 'generating' && activity.steps.length) {
        const count = current.result_count
        if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) {
            return t('appAssistantTools.reviewingMatches', { count })
        }
        return t('appAssistantTools.reviewing')
    }
    return t(`streaming.${current.stage}`)
}

/** The model can give consecutive calls the same description. Preserve the
 * actual call count in the disclosure without repeating the same line. */
function activityRows(t: TFunction, steps: readonly Step[], live: boolean) {
    const rows: { tool: string; label: string; count: number }[] = []
    for (const step of steps) {
        const label = live ? stepLabel(t, step) : step.response?.trim() || stepLabel(t, step)
        const last = rows[rows.length - 1]
        if (last?.tool === step.tool && last.label === label) last.count++
        else rows.push({ tool: step.tool, label, count: 1 })
    }
    return rows
}

function useElapsedSeconds(pending: boolean) {
    const start = useRef<number | null>(null)
    const [seconds, setSeconds] = useState(0)
    useEffect(() => {
        if (!pending) return
        // A model may send a preamble, then switch back to tools in the same request.
        const started = start.current ?? performance.now()
        start.current = started
        const timer = window.setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 1000)
        return () => window.clearInterval(timer)
    }, [pending])
    return seconds
}

/** A single line while waiting. Its disclosure stays available as reply text arrives. */
export function AppAssistantActivity({ pending = false, activity, steps = activity?.steps ?? [] }: {
    pending?: boolean
    activity?: AssistantActivity
    steps?: readonly Step[]
}) {
    const { t } = useTranslation()
    const waiting = pending || Boolean(activity?.stopping)
    const seconds = useElapsedSeconds(waiting)
    if (!waiting && !steps.length) return null
    const rows = activityRows(t, steps, Boolean(activity))
    const label = waiting ? activityLabel(t, activity) : t('appAssistantTools.steps')
    const status = waiting && <>
        <Icon icon={Sparkles} size={16} className="shrink-0 animate-pulse text-arcane-400" />
        <span className="min-w-0 truncate font-medium text-arcane-300" role="status" aria-atomic="true">
            {label}
        </span>
        {/* Keep quick replies quiet. Never announce the clock on every tick. */}
        {seconds >= 5 && !activity?.stopping && <span aria-hidden className="font-mono text-caption text-parchment-400">{seconds}s</span>}
    </>
    const row = 'flex min-h-9 max-w-full items-center gap-2 font-ui text-label'
    if (!steps.length || (waiting && steps.length === 1 && rows[0].label === label)) {
        return <div className={row} title={label}>{status}</div>
    }
    return (
        <details className="group w-full font-ui text-label text-parchment-300">
            <summary className={cx(row, 'w-fit cursor-pointer list-none rounded-sm hover:text-parchment-100 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden')}>
                {status}
                {!waiting && <><Icon icon={ListChecks} size={16} />{label}</>}
                <Icon icon={ChevronDown} size={14} className="shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="ml-2 space-y-1.5 border-l border-line py-1 pl-4 leading-relaxed wrap-anywhere text-parchment-200">
                {rows.map(({ label, count }, index) => (
                    <li key={index}>
                        {label}
                        {count > 1 && <span className="ml-2 text-caption whitespace-nowrap text-parchment-300">
                            {t('appAssistantTools.repeatedCalls', { count })}
                        </span>}
                    </li>
                ))}
            </ul>
        </details>
    )
}
