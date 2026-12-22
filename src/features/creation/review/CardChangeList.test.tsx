import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CardChangeList } from './CardChangeList'

const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent)
const drives = (attributes: Record<string, string>[], description = 'What moves them') => ({ name: 'Personality', description, attributes })

describe('CardChangeList', () => {
    it('reads a category field by field, by the names of the editor, and leaves out what stays the same', () => {
        const before = [drives([{ Motivation: 'Pay a debt.' }, { Fear: 'Deep water.' }])]
        render(<CardChangeList kind="character" changes={[
            { field: 'category', before, after: [drives([{ Motivation: 'Pay a debt.' }, { Fear: 'The forge going out.' }])] },
            { field: 'greeting', before: null, after: 'Well met, traveler.' },
            { field: 'triggers', before: null, after: [] },
        ]} />)
        expect(rows()).toEqual([
            'First messageBeforeEmptyAfterWell met, traveler.',
            expect.stringMatching(/Fear.*Drives.*BeforeDeep water\.AfterThe forge going out\./),
        ])
    })

    it('says what a replaced card no longer has', () => {
        render(<CardChangeList kind="world" changes={[{
            field: 'category',
            before: [{ name: 'Conflict', description: '', attributes: [{ 'Active Conflict': 'Two fleets.' }] }, { name: 'Smuggling', description: '', attributes: [{ Routes: 'By night.' }] }],
            after: [{ name: 'Conflict', description: '', attributes: [{ 'Active Conflict': 'Two fleets.' }] }],
        }]} />)
        expect(rows()).toEqual(['RoutesSmugglingBeforeBy night.AfterNo longer there'])
    })

    it('shows what a category is for, one that says nothing yet and a new order', () => {
        const [a, b] = [drives([{ Fear: 'Deep water.' }]), { name: 'Rumors', description: 'Heard in taverns', attributes: [{ First: 'He drowned.' }] }]
        const { rerender } = render(<CardChangeList kind="character" changes={[{ field: 'category', before: [a], after: [{ ...a, description: 'What scares them' }, { ...b, attributes: [] }] }]} />)
        expect(rows()).toEqual(['PersonalityWhat the category is forBeforeWhat moves themAfterWhat scares them', 'RumorsBeforeDid not existAfterEmpty'])
        rerender(<CardChangeList kind="character" changes={[{ field: 'category', before: [a, b], after: [b, a] }]} />)
        expect(rows()).toEqual(['CategoriesBeforePersonality: Fear · Rumors: FirstAfterRumors: First · Personality: Fear'])
    })

    it('has nothing to compare a new card with', () => {
        render(<CardChangeList kind="item" created changes={[
            { field: 'alias', before: null, after: null },
            { field: 'name', before: null, after: 'Storm lantern' },
            { field: 'effects', before: null, after: ['Shows a safe path', 'Hums near water'] },
        ]} />)
        expect(rows()).toEqual(['NameStorm lantern', 'EffectsShows a safe path · Hums near water'])
        expect(screen.queryByText('Before')).toBeNull()
    })

    it('follows each member of a cast across a rename and a new order, and says what is lost with one', () => {
        const mara = { name: 'Mara', description: 'A harbor pilot.', category: [drives([{ Fear: 'Fog.' }])], has_voice: true, snapshot_index: 0 }
        const teo = { name: 'Teo', description: 'Her brother.', has_image: true, snapshot_index: 1 }
        render(<CardChangeList kind="adventure_template" changes={[{
            field: 'characters',
            before: [mara, teo],
            after: [
                { name: 'Captain Mara', description: 'A harbor pilot.', category: [drives([{ Fear: 'Silence.' }])], snapshot_index: 0 },
                { name: 'Ilse', description: 'Keeps the light.', snapshot_index: null },
            ],
        }]} />)
        const text = rows()
        expect(text[0]).toMatch(/BeforeMara · TeoAfterCaptain Mara · Ilse$/)
        expect(text).toContain('NameCaptain MaraBeforeMaraAfterCaptain Mara')
        expect(text).toEqual(expect.arrayContaining([expect.stringMatching(/^FearCaptain Mara · Drives.*BeforeFog\.AfterSilence\.$/)]))
        expect(text).toContain('Has a voiceCaptain MaraBeforeYesAfterNo')
        const ilse = screen.getByText('Keeps the light.').closest('li ul')!.closest('li') as HTMLElement
        expect(within(ilse).getByText('Did not exist')).toBeVisible()
        expect(text.some((row) => row?.startsWith('Teo') && row.includes('Her brother.') && row.endsWith('AfterNo longer there'))).toBe(true)
    })
})
