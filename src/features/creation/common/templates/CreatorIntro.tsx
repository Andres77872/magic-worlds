/**
 * CreatorIntro — the page shown before the creator form in create mode: the
 * same bar as the creator, over the entry (`CreatorEntry`) centred in the page.
 * The copilot's launcher sits in the bar, so AI-first creation works from here.
 */
import type { ReactNode, Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { WorkspaceBar } from '../components/WorkspaceBar'

export interface CreatorIntroProps {
    /** «New character», «New world»… */
    title: string
    onBack: () => void
    /** The entry. */
    children: ReactNode
    /** Where the copilot's launcher is drawn, first among the actions. */
    assistantRef?: Ref<HTMLDivElement>
    /** Other actions of the bar (Chara Studio). */
    actions?: ReactNode
    overlay?: ReactNode
    /** Workspace R1: where a new card will be saved (a `CreationDestination`). */
    destination?: ReactNode
}

export function CreatorIntro({ title, onBack, children, assistantRef, actions, overlay, destination }: CreatorIntroProps) {
    const { t } = useTranslation()
    return (
        <section className="flex min-w-0 flex-1 flex-col bg-ink-800 font-ui text-parchment-50 lg:min-h-0">
            {/* Back says no more than «Back»: the creator returns where it was opened from, not always to the library. */}
            <WorkspaceBar
                backText={t('creatorAids.bar.back')}
                backLabel={t('creatorAids.bar.back')}
                onBack={onBack}
                title={title}
                status={destination}
                actions={(assistantRef || actions) && <>
                    {assistantRef && <div ref={assistantRef} className="contents" />}
                    {actions}
                </>}
            />
            {/* Centred while it fits; a taller entry scrolls from its top. */}
            <div className="flex min-w-0 flex-1 flex-col px-4 py-8 sm:px-6 lg:min-h-0 lg:overflow-y-auto">
                <div className="mx-auto my-auto w-full max-w-[640px]">{children}</div>
            </div>
            {overlay}
        </section>
    )
}
