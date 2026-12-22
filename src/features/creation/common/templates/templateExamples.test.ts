import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { SUPPORTED_LANGUAGE_OPTIONS } from '@/app/i18n/languages'
import { ADVENTURE_TEMPLATES } from '../../adventure/templates'
import { CHARACTER_TEMPLATES } from '../../character/templates'
import { ITEM_TEMPLATES } from '../../item/templates'
import { WORLD_TEMPLATES } from '../../world/templates'
import { templateCardExamples, templateHints } from '../engine/templateExamples'

const TEMPLATES = [
    ['character', CHARACTER_TEMPLATES],
    ['world', WORLD_TEMPLATES],
    ['item', ITEM_TEMPLATES],
    ['adventure', ADVENTURE_TEMPLATES],
] as const

describe.each(TEMPLATES)('%s templates', (_kind, templates) => {
    it.each(SUPPORTED_LANGUAGE_OPTIONS.map((language) => language.code))('say something in every field they open, in %s', (language) => {
        const t = i18n.getFixedT(language)
        for (const template of templates) {
            const examples = { ...templateHints(t, template), ...templateCardExamples(t, template) }
            expect(Object.keys(examples)).toEqual([...template.fieldIds, ...(template.cardFields ?? [])])
            for (const text of Object.values(examples)) {
                expect(text).toBeTruthy()
                // A text that is missing shows its own key on the page.
                expect(text).not.toContain(template.examplesKey)
            }
        }
    })
})
