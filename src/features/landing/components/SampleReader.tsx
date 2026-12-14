import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { showcaseArt } from '@/assets/marketing'
import { LanguageSwitch } from '@/ui/components/LanguageSwitch'
import { Button, Eyebrow, Icon, Modal } from '@/ui/primitives'
import { SampleDialogue } from './SampleDialogue'
import { hasScript, type ShowcaseWorld } from './landingContent'

interface SampleReaderProps {
    world: ShowcaseWorld
    onClose: () => void
    onBrowse: () => void
    onCreate: () => void
    returnToInvitation?: boolean
}

/** Public, authored dialogue. No session, text input, provider or saved card. */
export function SampleReader({ world, onClose, onBrowse, onCreate, returnToInvitation }: SampleReaderProps) {
    const { t } = useTranslation()
    const key = `landing.showcase.worlds.${world.id}`
    const invitation = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (returnToInvitation) invitation.current?.focus()
    }, [returnToInvitation])

    if (!hasScript(t, world)) {
        return (
            <Modal open onClose={onClose} title={world.name} initialFocus="panel">
                <p role="status" className="text-fg-muted">{t('landing.showcase.unavailable')}</p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <LanguageSwitch />
                    <Button className="max-w-full whitespace-normal!" onClick={onBrowse}>{t('landing.showcase.another')}</Button>
                </div>
            </Modal>
        )
    }
    return (
        <Modal open onClose={onClose} title={world.name} size="lg" initialFocus="panel" className="[overflow-wrap:anywhere]">
            <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between gap-4">
                    <Eyebrow tone="arcane">{t('landing.showcase.sample')} · {t(`${key}.genre`)}</Eyebrow>
                    <LanguageSwitch />
                </div>
                <div className="relative grid overflow-hidden rounded-lg bg-ink-800">
                    <img src={showcaseArt[world.id]} alt="" className="col-start-1 row-start-1 h-44 w-full object-cover object-[50%_19%]"
                        onError={event => { event.currentTarget.hidden = true }} />
                    <div className="absolute inset-0 bg-linear-to-t from-ink-900 to-transparent to-60%" />
                    <p className="relative col-start-1 row-start-1 self-end px-4 py-3 font-display text-xl font-semibold text-parchment-50">{world.world}</p>
                </div>
                <SampleDialogue world={world} />
                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-3">
                    <span className="text-label text-fg-subtle">{t('landing.showcase.end')}</span>
                    <Button variant="secondary" className="max-w-full whitespace-normal!" onClick={onBrowse} iconRight={<Icon icon={ArrowRight} size={16} />}>
                        {t('landing.showcase.another')}
                    </Button>
                </div>
                <div className="text-center">
                    <p className="mb-3 text-sm text-fg-muted">{t('landing.showcase.invitation')}</p>
                    <Button ref={invitation} onClick={onCreate} className="max-w-full whitespace-normal!">{t('landing.showcase.create')}</Button>
                </div>
            </div>
        </Modal>
    )
}
