/** A signed-out deep link stays on its own URL so signing in opens the requested page. */
import type { ReactNode } from 'react'
import { ArrowLeft, LogIn, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { docsArt } from '@/assets/marketing'
import type { GuestGateKind } from '@/app/router/pageAccess'
import { Button, Eyebrow, Icon, Illustration } from '@/ui/primitives'

const GATE_ART: Record<GuestGateKind, string> = {
    library: docsArt.library,
    play: docsArt.play,
    media: docsArt.media,
    notifications: docsArt['best-practices'],
    community: docsArt.cards,
}

export interface GuestGateProps {
    kind: GuestGateKind
    /** The page's own name (its nav label), shown as the eyebrow. */
    eyebrow: string
    onSignUp: () => void
    onSignIn: () => void
    /** Back to the public front door. */
    onExplore?: () => void
    /** A page-specific way to keep browsing signed out (e.g. its public view). */
    extraAction?: ReactNode
}

export function GuestGate({ kind, eyebrow, onSignUp, onSignIn, onExplore, extraAction }: GuestGateProps) {
    const { t } = useTranslation()
    return (
        <div className="relative w-full" data-testid="guest-gate">
            <div className="mx-auto flex min-h-[70vh] w-full max-w-[760px] flex-col items-center justify-center gap-8 px-5 py-12 text-center sm:py-16">
                <Illustration
                    src={GATE_ART[kind]}
                    alt={t(`guestGate.${kind}.imageAlt`)}
                    aspect="aspect-[3/1]"
                    ring="ember"
                    vignette
                    eager
                    className="w-full"
                />

                <div className="flex flex-col items-center gap-3">
                    <Eyebrow tone="ember">{eyebrow}</Eyebrow>
                    <h1 className="m-0 font-display text-h1 font-semibold leading-[1.05] text-parchment-50">
                        {t(`guestGate.${kind}.title`)}
                    </h1>
                    <p className="m-0 max-w-[52ch] font-narrative text-[17px] leading-relaxed text-parchment-300">
                        {t(`guestGate.${kind}.body`)}
                    </p>
                </div>

                <p className="font-ui text-label text-fg-muted">{t('guestGate.notice')}</p>
                <div className="flex flex-col items-center gap-4">
                    <div className="flex flex-wrap items-center justify-center gap-3">
                        <Button size="lg" iconLeft={<Icon icon={LogIn} size={18} />} onClick={onSignIn}>
                            {t('guestGate.signIn')}
                        </Button>
                        <Button variant="secondary" size="lg" iconLeft={<Icon icon={UserPlus} size={18} />} onClick={onSignUp}>
                            {t('guestGate.signUp')}
                        </Button>
                    </div>
                    {(extraAction || onExplore) && (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            {extraAction}
                            {onExplore && (
                                <Button variant="ghost" size="sm" iconLeft={<Icon icon={ArrowLeft} size={15} />} onClick={onExplore}>
                                    {t('guestGate.explore')}
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
