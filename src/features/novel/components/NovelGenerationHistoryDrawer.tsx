import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Check, Clipboard, History, RefreshCw } from 'lucide-react'
import { formatApiDateTime } from '@/utils/time'
import type { BeatHistory } from '../editor/types'
import { Button, Callout, Drawer, Icon, IconButton } from '@/ui/primitives'
import type { HistoryGeneration, HistoryGenerationRow } from '../hooks/useGenerationHistory'
import type { NovelRefinementSource, NovelRefinementReference } from '@/shared/types/storyAssistant.types'
import { NovelRefinementSummary } from './NovelRefinementSummary'

interface Props {
    target?: BeatHistory
    onInsert?: (generation: HistoryGeneration) => boolean
    open: boolean
    generations: HistoryGenerationRow[]
    onClose: () => void
    scopeKey?: string
    loading?: boolean
    error?: boolean
    hasNext?: boolean
    hasPrevious?: boolean
    onNext?: () => void
    onPrevious?: () => void
    onRefresh?: () => void
    onRead?: (generation: HistoryGenerationRow, signal?: AbortSignal) => Promise<HistoryGeneration | null>
    onRefine?: (generation: HistoryGeneration, signal: AbortSignal) => Promise<boolean>
    onReadRefinementSource?: (
        reference: NovelRefinementReference,
        signal: AbortSignal,
    ) => Promise<NovelRefinementSource>
    onAuthorVersions?: (generation: HistoryGeneration, startEditing: boolean) => void
    readOnly?: boolean
    refineDisabled?: boolean
}
export function NovelGenerationHistoryDrawer({
    target,
    onInsert,
    open,
    generations,
    onClose,
    scopeKey = 'legacy',
    loading = false,
    error = false,
    hasNext = false,
    hasPrevious = false,
    onNext,
    onPrevious,
    onRefresh,
    onRead,
    onRefine,
    onReadRefinementSource,
    onAuthorVersions,
    readOnly = false,
    refineDisabled = false,
}: Props) {
    const [sceneOnly, setSceneOnly] = useState(Boolean(target))
    const { t, i18n } = useTranslation()
    const b = (name: string) => t('novelWriting.beat.' + name)
    const date = (g: HistoryGenerationRow) =>
        formatApiDateTime(g.createdAt, { dateStyle: 'medium', timeStyle: 'short' }, i18n.language)
    const rows = generations.filter((row) => !sceneOnly || row.sceneId === target?.sceneId)
    const copyText = (key: string) => t('novelEditor.loading.' + key)
    const [copiedId, setCopiedId] = useState<string | null>(null),
        [work, setWorking] = useState<{ scope: string; id: string } | null>(null),
        [failure, setFailed] = useState<{ scope: string; kind: 'read' | 'refine' | 'source' | 'insert' } | null>(null)
    const working = work?.scope === scopeKey ? work.id : null,
        failed = failure?.scope === scopeKey ? failure.kind : null
    const [detail, setDetail] = useState<{ scope: string; value: HistoryGeneration } | null>(null)
    const [sourceDetail, setSourceDetail] = useState<{
        scope: string
        generationId: string
        value: NovelRefinementSource
    } | null>(null)
    const live = useRef({ open, scopeKey, onRead, onRefine, onReadRefinementSource, readOnly, refineDisabled }),
        serial = useRef(0),
        abort = useRef<AbortController | null>(null)
    useLayoutEffect(() => {
        live.current = { open, scopeKey, onRead, onRefine, onReadRefinementSource, readOnly, refineDisabled }
    })
    useLayoutEffect(
        () => () => {
            serial.current++
            abort.current?.abort()
        },
        [scopeKey, open],
    )
    async function read(row: HistoryGenerationRow, copy = false) {
        const owner = live.current,
            ticket = ++serial.current
        abort.current?.abort()
        const controller = new AbortController()
        abort.current = controller
        const current = () =>
            live.current.open &&
            live.current.scopeKey === owner.scopeKey &&
            serial.current === ticket &&
            !controller.signal.aborted
        setWorking({ scope: owner.scopeKey, id: row.id })
        setFailed(null)
        try {
            const generation = 'output' in row ? row : await owner.onRead?.(row, controller.signal)
            if (!current()) return
            if (!generation) throw new Error('Saved generation is unavailable')
            if (copy) {
                await navigator.clipboard.writeText(generation.output)
                if (current()) setCopiedId(generation.id)
            } else {
                setDetail({ scope: owner.scopeKey, value: generation })
                setSourceDetail(null)
            }
        } catch {
            if (current()) setFailed({ scope: owner.scopeKey, kind: 'read' })
        } finally {
            if (current()) setWorking(null)
            if (abort.current === controller) abort.current = null
        }
    }
    if (!open && detail) setDetail(null)
    if (!open && work) setWorking(null)
    if (!open && failure) setFailed(null)
    const selected = open && detail?.scope === scopeKey ? detail.value : null
    const selectedStatus = selected
        ? (generations.find((row) => row.id === selected.id)?.status ?? selected.status)
        : null
    const selectedRow = selected ? generations.find((row) => row.id === selected.id) : null
    const inactive = (selectedRow?.location ?? selected?.location ?? 'active') !== 'active'
    function closeDetail() {
        serial.current++
        abort.current?.abort()
        setDetail(null)
        setWorking(null)
        setFailed(null)
    }
    async function refine() {
        const owner = live.current
        if (
            !selected ||
            !owner.onRefine ||
            owner.readOnly ||
            owner.refineDisabled ||
            working ||
            inactive ||
            selected.command === 'critique'
        )
            return
        const ticket = ++serial.current,
            controller = new AbortController()
        abort.current?.abort()
        abort.current = controller
        const current = () =>
            live.current.open &&
            live.current.scopeKey === owner.scopeKey &&
            serial.current === ticket &&
            !controller.signal.aborted
        setWorking({ scope: owner.scopeKey, id: selected.id })
        setFailed(null)
        try {
            const ready = await owner.onRefine({ ...selected, status: selectedStatus! }, controller.signal)
            if (current()) {
                if (ready) {
                    setDetail(null)
                    onClose()
                } else setFailed({ scope: owner.scopeKey, kind: 'refine' })
            }
        } catch {
            if (current()) setFailed({ scope: owner.scopeKey, kind: 'refine' })
        } finally {
            if (current()) setWorking(null)
            if (abort.current === controller) abort.current = null
        }
    }
    async function readSource() {
        const owner = live.current
        if (!selected?.refinementSource || !owner.onReadRefinementSource || working) return
        const ticket = ++serial.current,
            controller = new AbortController()
        abort.current?.abort()
        abort.current = controller
        const current = () =>
            live.current.open &&
            live.current.scopeKey === owner.scopeKey &&
            serial.current === ticket &&
            !controller.signal.aborted
        setWorking({ scope: owner.scopeKey, id: selected.id })
        setFailed(null)
        try {
            const value = await owner.onReadRefinementSource(
                structuredClone(selected.refinementSource),
                controller.signal,
            )
            if (current()) setSourceDetail({ scope: owner.scopeKey, generationId: selected.id, value })
        } catch {
            if (current()) setFailed({ scope: owner.scopeKey, kind: 'source' })
        } finally {
            if (current()) setWorking(null)
            if (abort.current === controller) abort.current = null
        }
    }
    const writing = selected && selected.command !== 'critique'
    const canEdit = writing && !readOnly && !inactive
    const instruction = selected?.prompt || selected?.instruction
    const showStatus = (entry: HistoryGenerationRow) =>
        entry.status === 'candidate' ? t('novelEditor.history.status.candidate') : b(entry.status)
    const hint = (entry: HistoryGenerationRow) =>
        entry.location && entry.location !== 'active'
            ? copyText(entry.location === 'trashed' ? 'historyTrash' : 'historyArchived')
            : null
    function insert(value: HistoryGeneration) {
        if (target) target.insert(value)
        else if (!onInsert?.(value)) {
            setFailed({ scope: scopeKey, kind: 'insert' })
            return
        }
        onClose()
    }
    return (
        <Drawer
            open={open}
            onClose={onClose}
            title={selected ? copyText('historyDetail') : b('history')}
            size="xl"
            icon={<Icon icon={History} size={18} />}
            footer={
                selected ? (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                            variant="ghost"
                            size="sm"
                            disabled={!!working}
                            onClick={() => void read(selected, true)}
                            iconLeft={<Icon icon={copiedId === selected.id ? Check : Clipboard} size={16} />}
                        >
                            {t('novelWriting.write.copy')}
                        </Button>
                        {target && canEdit && instruction && (
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={!!working || refineDisabled}
                                onClick={() => {
                                    target.reuse(instruction)
                                    onClose()
                                }}
                            >
                                {b('choose')}
                            </Button>
                        )}
                        {(target || onInsert) && writing && !readOnly && (
                            <Button
                                size="sm"
                                disabled={!!working || refineDisabled}
                                title={b('copyHint')}
                                onClick={() => insert(selected)}
                            >
                                {target ? b('openHere') : b('insertCopy')}
                            </Button>
                        )}
                    </div>
                ) : hasNext || hasPrevious ? (
                    <div className="flex w-full justify-between gap-2">
                        <Button variant="ghost" size="sm" disabled={loading || !hasPrevious} onClick={onPrevious}>
                            {copyText('historyPrevious')}
                        </Button>
                        <Button variant="ghost" size="sm" disabled={loading || !hasNext} onClick={onNext}>
                            {copyText('historyNext')}
                        </Button>
                    </div>
                ) : undefined
            }
        >
            {selected ? (
                <article className="space-y-4">
                    <Button
                        variant="ghost"
                        size="sm"
                        iconLeft={<Icon icon={ArrowLeft} size={16} />}
                        onClick={closeDetail}
                    >
                        {b('history')}
                    </Button>
                    <div className="space-y-1 font-ui text-label text-fg-muted">
                        <p className="font-medium text-fg [overflow-wrap:anywhere]">{selected.chapterTitle}</p>
                        <p>
                            {showStatus({ ...selected, status: selectedStatus! })} · {date(selected)}
                        </p>
                        {(selectedRow?.saved ?? selected.saved) && <p>{t('novelEditor.history.saved')}</p>}
                        {hint(selectedRow ?? selected) && <p>{hint(selectedRow ?? selected)}</p>}
                    </div>
                    {(instruction || selected.promptSummary) && (
                        <p className="whitespace-pre-wrap border-l-2 border-arcane-400 pl-4 text-body text-arcane-200 [overflow-wrap:anywhere]">
                            {instruction || selected.promptSummary}
                        </p>
                    )}
                    {selected.refinementSource && (
                        <section className="space-y-3">
                            <p className="text-label">
                                {t(
                                    'novelEditor.assistant.' +
                                        (selected.refinementSource.variant
                                            ? 'refineVersionLineage'
                                            : 'refineGenerationLineage'),
                                )}
                            </p>
                            {onReadRefinementSource && (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={!!working}
                                    onClick={() => void readSource()}
                                >
                                    {t('novelEditor.assistant.readRefinementSource')}
                                </Button>
                            )}
                            {sourceDetail?.scope === scopeKey && sourceDetail.generationId === selected.id && (
                                <NovelRefinementSummary value={sourceDetail.value} />
                            )}
                        </section>
                    )}
                    <p className="whitespace-pre-wrap font-narrative text-narrative [overflow-wrap:anywhere]">
                        {selected.output}
                    </p>
                    {failed && (
                        <Callout role="alert" tone="warning">
                            {failed === 'refine'
                                ? t('novelEditor.assistant.historyRefineFailed')
                                : failed === 'source'
                                  ? t('novelEditor.assistant.refineSourceReadFailed')
                                  : failed === 'insert'
                                    ? t('novelWriting.write.invalid')
                                    : t('novelWriting.write.copyFail')}
                        </Callout>
                    )}
                    <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                        {onAuthorVersions && writing && (
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={!!working}
                                onClick={() => {
                                    onAuthorVersions({ ...selected, status: selectedStatus! }, false)
                                    onClose()
                                }}
                            >
                                {t('novelEditor.variants.versions')}
                            </Button>
                        )}
                        {onAuthorVersions && canEdit && selectedStatus === 'candidate' && (
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={!!working || refineDisabled}
                                onClick={() => {
                                    onAuthorVersions({ ...selected, status: selectedStatus! }, true)
                                    onClose()
                                }}
                            >
                                {t('novelEditor.variants.open')}
                            </Button>
                        )}
                        {onRefine && canEdit && (
                            <Button
                                variant="arcane"
                                size="sm"
                                disabled={!!working || refineDisabled}
                                onClick={() => void refine()}
                            >
                                {t('novelEditor.assistant.refineSuggestion')}
                            </Button>
                        )}
                    </div>
                </article>
            ) : (
                <>
                    {(target || onRefresh) && (
                        <div className="mb-3 flex items-center gap-2">
                            {target &&
                                [true, false].map((scene) => (
                                    <Button
                                        size="sm"
                                        key={String(scene)}
                                        aria-pressed={sceneOnly === scene}
                                        variant={sceneOnly === scene ? 'secondary' : 'ghost'}
                                        onClick={() => setSceneOnly(scene)}
                                    >
                                        {b(scene ? 'thisScene' : 'all')}
                                    </Button>
                                ))}
                            {onRefresh && (
                                <IconButton
                                    size="sm"
                                    className="ml-auto"
                                    label={copyText('historyRefresh')}
                                    disabled={loading}
                                    onClick={onRefresh}
                                >
                                    <Icon icon={RefreshCw} size={16} />
                                </IconButton>
                            )}
                        </div>
                    )}
                    {(failed || error) && (
                        <Callout tone="warning" role="alert">
                            {copyText('historyFailed')}
                        </Callout>
                    )}
                    {loading ? (
                        <p role="status">{b('load')}</p>
                    ) : !rows.length && !error ? (
                        <p>{b(generations.length ? 'noMatch' : 'empty')}</p>
                    ) : (
                        <ol className="divide-y divide-line">
                            {rows.map((value) => {
                                const full = 'output' in value
                                const label = full
                                    ? value.prompt || value.instruction || value.promptSummary
                                    : value.instructionPreview
                                const scene = full
                                    ? value.chapterTitle
                                    : [value.chapterTitle, value.sceneTitle].filter(Boolean).join(' · ')
                                return (
                                    <li
                                        key={value.id}
                                        className="flex items-start gap-2 py-4"
                                        data-testid="generation-history-item"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => void read(value)}
                                            disabled={!!working}
                                            aria-busy={working === value.id}
                                            aria-label={copyText('historyRead')}
                                            aria-describedby={'history-' + value.id}
                                            className="group min-w-0 flex-1 cursor-pointer space-y-2 text-left"
                                        >
                                            <span
                                                id={'history-' + value.id}
                                                className="flex flex-wrap gap-x-2 font-ui text-label text-fg-muted"
                                            >
                                                <span>{showStatus(value)}</span>
                                                <span>· {date(value)}</span>
                                                {value.saved && (
                                                    <span>
                                                        · <span>{t('novelEditor.history.saved')}</span>
                                                    </span>
                                                )}
                                                {hint(value) && <span>{hint(value)}</span>}
                                                {value.id === target?.latest && (
                                                    <span className="text-arcane-300">{b('latest')}</span>
                                                )}
                                            </span>
                                            {!sceneOnly && label && (
                                                <span className="block truncate font-ui text-label text-fg-muted">
                                                    {scene}
                                                </span>
                                            )}
                                            <span
                                                className="block truncate text-body font-semibold text-fg group-hover:text-ember-300"
                                                data-testid="generation-history-prompt"
                                            >
                                                {label || scene}
                                                {!full && value.instructionTruncated ? '…' : ''}
                                            </span>
                                            <span className="line-clamp-3 whitespace-pre-wrap font-narrative text-body leading-relaxed text-fg-muted [overflow-wrap:anywhere]">
                                                {full ? value.output : value.outputPreview}
                                                {!full && value.outputTruncated ? '…' : ''}
                                            </span>
                                        </button>
                                        <IconButton
                                            label={t('novelEditor.history.copy')}
                                            size="sm"
                                            disabled={!!working}
                                            onClick={() => void read(value, true)}
                                        >
                                            <Icon icon={copiedId === value.id ? Check : Clipboard} size={15} />
                                        </IconButton>
                                    </li>
                                )
                            })}
                        </ol>
                    )}
                </>
            )}
        </Drawer>
    )
}
