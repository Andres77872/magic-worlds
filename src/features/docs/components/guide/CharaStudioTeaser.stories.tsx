import { useMemo } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { useTranslation } from 'react-i18next'
import { getCharaStudioContent } from '../charaStudioContent'
import { CharaStudioTeaser } from './CharaStudioTeaser'

/** Builds the live, localized guide so the Storybook locale toolbar applies. */
function TeaserDemo({ matches = '', canOpen = true }: { matches?: string; canOpen?: boolean }) {
    const { t } = useTranslation()
    const guide = useMemo(() => getCharaStudioContent(t), [t])
    return (
        <div className="mx-auto w-full max-w-[860px]">
            <CharaStudioTeaser
                guide={guide}
                matches={matches || undefined}
                onOpenGuide={() => {}}
                onOpenStudio={canOpen ? () => {} : undefined}
            />
        </div>
    )
}

const meta = {
    title: 'Docs/Chara Studio teaser',
    component: TeaserDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'padded',
        docs: {
            description: {
                component:
                    'The body of the Guide\'s Chara Studio section (#/docs?section=character-images): a summary of what the studio keeps for a character, shortcuts into each part of the full Chara Studio view, and a way to open the studio. Ember throughout: the section is about the author\'s own character. While the Guide search has matches inside the full view, a banner offers to show them there.',
            },
        },
    },
    argTypes: {
        matches: { control: 'text', description: 'The match summary shown while the Guide search finds entries in the full view.' },
        canOpen: { control: 'boolean', description: 'Whether the account can open the studio.' },
    },
    args: { matches: '', canOpen: true },
} satisfies Meta<typeof TeaserDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Overview: Story = {}

export const WithSearchMatches: Story = { args: { matches: '3 Chara Studio entries match' } }

export const WithoutStudioAccess: Story = { args: { canOpen: false } }
