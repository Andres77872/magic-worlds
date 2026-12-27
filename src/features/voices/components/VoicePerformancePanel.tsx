/**
 * Advanced performance for a Fish voice: a direction, pinned pronunciation
 * versions, and a comparison line with delivery on a selection and positioned
 * reactions. The comparison renders the same line neutral or directed.
 *
 * Its previews go through the page's preview controller with the key
 * `'performance'` (`usePreview`): one clip at a time on the page, one credit
 * confirmation, one allowance. A change after a comparison keeps the clip and
 * says it was made before the change ("changed — play again").
 */
import { DEFAULT_FISH_MODEL } from '@/shared/voice/speechAdapters'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import type { VoicePerformance, UtterancePerformance, VoicePerformanceCapabilities, VoiceDelivery, VoiceReaction, VoiceEmotion } from '@/shared'
import { Badge, Button, Field, Select, Textarea } from '@/ui/primitives'
import { performanceSelection, selectedWords } from '../performanceSelection'
import { EnsurePreviewController } from '../PreviewControllerProvider'
import { playSignature } from '../previewControllerContext'
import { usePreview } from '../usePreview'
import type { VoicePreviewInput } from '../useVoicePreview'
import { PreviewAllowanceHint, PreviewProblemNotice } from './PreviewAllowanceHint'
import { PreviewPlayer } from './PreviewPlayer'
import { PronunciationEditor } from './PronunciationEditor'

/** The page's controller key of the comparison. */
export const PERFORMANCE_PREVIEW_KEY = 'performance'

interface Props {
    modelId?: import('@/shared').FishSpeechModel
    scopedDelivery?: boolean
    voiceKey: string
    language: string
    emotion: VoiceEmotion | null
    value: VoicePerformance | null
    onChange: (value: VoicePerformance | null) => void
    userHash?: string | null
}

export function VoicePerformancePanel(props: Props) {
    return (
        <EnsurePreviewController userHash={props.userHash ?? null}>
            <PerformancePanel {...props} />
        </EnsurePreviewController>
    )
}

function PerformancePanel({ voiceKey, language, emotion, value, onChange, modelId = DEFAULT_FISH_MODEL, scopedDelivery = modelId === 's3-pro' || modelId === 'drama-3' }: Props) {
    const { t } = useTranslation()
    const key = (name: string) => t(`voices.performance.${name}`)
    const [capabilities, setCapabilities] = useState<VoicePerformanceCapabilities | null>(null)
    const [text, setText] = useState(language === 'es' ? 'Quédate cerca. Aeloria tiene 24 monedas y volverá al amanecer.' : 'Stay close. Aeloria has 24 coins and will return at dawn.')
    const [delivery, setDelivery] = useState<VoiceDelivery>('whisper')
    const [reaction, setReaction] = useState<VoiceReaction>('pause_short')
    const [spans, setSpans] = useState<UtterancePerformance['spans']>([])
    const [events, setEvents] = useState<UtterancePerformance['events']>([])
    const [selection, setSelection] = useState<{ start: number; end: number } | null>(null)
    const [selectionError, setSelectionError] = useState(false)
    /** The take last asked for, and its line: what the clip on screen is compared with and reads. */
    const [lastDirected, setLastDirected] = useState(false)
    const [playedText, setPlayedText] = useState(text)
    const available = capabilities?.available === true && capabilities.languages.includes(language)
    const preview = usePreview(PERFORMANCE_PREVIEW_KEY)
    useEffect(() => {
        let live = true
        // Older deployments and test fixtures can omit this explicit extension.
        Promise.resolve().then(() => apiService.getVoicePerformanceCapabilities()).then(result => { if (live) setCapabilities(result) }).catch(() => {})
        return () => { live = false }
    }, [])
    const change = (patch: Partial<VoicePerformance>) => {
        const next: VoicePerformance = { version: 1, dictionary_refs: [], ...value, ...patch }
        onChange(next.direction || next.dictionary_refs.length ? next : null)
    }
    const addDelivery = () => {
        if (!selection || selection.start === selection.end || spans.some(span => span.start < selection.end && span.end > selection.start)) { setSelectionError(true); return }
        setSpans(current => [...current, { ...selection, delivery }]); setSelectionError(false)
    }
    const addEvent = () => {
        if (!selection) { setSelectionError(true); return }
        setEvents(current => [...current, { at: selection.start, event: reaction }]); setSelectionError(false)
    }
    const inputFor = (directed: boolean): Omit<VoicePreviewInput, 'key'> => {
        const performance: UtterancePerformance = { version: 1, offset_unit: 'unicode_code_points', dictionary_refs: [], spans: [], events: [],
            ...(directed ? { ...value, spans, events } : {}) }
        return { provider: 'fish_audio', modelId, voiceKey, settings: null,
            emotion: directed ? emotion : null, textId: 'narration', language, authoredText: text, performance }
    }
    const run = (directed: boolean) => {
        setLastDirected(directed)
        setPlayedText(text)
        preview.play(inputFor(directed))
    }
    if (!available) return value ? <p className="text-caption text-fg-muted">{key('unavailable')}</p> : null
    const clip = preview.clip
    // The comparison was made before the line, the direction or a delivery changed: kept, and said.
    const changed = clip !== null && clip.signature !== playSignature(inputFor(lastDirected))
    return <details className="rounded-lg border border-line-faint p-4">
        <summary className="cursor-pointer font-ui text-label text-fg-primary">{key('title')}</summary>
        <div className="mt-4 flex flex-col gap-4">
            <Field label={key('direction')} helper={key('directionHint')}><Textarea rows={2} maxLength={capabilities.max_direction_chars} value={value?.direction ?? ''} onChange={event => change({ direction: event.target.value || null })} /></Field>
            <PronunciationEditor key={language} language={language as 'en' | 'es'} phonemes={capabilities.phoneme_languages.includes(language)} value={value?.dictionary_refs ?? []} onChange={dictionary_refs => change({ dictionary_refs })} />
            <Field label={key('text')} helper={key('textHint')}><Textarea lang={language} rows={4} value={text} onSelect={event => setSelection(performanceSelection(text, event.currentTarget.selectionStart, event.currentTarget.selectionEnd))} onChange={event => { setText(event.target.value); setSpans([]); setEvents([]); setSelection(null) }} /></Field>
            <p className="text-caption text-fg-muted">{Array.from(text).length} / {capabilities.max_text_chars}</p>
            {scopedDelivery && <div className="grid gap-3 sm:grid-cols-2">
                <Field label={key('delivery')}><Select value={delivery} options={capabilities.deliveries.map(value => ({ value, label: key(`deliveries.${value}`) }))} onChange={value => setDelivery(value as VoiceDelivery)} /></Field>
                <Button variant="secondary" size="sm" disabled={spans.length >= 16} onClick={addDelivery}>{key('addDelivery')}</Button>
                <Field label={key('reaction')}><Select value={reaction} options={capabilities.events.map(value => ({ value, label: key(`events.${value}`) }))} onChange={value => setReaction(value as VoiceReaction)} /></Field>
                <Button variant="secondary" size="sm" disabled={events.length >= 12} onClick={addEvent}>{key('addEvent')}</Button>
            </div>}
            {selectionError && <p role="alert" className="text-caption text-blood-300">{key('selectionError')}</p>}
            <ul className="flex flex-col gap-2" aria-label={key('compare')}>
                {spans.map((span, index) => <li key={`s${index}`} className="flex flex-wrap items-center gap-2"><Badge tone="neutral">{key(`deliveries.${span.delivery}`)} · {selectedWords(text, span.start, span.end)}</Badge><Button size="sm" variant="ghost" aria-label={t('voices.performance.remove', { label: key(`deliveries.${span.delivery}`) })} onClick={() => setSpans(current => current.filter((_, i) => i !== index))}>×</Button></li>)}
                {events.map((event, index) => <li key={`e${index}`} className="flex flex-wrap items-center gap-2"><Badge tone="neutral">{key(`events.${event.event}`)} · {event.at}</Badge><Button size="sm" variant="ghost" aria-label={t('voices.performance.remove', { label: key(`events.${event.event}`) })} onClick={() => setEvents(current => current.filter((_, i) => i !== index))}>×</Button></li>)}
            </ul>
            <p className="text-caption text-fg-muted">{key('localOnly')}</p>
            <p className="text-caption text-fg-muted">{key('allowance')}</p>
            <div className="flex flex-wrap gap-2">{[false, true].map(directed => <Button key={String(directed)} variant="secondary" size="sm" disabled={preview.loading || !text.trim() || Array.from(text).length > capabilities.max_text_chars} onClick={() => run(directed)}>{key(directed ? 'directed' : 'neutral')}</Button>)}</div>
            <PreviewAllowanceHint previewsLeft={preview.previewsLeft} loading={preview.loading} />
            <PreviewProblemNotice problem={preview.problem} />
            {clip && <PreviewPlayer src={clip.src} volume={clip.volume} title={key('compare')} transcript={clip.text ?? playedText} lang={clip.language} />}
            {changed && <p role="status" className="font-ui text-caption text-amber-500" data-testid="preview-changed">{t('voices.studio.v2.previewChanged')}</p>}
        </div>
    </details>
}
