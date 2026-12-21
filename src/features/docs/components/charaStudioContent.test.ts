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
            ...guide.examples.images.flatMap(image => [image.title, image.alt, image.body]),
            guide.examples.descriptionLabel, guide.examples.description,
            guide.examples.chat, guide.examples.message,
            guide.examples.editFace, guide.examples.editPrompt,
            ...Object.values(guide.layouts),
            ...[...guide.templates, guide.bluePortrait].flatMap((template) => [
                template.title, template.alt, template.body, template.composition, template.prompt, template.referencePrompt, template.request, ...template.order,
            ]),
            ...Object.values(guide.skill),
            ...guide.actions.flatMap((action) => [action.title, action.body]),
            ...guide.limits.flatMap((limit) => [limit.title, limit.body]),
            ...guide.workflows.flatMap((workflow) => [workflow.title, workflow.summary, workflow.direction ?? '', ...workflow.where, ...workflow.steps]),
            ...guide.rules.flatMap((rule) => [rule.title, rule.body]),
        ]
        for (const value of strings) {
            expect(value).not.toMatch(/\b(docs|charaStudio)\./)
            expect(value).not.toContain('{{')
        }
    })

    it.each(['en', 'es'])('keeps the complete MCP canvases and crop order in both %s prompts', (language) => {
        const { templates, bluePortrait } = getCharaStudioContent(i18n.getFixedT(language))
        expect(templates.map(({ id, ratio, columns, rows }) => [id, ratio, columns, rows])).toEqual([
            ['portrait', '3:4', 1, 1], ['body', '3:4', 1, 1],
            ['expressions', '16:9', 4, 2], ['poses', '16:9', 3, 1],
            ['angles', '16:9', 4, 1], ['outfits', '16:9', 3, 1],
            ['scene', '16:9', 1, 1], ['custom', '3:4', 1, 1],
        ])
        expect(bluePortrait.kind).toBe('portrait')
        expect(bluePortrait.filename).toBe('mara-blue.webp')
        for (const { kind, ratio, columns, rows, order, filename, prompt, referencePrompt, request } of [...templates, bluePortrait]) {
            expect(prompt).toContain('Mara')
            expect(referencePrompt).not.toMatch(/Mara|fox|zorro|amber|ámbar|constel/i)
            expect(request).toContain(filename)
            expect(request).toContain(kind)
            const cells = columns * rows
            expect(order).toHaveLength(cells === 1 ? 0 : cells)
            if (order.length) {
                expect(request).toContain('reference_labels')
                expect(JSON.parse(request.slice(request.indexOf('["'), request.lastIndexOf('"]') + 2))).toEqual(order)
            } else {
                expect(request).not.toContain('reference_labels')
            }
            for (const text of [prompt, referencePrompt]) {
                expect(text).toContain(ratio)
                if (cells === 1) continue
                expect(text).toContain(`${columns} × ${rows}`)
                expect(text).toContain(order.join(', '))
            }
        }
    })

    it('names a workflow\'s controls as the studio names them', () => {
        const t = i18n.getFixedT('es')
        const workflows = getCharaStudioContent(t).workflows
        expect(workflows.find((workflow) => workflow.id === 'regenerate')?.where).toEqual([t('charaStudio.expressions'), 'Regenerar los 8'])
        expect(workflows.find((workflow) => workflow.id === 'chat')?.direction).toBeUndefined()
    })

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
