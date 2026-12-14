import { Feather } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { showcaseThumbArt } from '@/assets/marketing'
import { DialogueBubble } from '@/ui/components/common/DialogueBubble'
import { Icon } from '@/ui/primitives'
import type { ShowcaseWorld } from './landingContent'

/** Authored lines only. The excerpt stops just before the character reacts. */
export function SampleDialogue({ world, excerpt = false }: { world: ShowcaseWorld; excerpt?: boolean }) {
    const { t } = useTranslation()
    const script = `landing.showcase.worlds.${world.id}`
    const portrait = (
        <span className="relative grid size-8 place-items-center overflow-hidden rounded-full bg-arcane-700 font-display font-semibold text-parchment-50 shadow-ring-arcane @sm:size-9">
            {world.name[0]}
            <img alt="" src={showcaseThumbArt[world.id]} className="absolute inset-0 size-full scale-125 object-cover"
                onError={event => { event.currentTarget.hidden = true }} />
        </span>
    )
    const player = (
        <span className="grid size-8 place-items-center rounded-full bg-ember-500/15 text-ember-300 shadow-ring-ember @sm:size-9">
            <Icon icon={Feather} size={17} />
        </span>
    )

    return (
        <ol className="@container flex flex-col gap-2 font-narrative sm:gap-3 text-base leading-snug text-parchment-50">
            <li>
                <DialogueBubble speaker={world.name} avatar={portrait}>
                    {!excerpt && <p className="mb-2 italic text-parchment-200">{t(`${script}.setting`)}</p>}
                    <p className="@sm:text-roleplay">{t(`${script}.opening`)}</p>
                </DialogueBubble>
            </li>
            <li>
                <DialogueBubble speaker={t('landing.showcase.you')} avatar={player} isUser>
                    <p className="@sm:text-roleplay">{t(`${script}.reply`)}</p>
                </DialogueBubble>
            </li>
            {!excerpt && (
                <li>
                    <DialogueBubble speaker={world.name} avatar={portrait}>
                        <p className="mb-2 italic text-parchment-200">{t(`${script}.action`)}</p>
                        <p className="@sm:text-roleplay">{t(`${script}.answer`)}</p>
                        <p className="mt-2 italic text-parchment-200">{t(`${script}.ending`)}</p>
                    </DialogueBubble>
                </li>
            )}
        </ol>
    )
}
