/**
 * One preview controller and one credit confirmation per page (06 §6.3, VO-08).
 *
 * Voice Studio once mounted three: the studio's own, the editor's and the
 * performance panel's, each with its own request, its own clip and its own
 * "Previews now cost 1 credit" dialog. Now every panel of the page asks this
 * one (`usePreview(key)`):
 *
 * - **One clip at a time.** A preview that starts takes the clip from the
 *   panel that played before; a newer request replaces an older one.
 * - **One dialog.** The credit confirmation is rendered here, once.
 * - **One allowance.** The previews left come from the account's allowance;
 *   until its read answers, the count the voice context carried is shown.
 * - **Samples are free and immediate.** When the preview plan says the server
 *   would answer with the voice's own sample, the sample plays from the shared
 *   clip cache; no request is made and nothing is counted.
 *
 * `EnsurePreviewController` gives a panel used on its own (a story, a test)
 * a controller of its own, and shares the page's when there is one.
 */
import { useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useVoiceContext } from '@/shared/voice/voiceStore'
import type { PreviewPlan } from './previewPlan'
import { PreviewControllerContext, playSignature, type PreviewController, type PreviewOwner, type PreviewPlayOptions } from './previewControllerContext'
import { useVoicePreview, type VoicePreviewInput } from './useVoicePreview'
import { useSamplePlayer } from './useSamplePlayer'
import { PreviewCreditDialog } from './components/PreviewCreditDialog'

export interface PreviewControllerProviderProps {
    children: ReactNode
    /** Read the allowance while true (a signed-in page, an open drawer). */
    enabled?: boolean
    /** The signed-in account: the credit confirmation is remembered per account. */
    userHash?: string | null
}

export function PreviewControllerProvider({ children, enabled = true, userHash = null }: PreviewControllerProviderProps) {
    // The same read every voice screen shares: its allowance stands in until the account's own answers.
    const voiceContext = useVoiceContext({ enabled })
    const recipe = useVoicePreview({ enabled, userHash, seed: voiceContext.context?.allowance ?? null })
    const sample = useSamplePlayer()
    const [owner, setOwner] = useState<PreviewOwner | null>(null)
    const { run, stop: stopRender, reset: resetRender } = recipe
    const { play: playSample, stop: stopSample } = sample

    const play = useCallback((key: string, input: Omit<VoicePreviewInput, 'key'>, plan: PreviewPlan | null = null, options: PreviewPlayOptions = {}) => {
        const signature = playSignature(input, plan)
        if (plan?.free && plan.sample) {
            resetRender()
            setOwner({ key, mode: 'sample', signature, language: plan.sample.language, sampleUrl: plan.sample.url })
            void playSample(plan.sample.url, { title: options.title ?? null, gainDb: options.gainDb ?? null })
            return
        }
        stopSample()
        setOwner({ key, mode: 'render', signature, language: input.language, sampleUrl: null })
        void run({ ...input, key })
    }, [playSample, resetRender, run, stopSample])

    const stop = useCallback((key: string) => {
        if (owner?.key !== key) return
        if (owner.mode === 'sample') stopSample()
        else stopRender()
    }, [owner, stopRender, stopSample])

    const reset = useCallback((key: string) => {
        if (owner?.key !== key) return
        resetRender()
        stopSample()
        setOwner(null)
    }, [owner, resetRender, stopSample])

    const value = useMemo<PreviewController>(() => ({ recipe, sample, owner, play, stop, reset }), [recipe, sample, owner, play, stop, reset])
    return (
        <PreviewControllerContext.Provider value={value}>
            {children}
            <PreviewCreditDialog confirm={recipe.credit} />
        </PreviewControllerContext.Provider>
    )
}

/** The page's controller when there is one; else one of its own for `children` (a panel used on its own). */
export function EnsurePreviewController({ children, enabled = true, userHash = null }: PreviewControllerProviderProps) {
    const page = useContext(PreviewControllerContext)
    if (page) return <>{children}</>
    return <PreviewControllerProvider enabled={enabled} userHash={userHash}>{children}</PreviewControllerProvider>
}
