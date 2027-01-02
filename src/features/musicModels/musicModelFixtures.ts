/**
 * Music model lists as `GET /theme-songs/models` answers them, for tests and
 * stories. The fictional choir model exercises a vocals-only provider.
 */
import type { MusicOffer } from '@/shared/types/builtinSelection.types'
import type { ThemeSongModel, ThemeSongModelList } from '@/shared/types/media.types'

/** `mark` tells one offer from another. */
function offer(provider: 'fal' | 'openrouter', model: string, mark: [id: string, revision: string]): MusicOffer {
    return {
        provider_id: provider, provider_name: provider === 'fal' ? 'fal.ai' : 'OpenRouter', model_id: model,
        credential_mode: 'platform', payer: 'platform', result: 'theme_song', duration_seconds: 60,
        offering_id: mark[0].repeat(64), offering_revision: mark[1].repeat(64),
        uses: { theme_song_generation: { selectable: true, executable: true } },
    }
}

export const sketchModel: ThemeSongModel = {
    alias: 'ace_step', name: 'ACE-Step', description: 'A quicker, lighter take that suits short motifs and instrumentals.',
    supports_instrumental: true, offer: offer('fal', 'fal-ai/ace-step', ['1', '2']),
}

export const songModel: ThemeSongModel = {
    alias: 'lyria_4', name: 'Google Lyria 4', description: 'A full song with expressive vocals or a layered instrumental arrangement.',
    supports_instrumental: true, offer: offer('openrouter', 'google/lyria-4', ['3', '4']),
}

/** A model that always sings: no instrumental. */
export const choirModel: ThemeSongModel = {
    alias: 'choir_1', name: 'Choir 1', description: 'Every song sung by a full choir.', supports_instrumental: false,
    offer: offer('openrouter', 'example/choir-1', ['5', '6']),
}

/** Nothing remembered: the choice is the default. */
export const musicModelList: ThemeSongModelList = {
    selection_version: 2, models: [sketchModel, songModel, choirModel], default_alias: songModel.alias, selected_alias: songModel.alias,
    selection: { preference_version: '0'.repeat(64), origin: 'system_default', pick: { kind: 'inherit' } },
}

/** The list once `alias` is the caller's remembered model. */
export function withMusicChoice(alias: string, list: ThemeSongModelList = musicModelList): ThemeSongModelList {
    const position = list.models.findIndex(model => model.alias === alias) + 1
    return { ...list, selected_alias: alias, selection: {
        preference_version: String(position).repeat(64), origin: 'user_default', pick: { kind: 'model', alias },
    } }
}
