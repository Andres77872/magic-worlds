import { useFeatureFlags } from '@/shared/hooks/useFeatureFlags'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { useTranslation } from 'react-i18next'
import { ChevronRight, PanelLeft, ScrollText, UsersRound } from 'lucide-react'
import { Avatar, Badge, Button, cx, Icon, IconButton } from '@/ui/primitives'
import { ModeBadge } from '../../../ui/components/common/ModeBadge'
import type { PlayMode } from '@/shared/modes'
import { AdventureCastVoiceStrip } from './voice/AdventureCastVoiceStrip'
import { ChatVoiceIndicator } from './voice/ChatVoiceIndicator'

interface InteractionTopBarProps {
    title: string
    /** Only single-character chats have one portrait for the whole conversation. */
    character?: { name: string; image_url?: string | null }
    mode: PlayMode
    onToggleLeft: () => void
    leftOpen: boolean
    /** Right (log) toggle — adventure only. Omit for character chat. */
    onToggleRight?: () => void
    rightOpen?: boolean
    dockAt?: 'lg' | 'xl'
}

/**
 * Slim mobile top bar (`lg:hidden`) for the interaction / character-chat screens.
 * Holds the drawer toggles + the session title, so the side panels no longer need
 * floating buttons that overlap their own headers. Desktop keeps the static
 * multi-column layout with no top bar (the back button lives in the left panel).
 *
 * Both modes add the D36 voice strip under the bar (R1-FE-04, 05 §7.8, AC-C6),
 * hidden where the side panels dock: `ChatVoiceIndicator` for character chats,
 * `AdventureCastVoiceStrip` (the side panel's cast block) for adventures. Both
 * render nothing when there is no voice change to show, so those sessions get just the bar.
 */
export function InteractionTopBar({
    title,
    character,
    mode,
    onToggleLeft,
    leftOpen,
    onToggleRight,
    rightOpen = false,
    dockAt = 'lg',
}: InteractionTopBarProps) {
    useFeatureFlags()
    const { t } = useTranslation()
    const docked = dockAt === 'xl' ? 'xl:hidden' : 'lg:hidden'
    const bar = cx('flex min-h-12 shrink-0 items-center gap-2 border-b border-line bg-ink-900/80 px-2 backdrop-blur-md', docked)
    const header = mode === 'chat' ? (
        <header className={bar}>
            <Button
                variant="ghost"
                size="sm"
                full
                aria-expanded={leftOpen}
                aria-haspopup="dialog"
                onClick={onToggleLeft}
                className="min-h-11 min-w-0 gap-3! px-2! py-1!"
            >
                <span aria-hidden className="inline-flex shrink-0 text-arcane-300">
                    {character
                        ? <Avatar name={character.name} src={character.image_url} size={30} ring="arcane" className="[&>img]:object-[50%_20%]" />
                        : <Icon icon={UsersRound} size={21} />}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="min-w-0 truncate font-display text-xl font-semibold text-parchment-50">{title}</span>
                    <Badge tone="arcane" className="shrink-0">{t('interaction.topBar.aiChat')}</Badge>
                </span>
                <span className="max-sm:sr-only">{t('interaction.topBar.characterDetails')}</span>
                <Icon icon={ChevronRight} size={17} />
            </Button>
        </header>
    ) : (
        <header className={bar}>
            <IconButton
                label={t('interaction.topBar.adventureDetails')}
                size="sm"
                tone={leftOpen ? 'active' : 'default'}
                onClick={onToggleLeft}
                aria-expanded={leftOpen}
            >
                <Icon icon={PanelLeft} />
            </IconButton>

            <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
                <span className="min-w-0 truncate font-display text-body font-semibold text-parchment-50">{title}</span>
                <ModeBadge mode={mode} compact className="shrink-0" />
            </div>

            {onToggleRight ? (
                <IconButton
                    label={t('interaction.topBar.adventureLog')}
                    size="sm"
                    tone={rightOpen ? 'active' : 'default'}
                    onClick={onToggleRight}
                    aria-expanded={rightOpen}
                >
                    <ScrollText size={18} strokeWidth={1.75} />
                </IconButton>
            ) : (
                <span className="h-8 w-8 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11" aria-hidden />
            )}
        </header>
    )
    return (
        <>
            {header}
            {isVoicesFeatureEnabled() && (mode === 'chat'
                ? <ChatVoiceIndicator variant="bar" className={docked} />
                : <AdventureCastVoiceStrip className={docked} />)}
        </>
    )
}
