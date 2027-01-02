import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { charaStudioExportLines, charaStudioSearchBlocks, getCharaStudioContent } from './charaStudioContent'
import { getDocsContent, sectionSearchBlocks } from './docsContent'

describe('getCharaStudioContent', () => {

    it.each(['known', 'signIn'] as const)('makes the same entries searchable in the view and Guide with %s access', (access) => {
        const docs = getDocsContent(i18n.getFixedT('en'), access)
        const guide = docs.charaStudioGuide
        const blocks = charaStudioSearchBlocks(guide)
        const entries = guide.entries.length + guide.templates.length + 1 /* blue portrait */ + guide.actions.length
            + guide.limits.length + guide.workflows.length + guide.rules.length
        // The introduction, worked example, common layout rules and skill each form a single search result.
        expect(blocks).toHaveLength(entries + 4)
        expect(sectionSearchBlocks(docs, 'character-images')).toEqual(expect.arrayContaining(blocks))
    })

    it('exports every entry for the assistant\'s guide search', () => {
        const guide = getCharaStudioContent(i18n.getFixedT('en'))
        const text = charaStudioExportLines(guide).join('\n')
        for (const entry of [...guide.entries, ...guide.templates, ...guide.actions, ...guide.limits, ...guide.workflows, ...guide.rules]) {
            expect(text).toContain(entry.title)
        }
        expect(text).toContain(guide.workflows[0].steps[0])
        for (const template of [...guide.templates, guide.bluePortrait]) {
            expect(text).toContain(template.prompt)
            expect(text).toContain(template.request)
        }
        expect(text).toContain(guide.examples.message)
        expect(text).toContain(guide.examples.description)
        expect(text).toContain(guide.skill.attach)
        expect(text).toContain(guide.skill.address)
        expect(text).toContain(guide.skill.transfer)
    })
})
