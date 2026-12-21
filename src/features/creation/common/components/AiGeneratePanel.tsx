/**
 * AiGeneratePanel — the "Generate with AI" affordance shared by every creator.
 *
 * The backend AI endpoints generate AND persist the card, then return it, so on
 * success the creator typically reloads its data and navigates away. This panel
 * owns only the description input + busy/error state and delegates the actual
 * call to `onGenerate`, which must throw on failure so the error surfaces here.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Sparkles } from 'lucide-react'
import { AI_CARD_CLIENT_TIMEOUT_MS, AI_CARD_DESCRIPTION_MAX_CHARS, AI_CARD_DESCRIPTION_MIN_CHARS, type AiCardRequestOptions } from '@/shared'
import { Button, Icon } from '@/ui/primitives'
import { frameBatch } from '@/utils/frameBatch'
import type { TextGenerationEvent } from '@/shared/types/textGeneration.types'
import { makeRequestId } from '@/utils/uuid'
import { CreatorTextarea } from './CreatorField'
import { ApiError } from '@/infrastructure/api'
import { isLlmRequestSpent } from '@/infrastructure/api/llmIntent'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { llmRecoveryMessage } from '@/features/llmProfiles/llmRecovery'

export type AiGenerateOptions = AiCardRequestOptions

export interface AiGeneratePanelProps {
    /** Lower-case card noun, e.g. "character" — used in the messages. */
    noun: string
    placeholder?: string
    /** The box's accessible name: the question the entry asks («Who are they?»). */
    label?: string
    /** A sample idea that «Use an example» writes into the box. Nothing is sent until the button is pressed. */
    example?: string
    onGenerate: (description: string, options: AiGenerateOptions) => Promise<void>
    timeoutMs?: number
}

function createClientId(prefix: string): string {
    return makeRequestId(prefix)
}

function supportSuffix(t: TFunction, requestId?: string): string {
    return requestId ? t('creation.common.aiGenerate.errors.supportId', { requestId }) : ''
}

function quotaRetry(t: TFunction, retryAfterSeconds?: number): string {
    return retryAfterSeconds
        ? t('creation.common.aiGenerate.errors.quotaRetryHours', { count: Math.ceil(retryAfterSeconds / 3600) })
        : t('creation.common.aiGenerate.errors.quotaRetryLater')
}

function aiErrorCopy(error: unknown, noun: string, t: TFunction): string {
    const err = error as { message?: string; category?: string; code?: string; requestId?: string; retryAfterSeconds?: number }
    const suffix = supportSuffix(t, err.requestId)
    const recovery = llmRecoveryMessage(error, t)
    if (recovery) return `${recovery}${suffix}`
    switch (err.category) {
        case 'description_invalid':
            return `${err.message || t('creation.common.aiGenerate.errors.descriptionInvalid')}${suffix}`
        case 'quota_exceeded':
            return `${t('creation.common.aiGenerate.errors.quotaExceeded')}${quotaRetry(t, err.retryAfterSeconds)}${suffix}`
        case 'generation_in_flight':
            return `${t('creation.common.aiGenerate.errors.inFlight')}${suffix}`
        case 'generation_in_progress':
            return `${t('creation.common.aiGenerate.errors.inProgress', { noun })}${suffix}`
        case 'idempotency_conflict':
            return `${t('creation.common.aiGenerate.errors.idempotencyConflict')}${suffix}`
        case 'timeout':
            return `${t('creation.common.aiGenerate.errors.timeout', { noun })}${suffix}`
        case 'upstream_unavailable':
            return `${t('creation.common.aiGenerate.errors.upstreamUnavailable')}${suffix}`
        case 'invalid_generated_output':
            return `${t('creation.common.aiGenerate.errors.invalidOutput', { noun })}${suffix}`
        case 'persistence_failed':
            return `${t('creation.common.aiGenerate.errors.persistenceFailed', { noun })}${suffix}`
        case 'configuration_unavailable':
            return `${t('creation.common.aiGenerate.errors.configurationUnavailable')}${suffix}`
        default:
            return err.message || t('creation.common.aiGenerate.errors.generic', { noun })
    }
}

export function AiGeneratePanel({ noun, placeholder, label, example, onGenerate, timeoutMs = AI_CARD_CLIENT_TIMEOUT_MS }: AiGeneratePanelProps) {
    const { t } = useTranslation()
    const [description, setDescription] = useState('')
    const [isGenerating, setIsGenerating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [preview, setPreview] = useState<Record<string, { path: Array<string | number>; text: string }>>({})
    const [completed, setCompleted] = useState(false)
    const [stage, setStage] = useState<'generating' | 'validating' | 'saving'>('generating')
    const controllerRef = useRef<AbortController | null>(null)
    const attemptRef = useRef<{ description: string; requestId: string; idempotencyKey: string; llm?: AiCardRequestOptions['llm'] } | null>(null)
    const mountedRef = useRef(true)

    // The backend rejects control characters, line breaks and tabs included, so a
    // multi-line prompt is flattened to single spaces before validation and sending.
    const trimmed = description.replace(/\p{Cc}+/gu, ' ').replace(/ {2,}/g, ' ').trim()
    const trimmedLength = trimmed.length
    const isTooShort = trimmedLength > 0 && trimmedLength < AI_CARD_DESCRIPTION_MIN_CHARS
    const isTooLong = trimmedLength > AI_CARD_DESCRIPTION_MAX_CHARS
    const validationMessage = isTooLong
        ? t('creation.common.aiGenerate.validation.tooLong', { max: AI_CARD_DESCRIPTION_MAX_CHARS })
        : isTooShort
          ? t('creation.common.aiGenerate.validation.tooShort', { min: AI_CARD_DESCRIPTION_MIN_CHARS })
          : !trimmed
            ? t('creation.common.aiGenerate.validation.empty', { min: AI_CARD_DESCRIPTION_MIN_CHARS, noun })
            : null
    const canGenerate = Boolean(trimmed) && !isTooShort && !isTooLong && !isGenerating

    useEffect(() => {
        mountedRef.current = true
        return () => {
            mountedRef.current = false
            controllerRef.current?.abort(new DOMException('Panel closed', 'AbortError'))
        }
    }, [])

    const attemptFor = (prompt: string): NonNullable<typeof attemptRef.current> => {
        if (attemptRef.current?.description === prompt) return attemptRef.current
        const next = {
            description: prompt,
            requestId: createClientId('mw-ai-card-req'),
            idempotencyKey: createClientId('mw-ai-card-idem'),
        }
        attemptRef.current = next
        return next
    }

    const handleCancel = () => {
        controllerRef.current?.abort(new DOMException('Stopped by user', 'AbortError'))
    }

    const handleGenerate = async () => {
        const prompt = trimmed
        if (!canGenerate) {
            setError(validationMessage)
            return
        }
        const attempt = attemptFor(prompt)
        const controller = new AbortController()
        controllerRef.current = controller
        setIsGenerating(true)
        setError(null)
        setCompleted(false)
        setPreview({})
        setStage('generating')
        const updates = frameBatch<TextGenerationEvent>((events) => {
            if (!mountedRef.current || controllerRef.current !== controller) return
            setPreview((current) => {
                const next = { ...current }
                for (const event of events) if (event.type === 'preview') next[JSON.stringify(event.path)] = event
                return next
            })
        })
        try {
            await onGenerate(prompt, {
                signal: controller.signal,
                requestId: attempt.requestId,
                idempotencyKey: attempt.idempotencyKey,
                timeoutMs,
                llm: attempt.llm,
                onEvent: (event) => {
                    if (controller.signal.aborted || controllerRef.current !== controller) return
                    if (event.type === 'progress') setStage(event.stage)
                    if (event.type === 'preview') updates.push(event)
                },
            })
            updates.flush()
            if (mountedRef.current) setCompleted(true)
            // On success the creator reloads and navigates away — nothing to do.
        } catch (err) {
            if (!mountedRef.current) return
            if (err instanceof ApiError && err.llmRetry) {
                attemptRef.current = { description: prompt, requestId: createClientId('mw-ai-card-req'),
                    idempotencyKey: createClientId('mw-ai-card-idem'), llm: err.llmRetry }
            } else if (isLlmRequestSpent(err)) {
                // A spent request ID can never finish; the next click starts a new request.
                attemptRef.current = null
            }
            if (controller.signal.aborted && !(err as { category?: string })?.category) {
                setError(t('creation.common.aiGenerate.canceledLocally', { noun }))
            } else {
                setError(aiErrorCopy(err, noun, t))
            }
        } finally {
            updates.flush()
            updates.cancel()
            if (mountedRef.current) {
                setIsGenerating(false)
                controllerRef.current = null
            }
        }
    }

    // A short or empty idea is told when the button is pressed; one past the limit is told as it is typed.
    const shownError = error ?? (isTooLong ? validationMessage : null)

    return (
        <div className="flex flex-col gap-3">
            <CreatorTextarea
                aria-label={label ?? t('creation.common.aiGenerate.prompt', { noun })}
                id={`ai-generate-${noun}`}
                value={description}
                onChange={(next) => {
                    setDescription(next)
                    setError(null)
                }}
                placeholder={placeholder ?? t('creation.common.aiGenerate.placeholder', { noun })}
                rows={3}
                className="font-narrative! text-body"
                maxLength={AI_CARD_DESCRIPTION_MAX_CHARS + 1}
            />
            {shownError && <p role="alert" className="m-0 font-ui text-caption text-blood-500">{shownError}</p>}
            <div className="flex flex-wrap items-center gap-2.5">
                <Button
                    variant="arcane"
                    size="sm"
                    className="min-h-11"
                    onClick={handleGenerate}
                    disabled={isGenerating}
                    iconLeft={<Icon icon={Sparkles} size={16} />}
                >
                    {isGenerating ? t('creation.common.aiGenerate.generating') : t('creatorAids.entry.write')}
                </Button>
                {isGenerating && (
                    <Button variant="secondary" size="sm" className="min-h-11" onClick={handleCancel}>
                        {t('common.cancel')}
                    </Button>
                )}
                <ModelPicker feature="card_generation" variant="chip" disabled={isGenerating} />
                {example && !isGenerating && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setDescription(example)
                            setError(null)
                        }}
                    >
                        {t('creatorAids.entry.useExample')}
                    </Button>
                )}
            </div>
            <KeyBar features="card_generation" />
            {isGenerating && (
                <p role="status" className="m-0 font-narrative text-caption italic text-parchment-400">
                    {t(`streaming.${stage}`)}
                </p>
            )}
            {Object.keys(preview).length > 0 && (
                <section aria-label={t('streaming.preview')} className="max-h-80 space-y-3 overflow-y-auto rounded-md border border-arcane-500/20 bg-arcane-500/[.06] p-3">
                    <p className="text-caption text-arcane-300">{t(isGenerating ? 'streaming.preview' : completed ? 'streaming.completed' : 'streaming.incomplete')}</p>
                    {Object.entries(preview).map(([key, field]) => (
                        <div key={key}>
                            <p className="text-caption text-parchment-400">{field.path.map((part) => typeof part === 'number' ? part + 1 : t(`streamFields.${part}`, { defaultValue: part.replace(/_/g, ' ') })).join(' › ')}</p>
                            <p className="whitespace-pre-wrap font-narrative text-body text-parchment-100">{field.text}</p>
                        </div>
                    ))}
                </section>
            )}
            {completed && <p role="status" className="sr-only">{t('streaming.completed')}</p>}
        </div>
    )
}
