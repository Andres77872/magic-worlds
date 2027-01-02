/**
 * Plays one voice's free sample on demand (D18, 05 §6.1): the voice is the
 * host's `voiceKey`, else what `resolveKey` finds when pressed.
 *
 * The voice's catalog entry comes from the shared voice data (one
 * `GET /voices/context`, none when the voice is already described); the
 * sample is `voiceSample`'s choice, the rule every voice row uses: the one in
 * `language`, else the voice's primary one, else its first. The audio comes
 * from the shared clip cache (`useSamplePlayer`), so a second play starts
 * without a download. Unmetered and read-only, so a host may offer it where
 * the record is read-only (an archived app workspace, 05 §7.9).
 *
 * `heard` names the voice and the sample's language once resolved, for the
 * play button's accessible name (05 §10 "Audio controls": "Play sample of
 * Eldrin, Spanish"). It is dropped when `scope`, `voiceKey` or `language`
 * change. Latest press wins.
 */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FishSpeechModel } from '@/shared'
import { voiceStore } from '@/shared/voice/voiceStore'
import { voiceSample } from '../previewPlan'
import { useSamplePlayer } from '../useSamplePlayer'

/** The catalog voice a sample resolved to, and the language of that sample. */
export interface HeardVoice {
    name: string
    language: string | null
}

interface VoiceSampleOptions {
    voiceKey?: string | null
    model?: FishSpeechModel
    language?: string | null
    /** Finds the voice when the host has no `voiceKey` (e.g. an effective-voice read). */
    resolveKey?: () => Promise<string | null>
    /** What the sample is for (e.g. a flag id): a new scope drops `heard`. */
    scope?: string
}

export function useVoiceSample({ voiceKey = null, model, language = null, resolveKey, scope = '' }: VoiceSampleOptions = {}) {
    const { t } = useTranslation()
    const player = useSamplePlayer()
    const [resolving, setResolving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [heard, setHeard] = useState<(HeardVoice & { tag: string }) | null>(null)
    const seq = useRef(0)
    const { play, stop: stopPlayer } = player
    const tag = JSON.stringify([scope, voiceKey, language, model])

    const stop = useCallback(() => {
        seq.current += 1
        setResolving(false)
        stopPlayer()
    }, [stopPlayer])

    const listen = useCallback(async () => {
        const mine = ++seq.current
        stopPlayer()
        setResolving(true)
        setError(null)
        try {
            const key = voiceKey || (resolveKey ? await resolveKey() : null)
            if (key) await voiceStore.load(null, [key])
            const item = key ? voiceStore.context(null).voice(key) : null
            const sample = voiceSample(item, language, model)
            if (mine !== seq.current) return
            if (!item || !sample) throw new Error('No sample for this voice.')
            setHeard({ name: item.display_name, language: sample.language, tag })
            setResolving(false)
            await play(sample.url, { title: item.display_name })
        } catch {
            if (mine === seq.current) setError(t('voices.preview.unavailable'))
        } finally {
            if (mine === seq.current) setResolving(false)
        }
    }, [language, model, play, resolveKey, stopPlayer, t, tag, voiceKey])

    return {
        clip: player.clip,
        loading: resolving || player.loading,
        playing: Boolean(player.clip),
        error: error ?? player.error,
        heard: heard && heard.tag === tag ? { name: heard.name, language: heard.language } : null,
        listen,
        stop,
    }
}
