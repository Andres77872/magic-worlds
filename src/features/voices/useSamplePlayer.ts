/**
 * Plays a voice's own pre-rendered sample (the catalog entry's `sample_url`).
 * A sample is free and is not counted against the day's previews.
 *
 * One sample at a time per player, latest wins: a press while another sample
 * is loading drops the earlier one. The audio comes from the shared clip cache
 * (`audioClips`), so a sample that was played before starts without a
 * download; stopping it keeps the audio for the next play.
 *
 * Several rows can play the same sample (two saved voices on one voice, the
 * voice in use above its own row): a request names the control that asked
 * (`key`, default the sample URL), so only that one shows as playing, loading
 * or failed.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audioClips, type AudioClipCache } from '@/shared/voice/audioClipCache'
import { clipVolume } from '@/shared/voice/clipVolume'

export interface SampleClip {
    /** Object URL of the audio; this player's own, revoked when the clip is replaced or the player unmounts. */
    src: string
    /** The sample URL it came from. */
    sampleUrl: string
    /** The control that asked for it (`SampleRequest.key`, default the sample URL). */
    key: string
    volume: number
    /** What the player says is playing (the voice's name). */
    title: string | null
}

export interface SampleRequest {
    /** The voice's catalog attenuation in dB, when the host knows it. */
    gainDb?: number | null
    title?: string | null
    /** The control asking (a row), when several controls play the same sample; default the sample URL. */
    key?: string | null
}

export function useSamplePlayer(cache: AudioClipCache = audioClips) {
    const { t } = useTranslation()
    const [clip, setClip] = useState<SampleClip | null>(null)
    const [loading, setLoading] = useState<{ url: string; key: string } | null>(null)
    const [error, setError] = useState<string | null>(null)
    /** The sample whose download failed, and the control that asked, so a list can show the error on that row. */
    const [failed, setFailed] = useState<{ url: string; key: string } | null>(null)
    const seq = useRef(0)
    const objectUrl = useRef<string | null>(null)

    const replaceObjectUrl = useCallback((next: string | null) => {
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
        objectUrl.current = next
    }, [])

    useEffect(() => () => {
        seq.current += 1
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
        objectUrl.current = null
    }, [])

    const play = useCallback(async (sampleUrl: string, request: SampleRequest = {}) => {
        const mine = ++seq.current
        const key = request.key || sampleUrl
        setLoading({ url: sampleUrl, key })
        setError(null)
        setFailed(null)
        try {
            const blob = await cache.get(sampleUrl)
            if (mine !== seq.current) return
            const src = URL.createObjectURL(blob)
            replaceObjectUrl(src)
            setClip({ src, sampleUrl, key, volume: clipVolume(1, request.gainDb ?? 0), title: request.title ?? null })
        } catch (failure) {
            if (mine !== seq.current) return
            const status = (failure as { status?: unknown } | null)?.status
            setError(t(status === 429 ? 'voices.preview.rateLimited' : 'voices.preview.unavailable'))
            setFailed({ url: sampleUrl, key })
        } finally {
            if (mine === seq.current) setLoading(null)
        }
    }, [cache, replaceObjectUrl, t])

    const stop = useCallback(() => {
        seq.current += 1
        replaceObjectUrl(null)
        setClip(null)
        setLoading(null)
    }, [replaceObjectUrl])

    return {
        clip,
        loadingUrl: loading?.url ?? null,
        /** The control whose sample is loading. */
        loadingKey: loading?.key ?? null,
        loading: loading !== null,
        error,
        errorUrl: failed?.url ?? null,
        /** The control whose sample failed. */
        errorKey: failed?.key ?? null,
        play,
        stop,
    }
}

/** What `useSamplePlayer` returns: the clip, its loading and error state, `play` and `stop`. */
export type SamplePlayer = ReturnType<typeof useSamplePlayer>
