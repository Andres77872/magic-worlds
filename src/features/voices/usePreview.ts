/**
 * One panel's view of the page's preview controller (`PreviewControllerProvider`).
 *
 * `key` names the panel: `'editor'`, `'performance'`, a saved voice's
 * `preset_id`. The panel sees its own clip, request and problem only; the
 * allowance and the credit state are the page's (`usePreviewPage`).
 */
import { useCallback, useContext } from 'react'
import { PreviewControllerContext, type PreviewPlayOptions } from './previewControllerContext'
import type { PreviewPlan } from './previewPlan'
import type { VoicePreviewInput, VoicePreviewProblem } from './useVoicePreview'
import type { PreviewTextId } from '@/shared'
import type { VoiceUsageView } from '@/shared/voice/voiceUsage'

/** What a panel shows of its last preview. */
export interface PanelPreviewClip {
    /** `sample`: the voice's own recording, with no fixed line; `render`: the settings reading a line. */
    kind: 'sample' | 'render'
    src: string
    volume: number
    /** The language heard. */
    language: string
    /** The line that was read (a render). */
    textId: PreviewTextId | null
    /** The server's text of that line, when it sent one. */
    text: string | null
    /** `playSignature` of what was asked for: compare it with what the panel shows now. */
    signature: string
}

export interface PanelPreview {
    /** This panel's request or sample is under way. */
    loading: boolean
    clip: PanelPreviewClip | null
    /** Why this panel's last render did not play. */
    problem: VoicePreviewProblem | null
    /** The words for a sample that could not be fetched. */
    sampleError: string | null
    previewsLeft: number | null
    freePreviewsLeft: number | null
    /** The next render (a cache miss) costs 1 credit. */
    nextCostsCredit: boolean
    limitReached: boolean
    /** Today's narration and call usage, for the usage strip. */
    usage: VoiceUsageView | null
    play: (input: Omit<VoicePreviewInput, 'key'>, plan?: PreviewPlan | null, options?: PreviewPlayOptions) => void
    stop: () => void
    reset: () => void
    refreshAllowance: () => Promise<void>
}

function useControllerOrThrow() {
    const controller = useContext(PreviewControllerContext)
    if (!controller) throw new Error('usePreview needs a PreviewControllerProvider (or EnsurePreviewController) above it.')
    return controller
}

export function usePreview(key: string): PanelPreview {
    const controller = useControllerOrThrow()
    const { recipe, sample, owner } = controller
    const mine = owner?.key === key ? owner : null
    const rendering = mine?.mode === 'render'
    const sampling = mine?.mode === 'sample'

    let clip: PanelPreviewClip | null = null
    if (rendering && recipe.clip && recipe.clip.key === key) {
        const rendered = recipe.clip
        clip = {
            kind: rendered.source === 'sample' ? 'sample' : 'render',
            src: rendered.src,
            volume: rendered.volume,
            language: rendered.language,
            textId: rendered.textId,
            text: rendered.text,
            signature: rendered.signature,
        }
    } else if (sampling && sample.clip) {
        clip = {
            kind: 'sample',
            src: sample.clip.src,
            volume: sample.clip.volume,
            language: mine.language,
            textId: null,
            text: null,
            // A sample still showing from before a failed play is not the one asked for.
            signature: sample.clip.sampleUrl === mine.sampleUrl ? mine.signature : `sample:${sample.clip.sampleUrl}`,
        }
    }

    const { play: playAny, stop: stopAny, reset: resetAny } = controller
    const play = useCallback((input: Omit<VoicePreviewInput, 'key'>, plan?: PreviewPlan | null, options?: PreviewPlayOptions) => playAny(key, input, plan, options), [key, playAny])
    const stop = useCallback(() => stopAny(key), [key, stopAny])
    const reset = useCallback(() => resetAny(key), [key, resetAny])

    return {
        loading: rendering ? recipe.loading : sampling ? sample.loading : false,
        clip,
        problem: rendering ? recipe.problem : null,
        sampleError: sampling ? sample.error : null,
        previewsLeft: recipe.previewsLeft,
        freePreviewsLeft: recipe.freePreviewsLeft,
        nextCostsCredit: recipe.nextCostsCredit,
        limitReached: recipe.limitReached,
        usage: recipe.usage,
        play,
        stop,
        reset,
        refreshAllowance: recipe.refreshAllowance,
    }
}

/** The page's side of the controller: the allowance and usage every panel shares, and whether anything is playing. */
export function usePreviewPage() {
    const { recipe, sample, reset } = useControllerOrThrow()
    return {
        loading: recipe.loading || sample.loading,
        previewsLeft: recipe.previewsLeft,
        usage: recipe.usage,
        refreshAllowance: recipe.refreshAllowance,
        /** Forget `key`'s clip (its saved voice was rewritten: the clip is of what it was). */
        forget: reset,
    }
}
