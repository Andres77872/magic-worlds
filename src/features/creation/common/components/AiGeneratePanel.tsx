/**
 * AiGeneratePanel — «have the card written from a sentence», on the entry of
 * every creator. It owns the box, the model and what a failure says. The card
 * itself is the creator's: `onGenerate` writes it into the form and throws when
 * it cannot, so the reason shows here while the panel is still on screen.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles } from 'lucide-react'
import { AI_CARD_CLIENT_TIMEOUT_MS, AI_CARD_DESCRIPTION_MAX_CHARS, AI_CARD_DESCRIPTION_MIN_CHARS, type AiCardRequestOptions } from '@/shared'
import { Button, Icon } from '@/ui/primitives'
import { CreatorTextarea } from './CreatorField'
import { attemptAfter, attemptFor, plainIdea, type CardAttempt } from '../copilot/cardAttempt'
import { KeyBar } from '@/features/llmProfiles/KeyBar'
import { ModelPicker } from '@/features/llmProfiles/ModelPicker'
import { aiErrorCopy } from './aiErrorCopy'

export type AiGenerateOptions = AiCardRequestOptions

export interface AiGeneratePanelProps {
    /** Lower-case card noun, e.g. "character" — used in the messages. */
    noun: string
    placeholder?: string
    /** The box's accessible name: the question the entry asks («Who are they?»). */
    label?: string
    /** A sample idea that «Use an example» writes into the box; without a placeholder, it shows there too. Nothing is sent until the button is pressed. */
    example?: string
    /** What the box starts with: the idea of a card the author came back from. */
    idea?: string
    onGenerate: (description: string, options: AiGenerateOptions) => Promise<void>
    timeoutMs?: number
}

export function AiGeneratePanel({ noun, placeholder, label, example, idea = '', onGenerate, timeoutMs = AI_CARD_CLIENT_TIMEOUT_MS }: AiGeneratePanelProps) {
    const { t } = useTranslation()
    const [description, setDescription] = useState(idea)
    const [isGenerating, setIsGenerating] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const controllerRef = useRef<AbortController | null>(null)
    const attemptRef = useRef<CardAttempt | null>(null)
    const mountedRef = useRef(true)

    const trimmed = plainIdea(description)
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

    const handleCancel = () => {
        controllerRef.current?.abort(new DOMException('Stopped by user', 'AbortError'))
    }

    const handleGenerate = async () => {
        const prompt = trimmed
        if (!canGenerate) {
            setError(validationMessage)
            return
        }
        const attempt = attemptFor(attemptRef.current, prompt)
        attemptRef.current = attempt
        const controller = new AbortController()
        controllerRef.current = controller
        setIsGenerating(true)
        setError(null)
        try {
            await onGenerate(prompt, {
                signal: controller.signal,
                requestId: attempt.requestId,
                idempotencyKey: attempt.idempotencyKey,
                timeoutMs,
                llm: attempt.llm,
            })
        } catch (err) {
            if (!mountedRef.current) return
            attemptRef.current = attemptAfter(attempt, err)
            if (controller.signal.aborted && !(err as { category?: string })?.category) {
                setError(t('creation.common.aiGenerate.canceledLocally', { noun }))
            } else {
                setError(aiErrorCopy(err, noun, t))
            }
        } finally {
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
                placeholder={placeholder ?? (example ? `${example.replace(/[.。]$/u, '')}…` : t('creation.common.aiGenerate.placeholder', { noun }))}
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
                    {t('streaming.generating')}
                </p>
            )}
        </div>
    )
}
