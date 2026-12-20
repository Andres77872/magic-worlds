/**
 * The Voice tab of AI settings: the caller's saved voices (how many, and the
 * way to Voice Studio, where they are made) and the music model new theme
 * songs are composed with.
 *
 * A voice itself is chosen where it is used (on a character, for a narrator,
 * before a call), so this tab holds no voice picker. Saved voices are copies:
 * a character keeps the settings it was given, and the tab says so.
 *
 * It reads what the rest of the app already holds: the saved voices from the
 * shared voice data (`useVoiceContext`, one read for every screen that shows
 * voices) and the music models from their shared list. The music model saves
 * as it is picked, with a way back, like the other tabs.
 */
import { useTranslation } from 'react-i18next'
import { ArrowRight, AudioLines, Music2 } from 'lucide-react'
import { pageHash } from '@/features/gallery/galleryLinks'
import { MusicModelPicker } from '@/features/musicModels/MusicModelPicker'
import { isVoicesFeatureEnabled } from '@/shared/featureFlags'
import { useVoiceContext } from '@/shared/voice/voiceStore'
import { Button, ButtonLink, Icon, SectionHeader } from '@/ui/primitives'

export function VoiceTab() {
    const { t } = useTranslation()
    const voicesEnabled = isVoicesFeatureEnabled()
    const voices = useVoiceContext({ enabled: voicesEnabled })
    // The caller's own saved voices; the ones the app recommends to everyone are not theirs to count.
    const own = voices.saved.filter(voice => !voice.is_global)
    const loading = voicesEnabled && voices.context === null && !voices.failed

    return <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={AudioLines} title={t('aiSettings.voice.title')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.voice.hint')}</p>
            </div>
            <div className="flex flex-col gap-2 border-y border-line-faint py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="ai-settings-saved-voices">
                <div className="flex min-w-0 flex-col gap-0.5 sm:w-56 sm:shrink-0">
                    <span className="font-ui text-body font-semibold text-parchment-50">{t('aiSettings.voice.saved.label')}</span>
                    <span className="font-ui text-caption text-parchment-400">{t('aiSettings.voice.saved.rowHint')}</span>
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    {!voicesEnabled ? (
                        <p className="font-ui text-body text-parchment-300">{t('aiSettings.voice.saved.off')}</p>
                    ) : loading ? (
                        <p role="status" className="font-ui text-body text-parchment-300">
                            <span className="sr-only">{t('aiSettings.voice.saved.loading')}</span>
                            <span aria-hidden="true" className="block h-4 w-36 rounded-sm bg-ink-600" />
                        </p>
                    ) : voices.context === null ? (
                        <p role="alert" className="flex flex-wrap items-center gap-2 font-ui text-body text-parchment-300">
                            {t('aiSettings.voice.saved.failed')}
                            <Button variant="ghost" size="xs" onClick={voices.reload}>{t('aiModels.retry')}</Button>
                        </p>
                    ) : (
                        <p className="font-ui text-body text-parchment-50" data-testid="ai-settings-saved-voices-count">
                            {own.length > 0 ? t('aiSettings.voice.saved.count', { count: own.length }) : t('aiSettings.voice.saved.none')}
                        </p>
                    )}
                    {voicesEnabled && (
                        <ButtonLink variant="secondary" size="sm" href={`${pageHash('voice-studio')}?view=saved`} iconRight={<Icon icon={ArrowRight} size={15} />}>
                            {t('aiSettings.voice.saved.open')}
                        </ButtonLink>
                    )}
                </div>
            </div>
            {voicesEnabled && <p className="max-w-[72ch] font-ui text-caption text-parchment-400">{t('aiSettings.voice.saved.copies')}</p>}
        </section>

        <section className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
                <SectionHeader icon={Music2} title={t('aiSettings.voice.music.title')} />
                <p className="max-w-[72ch] font-ui text-label text-parchment-300">{t('aiSettings.voice.music.hint')}</p>
            </div>
            <div className="flex flex-col gap-2 border-y border-line-faint py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-col gap-0.5 sm:w-56 sm:shrink-0">
                    <span className="font-ui text-body font-semibold text-parchment-50">{t('aiModels.music.label')}</span>
                    <span className="font-ui text-caption text-parchment-400">{t('aiSettings.voice.music.rowHint')}</span>
                </div>
                <MusicModelPicker variant="field" className="min-w-0 sm:flex-1" savedNotice />
            </div>
        </section>
    </div>
}
