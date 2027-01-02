import { FISH_MODELS } from '@/shared/voice/speechAdapters'
import { useTranslation } from 'react-i18next'
import type { AdminCatalogVoice } from '@/shared'
import { Badge, Button } from '@/ui/primitives'
import { VoiceProviderTag } from '@/features/voices/components/VoiceProviderTag'
import { ACCEPTANCE_MODELS } from '../../constants'
import { formatNumber } from '../../format'
import { useVoiceConsole } from '../shell/VoiceConsoleContext'

interface CatalogTableProps {
    voices: readonly AdminCatalogVoice[]
    onManage: (voiceKey: string) => void
}

const STATUS_TONE: Record<AdminCatalogVoice['status'], 'live' | 'neutral' | 'warning' | 'danger'> = {
    draft: 'neutral',
    active: 'live',
    hidden: 'neutral',
    deprecating: 'warning',
    removed: 'danger',
    blocked: 'danger',
    failed: 'danger',
}

const cell = 'border-b border-line-faint py-2.5 pr-3 align-top'

/** The catalog list (05 §8.3): every column is text; badges never carry meaning by colour alone. */
export function CatalogTable({ voices, onManage }: CatalogTableProps) {
    const { t } = useTranslation()
    const { locale, languageName } = useVoiceConsole()
    const published = voices.filter(voice => voice.status === 'active' && voice.visibility === 'public')
    const remaining = new Map<string, number>()
    for (const voice of voices) {
        if (voice.status === 'active' && voice.visibility === 'public') continue
        const label = voice.status === 'active' ? t(`admin.voices.visibility.${voice.visibility}`) : t(`admin.voices.status.${voice.status}`)
        remaining.set(label, (remaining.get(label) ?? 0) + 1)
    }

    const languageLines = (voice: AdminCatalogVoice) => {
        const languages = [...new Set([...voice.languages.map((entry) => entry.language), ...voice.acceptance.map((row) => row.language)])].sort()
        return languages.map((language) => {
            const models = voice.provider === 'fish_audio' ? FISH_MODELS : ACCEPTANCE_MODELS
            const accepted = models.filter((modelId) =>
                voice.acceptance.some((row) => row.model_id === modelId && row.language === language && row.verdict === 'pass'),
            )
            return accepted.length > 0
                ? t('admin.voices.catalog.acceptedModels', {
                      language: languageName(language),
                      models: accepted.map((modelId) => t(`admin.voices.models.short.${modelId}`)).join(', '),
                  })
                : t('admin.voices.catalog.notAccepted', { language: languageName(language) })
        })
    }

    return (
        <div className="overflow-x-auto">
            <p className="mb-1 font-ui text-sm text-parchment-100">
                {t('admin.voices.catalog.loadedSummary', {
                    public: formatNumber(published.length, locale),
                    calls: formatNumber(published.filter(voice => voice.call_eligible).length, locale),
                })}
                {Array.from(remaining, ([label, count]) => <span key={label}> · {label} {formatNumber(count, locale)}</span>)}
            </p>
            <p className="mb-4 text-sm text-fg-muted">{t('admin.voices.catalog.approvalHelp')}</p>
            <table className="w-full border-collapse font-ui text-sm">
                <caption className="sr-only">{t('admin.voices.catalog.columns.caption')}</caption>
                <thead>
                    <tr className="text-left text-[11px] uppercase tracking-[0.08em] text-parchment-400">
                        {(['voice', 'status', 'languages', 'references', 'actions'] as const).map((column) => (
                            <th key={column} scope="col" className="border-b border-line-faint pb-2 pr-3 font-semibold">
                                {t(`admin.voices.catalog.columns.${column}`)}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {voices.map((voice) => (
                        <tr key={voice.voice_key}>
                            <th scope="row" className={`${cell} text-left font-normal`}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-parchment-50">{voice.display_name}</span>
                                    <VoiceProviderTag provider={voice.provider} />
                                </div>
                            </th>
                            <td className={cell}>
                                <span className="flex flex-wrap gap-1">
                                    <Badge tone={STATUS_TONE[voice.status]}>{t(`admin.voices.status.${voice.status}`)}</Badge>
                                    <Badge tone={voice.visibility === 'admin' ? 'neutral' : 'ember'}>{t(`admin.voices.visibility.${voice.visibility}`)}</Badge>
                                    {voice.status === 'active' && voice.call_eligible && <Badge tone="neutral">{t('admin.voices.catalog.columns.callEligible')}</Badge>}
                                </span>
                            </td>
                            <td className={`${cell} text-parchment-200`}>
                                <ul className="flex flex-col gap-0.5">
                                    {languageLines(voice).map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                            </td>
                            <td className={`${cell} tabular-nums text-parchment-200`}>{formatNumber(voice.reference_count, locale)}</td>
                            <td className={cell}>
                                <Button variant="secondary" size="xs" onClick={() => onManage(voice.voice_key)} aria-label={t('admin.voices.catalog.manage', { name: voice.display_name })}>
                                    {t('admin.voices.catalog.manageShort')}
                                </Button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
