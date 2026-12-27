import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useTranslation } from 'react-i18next'
import {
    ArrowDownToLine,
    ArrowRight,
    Check,
    ChevronDown,
    ChevronRight,
    History,
    RotateCcw,
    SlidersHorizontal,
    Sparkles,
    Square,
    Trash2,
    X,
} from 'lucide-react'
import { Button, Callout, Icon, IconButton, Popover } from '@/ui/primitives'
import { BEAT_LENGTHS, BEAT_TEXT_MAX, documentSignature } from '@/shared/storyDocument'
import type { StoryGeneration } from '@/shared'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'
import { plainTextWordCount } from '../../utils/novelUtils'
import { WritingContext, useWriting } from '../WritingContext'
import { beatOffset, findBeat, focusBelow, insertAfterBeat } from '../extensions/aiBeat'
import { beatInstruction, reusedInstruction } from '../beatInstruction'
import { captureDocument } from '../manuscript'

type Suggestion = {
    text: string
    generation?: StoryGeneration
    base?: string
    partial?: boolean
    fromHistory?: boolean
}
type Stage = 'waiting' | 'status' | 'saving'

/** This view owns only the instruction and an uncommitted suggestion. The
 * paragraphs below the node are exclusively the author's, even on retry. */
export function BeatComposer(props: NodeViewProps) {
    const session = useContext(WritingContext)
    // The same stored document can be inspected on other surfaces, including
    // device copies and author variants. Those have no live generation target.
    if (!session) {
        const { prompt, instruction } = props.node.attrs
        return (
            <NodeViewWrapper contentEditable={false} className="writing-direction text-fg-muted">
                {instruction && instruction !== prompt ? (
                    <details>
                        <summary className="cursor-pointer">{prompt}</summary>
                        <p className="whitespace-pre-wrap">{instruction}</p>
                    </details>
                ) : (
                    prompt
                )}
            </NodeViewWrapper>
        )
    }
    return <LiveBeat {...props} />
}

function LiveBeat({ editor, node, updateAttributes, deleteNode }: NodeViewProps) {
    const { t } = useTranslation()
    const b = (key: string) => t('novelWriting.beat.' + key)
    const {
        draft,
        story,
        studio,
        openHistory,
        working,
        setWorking,
        generate: requestProse,
        discard,
        accepted,
        rejected,
        plannedBeats,
    } = useWriting()
    const id = String(node.attrs.nodeId)
    const prompt = String(node.attrs.prompt)
    const length = node.attrs.length || 'medium'
    const direction = useRef<HTMLTextAreaElement>(null)
    const settings = useRef<HTMLButtonElement>(null)
    const [menu, setMenu] = useState(false)
    const [folded, setFolded] = useState(false)
    const [suggestion, show] = useState<Suggestion>()
    const [stage, setStage] = useState<Stage>()
    const [error, setError] = useState('')
    const request = useRef<AbortController | null>(null)
    const savedBeforeRetry = useRef<Suggestion | undefined>(undefined)
    const owner = useRef(false)
    const disabled = studio.readOnly || !editor.isEditable
    const sceneId = draft.sceneId
    const latest = typeof node.attrs.generationId === 'string' ? node.attrs.generationId : undefined
    const changed = Boolean(
        suggestion?.generation &&
        (suggestion.generation.baseRevision !== draft.getRevision() ||
            (suggestion.base && suggestion.base !== documentSignature(draft.document))),
    )
    const copy = changed || suggestion?.partial || suggestion?.fromHistory
    const busy = Boolean(stage)
    useEffect(() => {
        owner.current = true
        return () => {
            owner.current = false
            if (request.current) {
                request.current.abort()
                setWorking(null)
            }
            request.current = null
        }
    }, [setWorking])
    useLayoutEffect(() => {
        const field = direction.current
        if (!field) return
        const size = () => {
            field.style.height = 'auto'
            field.style.height = field.scrollHeight + 'px'
        }
        size()
        const observer = new ResizeObserver((entries) => {
            if (entries[0]?.contentRect.width) size()
        })
        observer.observe(field)
        return () => observer.disconnect()
    }, [prompt, folded])

    function changePrompt(next: string) {
        setError(next.length > BEAT_TEXT_MAX ? t('novelWriting.beat.lengthError', { count: BEAT_TEXT_MAX }) : '')
        // Keep the author's text on screen. The canonical document validator
        // prevents an over-limit direction from being sent or silently clipped.
        updateAttributes({ prompt: next, instruction: null })
    }
    function stop() {
        if (stage === 'saving') return
        request.current?.abort()
    }
    function dismiss() {
        if (busy) return
        const current = suggestion
        if (current?.generation && !current.fromHistory && current.generation.status === 'candidate') {
            const generationId = current.generation.id
            void discard(story.id, generationId)
                .then(() => {
                    if (owner.current) rejected(generationId)
                })
                .catch(() => {
                    if (owner.current) setError(b('notSaved'))
                })
        }
        show(savedBeforeRetry.current)
        savedBeforeRetry.current = undefined
        setError('')
        direction.current?.focus({ preventScroll: true })
    }

    async function generate() {
        if (disabled || !draft.online || working || request.current || !sceneId || !studio.workspace.isCurrent()) return
        const instruction = beatInstruction(prompt, length, t)
        if (prompt.length > BEAT_TEXT_MAX) {
            setError(t('novelWriting.beat.lengthError', { count: BEAT_TEXT_MAX }))
            return
        }
        const abort = new AbortController()
        request.current = abort
        const live = () =>
            owner.current && request.current === abort && studio.workspace.isCurrent() && !editor.isDestroyed
        const prior = suggestion
        setWorking(id)
        setStage('waiting')
        setError('')
        let received = ''
        try {
            if (!(await draft.flush())) {
                if (live()) setError(b('warning'))
                return
            }
            if (!live() || abort.signal.aborted) return
            const baseRevision = await draft.getSettledSceneRevision(story.id, sceneId)
            const pos = findBeat(editor, id)
            if (baseRevision === null || pos === undefined || !live() || abort.signal.aborted) return
            const cursorOffset = beatOffset(editor, pos)
            if (cursorOffset < 0) {
                setError(b('warning'))
                return
            }
            const base = documentSignature(captureDocument(editor))
            setStage('status')
            const generation = await requestProse(
                {
                    cursorOffset,
                    command: prompt.trim() ? 'custom' : 'continue',
                    instruction,
                    prompt,
                },
                {
                    signal: abort.signal,
                    onEvent: (event) => {
                        if (event.type !== 'delta' || !live() || abort.signal.aborted) return
                        received += event.delta
                        show({ text: received })
                    },
                },
            )
            if (!live()) return
            if (!generation.output.trim()) throw new Error('Empty generation')
            savedBeforeRetry.current = undefined
            show({ text: generation.output, generation, base })
        } catch (failure) {
            if (!live()) return
            if (received) savedBeforeRetry.current = prior
            show(received ? { text: received, partial: true } : prior)
            if (!abort.signal.aborted) setError(llmRecoveryMessage(failure, t) ?? b('failed'))
        } finally {
            if (request.current === abort) {
                request.current = null
                if (owner.current) {
                    setWorking(null)
                    setStage(undefined)
                }
            }
        }
    }

    async function accept() {
        if (!suggestion?.text.trim() || disabled || working || !sceneId || !studio.workspace.isCurrent()) return
        setWorking(id)
        setStage('saving')
        setError('')
        try {
            const gen = suggestion.generation
            const revision = await draft.getSettledSceneRevision(story.id, sceneId)
            if (revision === null || !owner.current || editor.isDestroyed) {
                if (owner.current) setError(b('warning'))
                return
            }
            // A stale suggestion can be pasted explicitly, never accepted as a
            // replacement for an earlier revision or for any past insertion.
            if (
                !copy &&
                (!gen ||
                    gen.baseRevision !== revision ||
                    suggestion.base !== documentSignature(captureDocument(editor)))
            ) {
                setError(b('changed'))
                show({ ...suggestion, fromHistory: true })
                return
            }
            if (!insertAfterBeat(editor, id, suggestion.text, gen?.id)) {
                setError(t('novelWriting.write.invalid'))
                return
            }
            // Dispatch updates the draft synchronously. From here, failed or
            // interrupted saves belong to the existing draft recovery flow.
            show(undefined)
            savedBeforeRetry.current = undefined
            const ok = copy || !gen ? await draft.flush() : await draft.acceptGeneration(gen.id)
            if (ok && !copy && gen && owner.current) accepted(gen.id)
            if (owner.current && !ok) setError(t('novelWriting.write.error'))
        } finally {
            if (owner.current) {
                setStage(undefined)
                setWorking(null)
            }
        }
    }

    function history() {
        if (!sceneId) return
        openHistory({
            sceneId,
            latest: suggestion?.generation?.id ?? latest,
            insert: (generation) => {
                if (!owner.current) return
                setFolded(false)
                show({ generation, text: generation.output, fromHistory: true })
                setError('')
            },
            reuse: (value) => {
                if (!owner.current) return
                changePrompt(reusedInstruction(value, t))
                setFolded(false)
                requestAnimationFrame(() => direction.current?.focus())
            },
        })
    }

    return (
        <NodeViewWrapper
            contentEditable={false}
            className="writing-direction"
            data-direction-id={id}
            data-folded={folded || undefined}
            data-active={busy || Boolean(suggestion) || undefined}
        >
            <div className="direction-line">
                <button
                    type="button"
                    className="direction-toggle"
                    aria-label={b(folded ? 'show' : 'hide')}
                    title={b(folded ? 'show' : 'hide')}
                    aria-expanded={!folded}
                    disabled={busy}
                    onClick={() => setFolded(!folded)}
                >
                    <Icon icon={Sparkles} size={16} />
                    <span>{b('label')}</span>
                    <Icon icon={folded ? ChevronRight : ChevronDown} size={13} />
                </button>
                {folded ? (
                    <button type="button" className="direction-summary" onClick={() => setFolded(false)}>
                        {prompt || b('hint')}
                    </button>
                ) : (
                    <textarea
                        ref={direction}
                        aria-label={b('direction')}
                        className="direction-input"
                        rows={1}
                        value={prompt}
                        readOnly={disabled || busy}
                        placeholder={b('hint')}
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(e) => changePrompt(e.target.value)}
                        onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return
                            event.stopPropagation()
                            if (event.key === 'Escape') {
                                event.preventDefault()
                                if (stage) stop()
                                else if (suggestion) dismiss()
                                else if (!prompt && !latest && !disabled) deleteNode()
                                else setFolded(true)
                            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                                event.preventDefault()
                                if (event.repeat) return
                                if (suggestion) void accept()
                                else void generate()
                            } else if (
                                event.key === 'ArrowDown' &&
                                event.currentTarget.selectionStart === prompt.length &&
                                !busy
                            ) {
                                event.preventDefault()
                                focusBelow(editor, id)
                            }
                        }}
                    />
                )}
                <div className="direction-actions">
                    <IconButton size="sm" label={b('history')} onClick={history} disabled={busy}>
                        <Icon icon={History} size={16} />
                    </IconButton>
                    <IconButton
                        size="sm"
                        label={b('options') + ' · ' + b(length)}
                        ref={settings}
                        aria-expanded={menu}
                        onClick={() => setMenu(!menu)}
                        disabled={busy}
                    >
                        <Icon icon={SlidersHorizontal} size={16} />
                    </IconButton>
                    {!folded &&
                        !disabled &&
                        (stage ? (
                            <Button
                                variant="arcane"
                                size="sm"
                                disabled={stage === 'saving'}
                                onClick={stop}
                                iconLeft={<Icon icon={Square} size={12} />}
                            >
                                {stage === 'saving' ? b('saving') : b('stop')}
                            </Button>
                        ) : suggestion ? (
                            <Button
                                size="sm"
                                variant="primary"
                                disabled={Boolean(working) || !suggestion.text.trim()}
                                onClick={accept}
                                title={b(copy ? 'copyHint' : 'acceptAt')}
                                iconLeft={!copy && <Icon icon={Check} size={15} />}
                            >
                                {b(copy ? 'insertCopy' : 'accept')}
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                variant="arcane"
                                title={b(!prompt.trim() ? 'continueHint' : latest ? 'generateHint' : 'write')}
                                disabled={!draft.online || Boolean(working) || prompt.length > BEAT_TEXT_MAX}
                                onClick={generate}
                                iconRight={!latest && <Icon icon={ArrowRight} size={14} />}
                            >
                                {b(!prompt.trim() ? 'continue' : latest ? 'regenerate' : 'write')}
                            </Button>
                        ))}
                </div>
            </div>
            <Popover open={menu} onClose={() => setMenu(false)} anchorRef={settings} label={b('options')} width={248}>
                <div className="flex flex-col gap-0.5 overflow-y-auto p-2 text-label">
                    <p className="px-3 py-2 font-semibold text-fg-muted">{b('length')}</p>
                    {BEAT_LENGTHS.map((value) => (
                        <button
                            key={value}
                            type="button"
                            disabled={disabled}
                            aria-pressed={value === length}
                            className="flex cursor-pointer items-center justify-between rounded-sm px-3 py-2.5 text-left hover:bg-parchment-50/5 aria-pressed:text-arcane-300"
                            onClick={() => {
                                updateAttributes({ length: value, instruction: null })
                                setMenu(false)
                            }}
                        >
                            {b(value)}
                            {value === length && <Icon icon={Check} size={15} />}
                        </button>
                    ))}
                    {!disabled && !!plannedBeats?.length && (
                        <div className="mt-2 border-t border-line pt-1">
                            <p className="px-3 py-2 font-semibold text-fg-muted">{b('addStep')}</p>
                            {plannedBeats.map((step, index) => (
                                <button
                                    key={index}
                                    type="button"
                                    className="flex w-full cursor-pointer items-start gap-2 rounded-sm px-3 py-2 text-left hover:bg-parchment-50/5"
                                    onClick={() => {
                                        changePrompt(prompt ? prompt + '\n' + step : step)
                                        setFolded(false)
                                        setMenu(false)
                                        requestAnimationFrame(() => direction.current?.focus({ preventScroll: true }))
                                    }}
                                >
                                    <span className="font-mono text-arcane-300">{index + 1}.</span>
                                    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{step}</span>
                                </button>
                            ))}
                        </div>
                    )}
                    {!disabled && (
                        <div className="mt-2 flex flex-col items-start border-t border-line pt-1">
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                    setMenu(false)
                                    focusBelow(editor, id, true)
                                }}
                                iconLeft={<Icon icon={ArrowDownToLine} size={15} />}
                            >
                                {b('writeHere')}
                            </Button>
                            <Button
                                size="sm"
                                variant="danger-ghost"
                                disabled={!!suggestion}
                                onClick={() => {
                                    setMenu(false)
                                    deleteNode()
                                }}
                                iconLeft={<Icon icon={Trash2} size={15} />}
                            >
                                {b('remove')}
                            </Button>
                            <p className="px-3 py-1 text-caption text-fg-muted">{b('removeHelp')}</p>
                        </div>
                    )}
                </div>
            </Popover>
            {error && (
                <Callout tone="warning" role="alert" className="mt-2">
                    {error}
                </Callout>
            )}
            {!folded && (stage || suggestion) && (
                <div className="direction-review">
                    <div className="direction-review-line">
                        <span role="status" className="flex min-w-0 flex-1 items-center gap-2">
                            {stage && <span className="size-2 animate-pulse rounded-full bg-arcane-300" />}
                            {stage
                                ? b(stage)
                                : b(
                                      suggestion?.fromHistory
                                          ? 'historyPreview'
                                          : suggestion?.partial
                                            ? 'unfinished'
                                            : 'preview',
                                  )}
                            {suggestion && !busy && (
                                <span className="text-fg-muted">
                                    · {t('novelWriting.write.count', { count: plainTextWordCount(suggestion.text) })}
                                </span>
                            )}
                        </span>
                        {!stage && (
                            <>
                                {!suggestion?.fromHistory && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={generate}
                                        disabled={
                                            disabled || !draft.online || !!working || prompt.length > BEAT_TEXT_MAX
                                        }
                                        iconLeft={<Icon icon={RotateCcw} size={14} />}
                                    >
                                        {b('try')}
                                    </Button>
                                )}
                                <IconButton
                                    size="sm"
                                    label={b(suggestion?.fromHistory ? 'close' : 'dismiss')}
                                    onClick={dismiss}
                                >
                                    <Icon icon={X} size={16} />
                                </IconButton>
                            </>
                        )}
                    </div>
                    {!stage && changed && !suggestion?.fromHistory && (
                        <p className="mb-2 font-ui text-label text-fg-muted">{b('changed')}</p>
                    )}
                    {suggestion && (
                        <div className="direction-passage" aria-label={b('preview')} role="group">
                            {suggestion.text
                                .replace(/\r\n?/g, '\n')
                                .split('\n\n')
                                .map((text, index) => (
                                    <p key={index}>{text}</p>
                                ))}
                        </div>
                    )}
                </div>
            )}
        </NodeViewWrapper>
    )
}
