/**
 * The Images tab of AI settings: the image model a generation uses when none
 * is picked, and the caller's own image models.
 *
 * The same pattern as the Text tab: one picker that saves as it changes, with
 * a way back, then cards. The list is the one every image picker shares.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageIcon, KeyRound, Plus } from 'lucide-react'
import { ImageModelPicker } from '@/features/imageProfiles/ImageModelPicker'
import { chatDefaultProfileId, chatReferenceHint } from '@/features/imageProfiles/imageProfileModel'
import { ImageProfileCard } from '@/features/imageProfiles/ImageProfileCard'
import { ImageProfileEditor } from '@/features/imageProfiles/ImageProfileEditor'
import { useImageProfilesConsole } from '@/features/imageProfiles/useImageProfilesConsole'
import { imageModels } from '@/shared/ai/imageModels'
import { ConfirmDialog } from '@/ui/components/ConfirmDialog'
import { Button, Callout, Icon, SectionHeader, Toast } from '@/ui/primitives'

/** How long a saved change can be undone: the same as the text rows. */
const UNDO_MS = 4_000

export function ImagesTab() {
    const { t } = useTranslation()
    const state = useImageProfilesConsole(false)
    const { list, busy, editor, actions } = state
    const chatDefaultId = chatDefaultProfileId(list)
    const inherited = list?.items.find(profile => profile.profile_id === chatDefaultId)
    const [saved, setSaved] = useState<{ key: number; text: string; undo: (() => Promise<void>) | null } | null>(null)
    const [failed, setFailed] = useState(false)
    const own = [...(list?.items ?? [])].filter(profile => profile.scope === 'user')
        .sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived'))
    const nameOf = (profileId: string | null) => list?.items.find(profile => profile.profile_id === profileId)?.name
    const defaultSaved = (profileId: string | null, previous: string | null) => {
        setFailed(false)
        setSaved({ key: Date.now(), undo: () => imageModels.setDefault(previous),
            text: profileId ? t('aiSettings.images.saved', { name: nameOf(profileId) ?? '' }) : t('aiSettings.images.savedFollow') })
    }

    return <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={ImageIcon} title={t('aiSettings.images.title')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.images.hint')}</p>
            </div>
            <div className="flex flex-col gap-2 border-y border-line-faint py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-col gap-0.5 sm:w-56 sm:shrink-0">
                    <span className="font-ui text-body font-semibold text-parchment-50">{t('aiModels.image.label')}</span>
                    <span className="font-ui text-caption text-parchment-400">{t('aiSettings.images.rowHint')}</span>
                </div>
                <ImageModelPicker variant="field" className="min-w-0 flex-1" onSaved={defaultSaved}
                    onNotSaved={() => { setFailed(true); setSaved({ key: Date.now(), text: t('aiSettings.images.notSaved'), undo: null }) }} />
            </div>
            {list && <p role="status" className="max-w-[72ch] font-ui text-caption text-parchment-300">
                {inherited && <>{t('chatImages.visual.inherited', { name: inherited.name })} {t(chatReferenceHint(inherited), { count: inherited.reference_scene_credits ?? 0 })} </>}
                {t('chatImages.visual.pickPersonal')}
            </p>}
        </section>

        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={KeyRound} tone="ember" title={t('aiSettings.images.customTitle')}
                    right={<Button size="sm" onClick={actions.openCreate} disabled={busy} iconLeft={<Icon icon={Plus} size={15} />}>{t('aiSettings.images.add')}</Button>} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.images.customHint')}</p>
            </div>
            {state.error && !editor && <Callout tone="danger" role="alert">{state.error}</Callout>}
            {own.length > 0 ? <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
                {own.map(profile => <ImageProfileCard key={profile.profile_id} profile={profile} disabled={busy}
                    isDefault={profile.profile_id === list?.user_default_profile_id && profile.profile_id === list?.effective_default_profile_id}
                    defaultLabel={t('imageProfiles.card.yourDefault')} makeDefaultLabel={t('imageProfiles.card.useByDefault')}
                    onMakeDefault={() => { const previous = list?.user_default_profile_id ?? null
                        void imageModels.setDefault(profile.profile_id).then(() => defaultSaved(profile.profile_id, previous),
                            () => { setFailed(true); setSaved({ key: Date.now(), text: t('aiSettings.images.notSaved'), undo: null }) }) }}
                    onEdit={() => actions.openEdit(profile)} onArchive={() => actions.requestArchive(profile)} />)}
            </div> : list && <p className="font-ui text-body text-parchment-300">{t('aiSettings.images.none')}</p>}
        </section>

        {editor && <ImageProfileEditor open mode={editor.mode} systemAdmin={false} catalog={state.catalog} draft={editor.draft}
            propsKey={editor.propsKey} propsValid={editor.propsValid} busy={busy} error={state.error}
            onChange={actions.updateDraft} onChooseModel={actions.chooseModel} onPropsValidity={actions.setPropsValid}
            onSave={actions.save} onClose={actions.closeEditor}
            onArchive={editor.profile ? () => actions.requestArchive(editor.profile!) : undefined} />}

        <ConfirmDialog visible={state.confirm !== null} isProcessing={busy} variant="danger"
            title={t('imageProfiles.confirmArchiveTitle')} confirmLabel={t('imageProfiles.archive')} cancelLabel={t('imageProfiles.cancel')}
            message={t('imageProfiles.confirmArchive', { name: state.confirm?.name ?? '' })}
            onCancel={actions.cancelArchive} onConfirm={actions.confirmArchive} />

        <Toast key={saved?.key} open={saved !== null} tone={failed ? 'error' : 'success'} title={saved?.text ?? ''} autoCloseMs={UNDO_MS}
            onClose={() => setSaved(null)}
            action={saved?.undo ? { label: t('aiSettings.rows.undo'), onClick: () => {
                void saved.undo!().then(() => setSaved(null), () => { setFailed(true); setSaved({ key: Date.now(), text: t('aiSettings.rows.undoFailed'), undo: null }) })
            } } : undefined} />
        {state.notice && !saved && <Toast open tone="success" title={state.notice} onClose={actions.clearNotice} autoCloseMs={UNDO_MS} />}
    </div>
}
