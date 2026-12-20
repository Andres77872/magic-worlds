import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ImageProfileList } from '@/shared/types/imageProfile.types'
import { ImageProfilesView } from './ImageProfilesView'
import { emptyRootConsole, rootConsole } from './imageProfileFixtures'
import { draftFrom, emptyDraft, withModel } from './imageProfileModel'
import type { ImageProfilesConsole } from './useImageProfilesConsole'
import { cardOffer, publication } from '@/features/admin/builtin/builtinAdminFixtures'

/** Just enough local state to open the editor, confirm an archive and move the defaults. */
function PageDemo({ state: initial }: { state: ImageProfilesConsole }) {
    const [editor, setEditor] = useState(initial.editor)
    const [confirm, setConfirm] = useState(initial.confirm)
    const [list, setList] = useState<ImageProfileList | null>(initial.list)
    const state: ImageProfilesConsole = {
        ...initial, editor, confirm, list,
        review: confirm ? {
            action: 'archive', name: confirm.name, cancel: () => setConfirm(null), failed: false,
            retry: () => setConfirm(confirm), approve: () => setConfirm(null),
            result: { ...publication, action: 'archive', changes: ['removed'], affected_features: [],
                before: [{ ...cardOffer, name: confirm.name, model_id: confirm.model_id, model_key: confirm.model_id,
                    provider_id: confirm.provider, provider_name: confirm.provider }], after: [] },
        } : null,
        actions: {
            ...initial.actions,
            openCreate: () => setEditor({ mode: 'create', profile: null, draft: emptyDraft(initial.catalog), propsKey: 1, propsValid: true }),
            openEdit: profile => setEditor({ mode: 'edit', profile, draft: draftFrom(profile), propsKey: 1, propsValid: true }),
            closeEditor: () => setEditor(null),
            updateDraft: patch => setEditor(before => before && { ...before, draft: { ...before.draft, ...patch } }),
            chooseModel: model => setEditor(before => before && { ...before, draft: withModel(before.draft, model), propsKey: before.propsKey + 1 }),
            requestArchive: setConfirm,
            cancelArchive: () => setConfirm(null),
            confirmArchive: () => setConfirm(null),
            setGlobalDefault: profileId => setList(before => before && { ...before, system_default_profile_id: profileId }),
            setUserDefault: profileId => setList(before => before && { ...before, user_default_profile_id: profileId,
                effective_default_profile_id: profileId ?? before.system_default_profile_id }),
        },
    }
    return <ImageProfilesView state={state} />
}

const meta = {
    title: 'Profile/Images/Pages',
    component: PageDemo,
    tags: ['autodocs'],
    parameters: {
        layout: 'fullscreen',
        docs: { description: { component: 'Root’s console of app image models: the profiles everyone can generate with, their prices and the global default. A player’s own image models live in AI settings (Images tab).' } },
    },
    args: { state: rootConsole },
    argTypes: { state: { control: false } },
} satisfies Meta<typeof PageDemo>

export default meta
type Story = StoryObj<typeof meta>

/** Root console: global default, the missing OpenRouter key and every profile, archived last. */
export const RootConsole: Story = {}
/** A fresh server: no profile and no default yet. */
export const RootEmpty: Story = { args: { state: emptyRootConsole } }
/** A failed load. */
export const LoadFailed: Story = { args: { state: { ...rootConsole, list: null, error: 'The operation could not be completed.' } } }
