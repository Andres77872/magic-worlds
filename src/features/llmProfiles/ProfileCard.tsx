/**
 * One app model at a glance: name, main model and provider, status (draft /
 * published version), custom fields and where it is assigned. Everything on
 * the card comes with the list, so a page of cards is one request.
 */
import { useTranslation } from 'react-i18next'
import { Bot, Pencil, Star } from 'lucide-react'
import type { LlmProfileSummary } from '@/shared/types/llmProfile.types'
import { Badge, Button, Card, Icon, IconTile, cx } from '@/ui/primitives'
import type { ProfileUsage } from './llmProfileModel'

interface ProfileCardProps {
    profile: LlmProfileSummary
    usage: ProfileUsage
    disabled?: boolean
    /** This model is the app default for everyone. */
    isAppDefault?: boolean
    /** Offered on published models that are not the default yet. */
    onSetDefault?: () => void
    onOpen: () => void
}

export function ProfileCard({ profile, usage, disabled = false, isAppDefault = false, onSetDefault, onOpen }: ProfileCardProps) {
    const { t } = useTranslation()
    const helpers = profile.helper_roles ?? []
    const props = profile.provider_option_count ?? 0
    const used = [...(usage.isDefault ? [t('llmProfiles.card.defaultUse')] : []), ...usage.features.map(feature => t(`llmProfiles.features.${feature}`))]

    return <Card className={cx('flex min-w-0 flex-col gap-4 p-5', profile.status === 'archived' && 'opacity-70')}>
        <div className="flex min-w-0 items-start gap-3">
            <IconTile icon={Bot} tone="arcane" size="sm" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3 className="break-words font-display text-h3 font-semibold leading-tight text-parchment-50">{profile.name}</h3>
                <p className="font-ui text-caption text-parchment-300">{t('llmProfiles.card.platformKey')}</p>
            </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
            {isAppDefault && <Badge tone="ember" icon={<Icon icon={Star} size={12} />}>{t('llmProfiles.card.defaultForEveryone')}</Badge>}
            {profile.status === 'archived' ? <Badge tone="neutral">{t('llmProfiles.status.archived')}</Badge>
                : profile.status === 'draft' ? <Badge tone="warning">{t('llmProfiles.status.draft')}</Badge>
                    : <Badge tone="live">{profile.revision_number ? t('llmProfiles.card.publishedVersion', { n: profile.revision_number }) : t('llmProfiles.card.published')}</Badge>}
            {profile.draft_ahead && profile.status !== 'draft' && <Badge tone="warning">{t('llmProfiles.card.unpublishedChanges')}</Badge>}
            {props > 0 && <Badge tone="neutral">{t('llmProfiles.card.customProps', { n: props })}</Badge>}
        </div>

        <dl className="flex flex-col gap-2 font-ui text-label">
            <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption text-parchment-400">{t('llmProfiles.roles.primary')}</dt>
                <dd className="min-w-0 text-parchment-100">
                    {profile.main_model ? <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span className="break-words font-semibold">{profile.main_model}</span>
                        {profile.provider_target_key && <span className="break-all font-mono text-meta text-parchment-400">{profile.provider_target_key}</span>}
                    </span> : <span className="text-parchment-400">—</span>}
                </dd>
                {helpers.length > 0 && <dd className="text-caption text-parchment-300">
                    {t('llmProfiles.card.separateModels', { roles: helpers.map(role => t(`llmProfiles.roleWhen.${role}`)).join(', ') })}
                </dd>}
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption text-parchment-400">{t('llmProfiles.card.usedFor')}</dt>
                <dd className={cx('break-words', used.length ? 'text-parchment-100' : 'text-parchment-400')}>
                    {used.length ? used.join(' · ') : t('llmProfiles.card.notAssigned')}
                </dd>
            </div>
        </dl>

        {profile.description && <p className="line-clamp-3 font-ui text-body text-parchment-200">{profile.description}</p>}

        <div className="mt-auto flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" disabled={disabled} onClick={onOpen} iconLeft={<Icon icon={Pencil} size={14} />}>{t('llmProfiles.edit')}</Button>
            {onSetDefault && !isAppDefault && profile.status === 'active' && <Button variant="ghost" size="sm" disabled={disabled} onClick={onSetDefault}
                iconLeft={<Icon icon={Star} size={14} />}>{t('llmProfiles.card.setDefault')}</Button>}
        </div>
    </Card>
}
