import { LoreComparison, type ComparisonActions } from './LoreComparison'
import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Play, Sparkles } from 'lucide-react'
import { useWorkspace } from '@/app/hooks/useWorkspace'
import type { LoreActivationPreviewResponse, Lorebook } from '@/shared'
import { isLorebookResourcesFeatureEnabled } from '@/shared/featureFlags'
import { useScopedApi } from '@/shared/hooks/useScopedApi'
import { Badge, Button, Callout, Field, Icon, Textarea } from '@/ui/primitives'
import { lorebookResourceStats, lorebookResourcesFromMetadata, stripHydratedLorebookResourceMetadata, withoutLorebookResourceMetadata } from '../lorebookResources'

/** The preview reads an editor draft as a book snapshot, which carries an id; a book never saved has none yet. */
const UNSAVED_BOOK_ID = 'draft'

interface ActivationPreviewPanelProps extends ComparisonActions {
    lorebook: Lorebook
    /** The book is saved and has no edits since: the server previews its stored copy, linked resources included. */
    unchanged: boolean
    /** The book's workspace (the preview runs there); defaults to the committed one. */
    workspaceId?: string | null
}

interface PreviewRun {
    lorebook: Lorebook
    sample: string
    result: LoreActivationPreviewResponse
}

/** Activation is decided by the server alone: this panel only shows its trace for the book and sample it ran on. */
export function ActivationPreviewPanel({ lorebook, unchanged, workspaceId, ...actions }: ActivationPreviewPanelProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const api = useScopedApi(workspaceId)
    const { capture, isCurrent } = useWorkspace()
    const resourceFeaturesEnabled = isLorebookResourcesFeatureEnabled()
    const previewLorebook = useMemo(() => (
        resourceFeaturesEnabled ? lorebook : withoutLorebookResourceMetadata(lorebook)
    ), [lorebook, resourceFeaturesEnabled])
    const [sample, setSample] = useState('')
    const [run, setRun] = useState<PreviewRun | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const resourceStats = useMemo(() => (
        resourceFeaturesEnabled ? lorebookResourceStats(lorebookResourcesFromMetadata(previewLorebook.metadata)) : null
    ), [previewLorebook.metadata, resourceFeaturesEnabled])

    // A trace belongs to the book and sample it ran on; after an edit it is run again.
    const preview = run && run.lorebook === previewLorebook && run.sample === sample ? run.result : null
    const activated = useMemo(() => preview?.results.filter((result) => result.status === 'activated') ?? [], [preview])
    const skipped = (preview?.results.length ?? 0) - activated.length

    const runPreview = async () => {
        if (!api) return
        const scope = capture()
        const ran = { lorebook: previewLorebook, sample }
        setLoading(true)
        setError(null)
        try {
            const result = await api.previewLoreActivation({
                targetKind: 'global',
                messages: [{ role: 'user', content: ran.sample }],
                includePromptPreview: true,
                overrides: unchanged && ran.lorebook.id
                    ? { lorebookIds: [ran.lorebook.id] }
                    // Linked shared resources are the server's: it adds a saved book's own.
                    : { lorebooks: [{ ...ran.lorebook, id: ran.lorebook.id || UNSAVED_BOOK_ID,
                        metadata: stripHydratedLorebookResourceMetadata(ran.lorebook.metadata) }] },
            })
            if (!isCurrent(scope)) return
            setRun({ ...ran, result })
        } catch (e) {
            if (!isCurrent(scope)) return
            setRun(null)
            setError(e instanceof Error ? e.message : t('lorebookStudio.activationPreview.backendUnavailable'))
        } finally {
            setLoading(false)
        }
    }

    return (
        <section aria-label={t('lorebookStudio.activationPreview.title')} className="flex min-w-0 flex-col gap-4 border-t border-parchment-50/10 pt-6">
            <div>
                <h3 className="font-display text-h3 font-semibold text-parchment-50">{t('lorebookStudio.activationPreview.title')}</h3>
                <p className="mt-1 font-narrative text-sm text-parchment-300">
                    {t('lorebookStudio.activationPreview.description')}
                </p>
            </div>

            <Field label={t('lorebookStudio.activationPreview.sampleLabel')}>
                <Textarea
                    value={sample}
                    onChange={(event) => setSample(event.target.value)}
                    placeholder={t('lorebookStudio.activationPreview.samplePlaceholder')}
                    className="min-h-[100px]"
                />
            </Field>

            <Button
                variant="primary"
                iconLeft={loading ? <Loader2 size={16} className="animate-spin" /> : <Icon icon={Play} size={16} />}
                onClick={runPreview}
                disabled={loading || !sample.trim()}
            >
                {t('lorebookStudio.activationPreview.run')}
            </Button>

            <LoreComparison book={previewLorebook} sample={sample} onSample={setSample} workspaceId={workspaceId} {...actions} />

            {error && (
                <Callout tone="danger" role="alert">
                    {error}
                </Callout>
            )}

            {resourceStats && resourceStats.pending > 0 && (
                <Callout tone="info">
                    {t('lorebookStudio.activationPreview.pendingResources', { count: resourceStats.pending })}
                </Callout>
            )}

            {preview && <>
                <dl className="grid grid-cols-2 gap-4 border-y border-parchment-50/10 py-4 sm:grid-cols-3">
                    <div className="min-w-0">
                        <dt className="font-ui text-caption font-medium text-parchment-400">{t('lorebookStudio.activationPreview.statActivated')}</dt>
                        <dd className="mt-1 font-display text-2xl font-semibold text-parchment-50">{activated.length}</dd>
                    </div>
                    <div className="min-w-0">
                        <dt className="font-ui text-caption font-medium text-parchment-400">{t('lorebookStudio.activationPreview.statSkipped')}</dt>
                        <dd className="mt-1 font-display text-2xl font-semibold text-parchment-50">{skipped}</dd>
                    </div>
                    <div className="col-span-2 min-w-0 sm:col-span-1">
                        <dt className="font-ui text-caption font-medium text-parchment-400">{t('lorebookStudio.activationPreview.statTokens')}</dt>
                        <dd className="mt-1 font-display text-2xl font-semibold text-parchment-50">
                            {preview.totalEstimatedTokens}<span className="text-sm text-parchment-400">/{preview.tokenBudget}</span>
                        </dd>
                    </div>
                </dl>

                <div className="min-w-0">
                    <div className="border-b border-parchment-50/10 pb-3 font-ui text-body font-semibold text-parchment-50">
                        {t('lorebookStudio.activationPreview.traceTitle')}
                    </div>
                    <div className="max-h-[260px] overflow-y-auto divide-y divide-parchment-50/[.06]">
                        {preview.results.length === 0 ? (
                            <div className="px-4 py-6 text-center font-narrative text-sm text-parchment-300">{t('lorebookStudio.activationPreview.empty')}</div>
                        ) : (
                            preview.results.map((result) => (
                                <div key={`${result.lorebookId}-${result.entryId}`} className="py-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-ui text-sm font-semibold text-parchment-50">{result.title}</span>
                                        <Badge tone={result.status === 'activated' ? 'live' : 'neutral'}>
                                            {result.status === 'activated'
                                                ? t('lorebookStudio.activationPreview.statusActivated')
                                                : t('lorebookStudio.activationPreview.statusSkipped')}
                                        </Badge>
                                    </div>
                                    {result.matchedKeys.length > 0 && (
                                        <div className="mt-1 flex flex-wrap gap-1.5">
                                            {result.matchedKeys.map((key) => (
                                                <span key={key} className="rounded-full bg-arcane-500/15 px-2 py-0.5 font-ui text-meta text-arcane-300">{key}</span>
                                            ))}
                                        </div>
                                    )}
                                    {result.reason && <p className="mt-1 font-ui text-xs text-parchment-400">{result.reason}</p>}
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {preview.promptPreview && (
                    <Callout tone="info" icon={<Icon icon={Sparkles} size={15} />}>
                        <div className="mb-2 font-ui text-sm font-semibold text-arcane-300">
                            {t('lorebookStudio.activationPreview.promptPreview')}
                        </div>
                        <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-parchment-200">{preview.promptPreview}</pre>
                    </Callout>
                )}
            </>}
        </section>
    )
}
