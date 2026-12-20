import { describe, expect, it } from 'vitest'
import { i18n } from '@/app/i18n'
import { charaStudioExportLines, charaStudioSearchBlocks, getCharaStudioContent } from './charaStudioContent'
import { getDocsContent, sectionSearchBlocks } from './docsContent'

describe('getCharaStudioContent', () => {
    it.each(['en', 'es'])('resolves every string in %s', (language) => {
        const guide = getCharaStudioContent(i18n.getFixedT(language))
        const strings = [
            guide.eyebrow, guide.title, guide.intro, guide.open, guide.entryTitle, guide.entryBody, guide.entryNote,
            guide.jump, guide.openGuide, guide.showMatches, guide.emptyTitle, guide.emptyBody,
            ...Object.values(guide.labels),
            ...Object.values(guide.teaser),
            ...Object.values(guide.sections).flatMap((section) => Object.values(section)),
            ...guide.entries.flatMap((entry) => [entry.title, entry.body, entry.open?.label ?? '']),
            ...guide.templates.flatMap((template) => [template.title, template.detail, template.body]),
            ...guide.actions.flatMap((action) => [action.title, action.body]),
            ...guide.limits.flatMap((limit) => [limit.title, limit.body]),
            ...guide.workflows.flatMap((workflow) => [workflow.title, workflow.summary, workflow.direction ?? '', ...workflow.where, ...workflow.steps]),
            ...guide.rules.flatMap((rule) => [rule.title, rule.body]),
        ]
        for (const value of strings) {
            expect(value).not.toMatch(/^(docs|charaStudio)\./)
            expect(value).not.toContain('{{')
        }
    })

    it('names a workflow\'s controls as the studio names them', () => {
        const t = i18n.getFixedT('es')
        const workflows = getCharaStudioContent(t).workflows
        expect(workflows.find((workflow) => workflow.id === 'regenerate')?.where).toEqual([t('charaStudio.expressions'), 'Regenerar los 8'])
        expect(workflows.find((workflow) => workflow.id === 'chat')?.direction).toBeUndefined()
    })

    it('makes every entry searchable from the view and from the Guide section', () => {
        const t = i18n.getFixedT('en')
        const guide = getCharaStudioContent(t)
        const blocks = charaStudioSearchBlocks(guide)
        const entries = guide.entries.length + guide.templates.length + guide.actions.length
            + guide.limits.length + guide.workflows.length + guide.rules.length
        expect(blocks).toHaveLength(entries + 1)
        expect(sectionSearchBlocks(getDocsContent(t), 'character-images')).toEqual(expect.arrayContaining(blocks))
    })

    it('exports every entry for the assistant\'s guide search', () => {
        const guide = getCharaStudioContent(i18n.getFixedT('en'))
        const text = charaStudioExportLines(guide).join('\n')
        for (const entry of [...guide.entries, ...guide.templates, ...guide.actions, ...guide.limits, ...guide.workflows, ...guide.rules]) {
            expect(text).toContain(entry.title)
        }
        expect(text).toContain(guide.workflows[0].steps[0])
    })
})
