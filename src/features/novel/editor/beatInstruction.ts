import type { TFunction } from 'i18next'
import { BEAT_LENGTHS } from '@/shared/storyDocument'

/** The saved generation contains the application length directive in addition
 * to the author's words. The editor itself retains just those words. */
export function beatInstruction(prompt: string, length: (typeof BEAT_LENGTHS)[number], t: TFunction) {
    return [prompt.trim(), t('novelWriting.beat.prompt_' + length)].filter(Boolean).join('\n\n')
}

export function reusedInstruction(instruction: string, t: TFunction) {
    // Older versions used these two directions in English even on Spanish pages.
    const suffixes = [
        'Write about one paragraph.',
        'Write four to six paragraphs.',
        'Escribe de cuatro a seis párrafos.',
        ...BEAT_LENGTHS.flatMap((key) => ['es', 'en'].map((lng) => t('novelWriting.beat.prompt_' + key, { lng }))),
    ]
    const suffix = suffixes.find((line) => instruction.endsWith('\n\n' + line))
    return suffix ? instruction.slice(0, -suffix.length - 2) : instruction
}
