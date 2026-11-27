/**
 * Music model lists as `GET /theme-songs/models` answers them, for tests and
 * stories. The aliases besides `ace_step` are made up: the client shows
 * whatever the server lists.
 */
import type { ThemeSongModel, ThemeSongModelList } from '@/shared/types/media.types'

export const sketchModel: ThemeSongModel = {
    alias: 'ace_step', name: 'ACE-Step', description: 'A quicker, lighter take that suits short motifs and instrumentals.',
    supports_instrumental: true,
}

export const songModel: ThemeSongModel = {
    alias: 'lyra_2', name: 'Lyra 2', description: 'A full song with vocals and richer production, slower to compose.',
    supports_instrumental: true,
}

/** A model that always sings: no instrumental. */
export const choirModel: ThemeSongModel = {
    alias: 'choir_1', name: 'Choir 1', description: 'Every song sung by a full choir.', supports_instrumental: false,
}

/** Nothing remembered: the choice is the default. */
export const musicModelList: ThemeSongModelList = {
    models: [sketchModel, songModel, choirModel], default_alias: songModel.alias, selected_alias: songModel.alias,
}

/** The list once `alias` is the caller's remembered model. */
export function withMusicChoice(alias: string, list: ThemeSongModelList = musicModelList): ThemeSongModelList {
    return { ...list, selected_alias: alias }
}
