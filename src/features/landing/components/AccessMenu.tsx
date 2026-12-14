/** Standalone creation choices in a writable empty workspace. */
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Eyebrow, Icon, IconTile, cx } from '@/ui/primitives'
import { CREATE_ACTIONS, isCreateActionEnabled, type CreateAction } from './landingContent'

export interface AccessMenuProps {
    eyebrow?: string
    title?: string
    onAction: (key: CreateAction['key']) => void
}

export function AccessMenu({
    eyebrow,
    title,
    onAction,
}: AccessMenuProps) {
    const { t } = useTranslation()
    return (
        <section className="w-full px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-12">
            <div className="mx-auto max-w-[1160px]">
                <div className="flex flex-col gap-2">
                    <Eyebrow tone="ember">{eyebrow ?? t('landing.access.defaultEyebrow')}</Eyebrow>
                    <h2 className="font-display text-h3 font-semibold text-parchment-50">{title ?? t('landing.access.defaultTitle')}</h2>
                </div>
                <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {CREATE_ACTIONS.filter(isCreateActionEnabled).map((action) => (
                        <button
                            key={action.key}
                            type="button"
                            aria-label={t(action.titleKey)}
                            onClick={() => onAction(action.key)}
                            className="group lift relative flex cursor-pointer flex-col items-start overflow-hidden rounded-xl border border-line bg-surface-raised p-5 text-left shadow-sm sm:p-7"
                        >
                            <span
                                aria-hidden
                                className={cx(
                                    'pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent to-transparent',
                                    action.tone === 'arcane' ? 'via-arcane-500/40' : 'via-ember-500/40',
                                )}
                            />
                            <IconTile icon={action.icon} tone={action.tone} glow className="mb-5" />
                            <span className="block font-ui text-lg font-semibold tracking-[-0.01em] text-parchment-50">
                                {t(action.titleKey)}
                            </span>
                            <span className="mt-2 block font-narrative text-base leading-relaxed text-fg-muted">
                                {t(action.descKey)}
                            </span>
                            <span className="mt-auto inline-flex items-center pt-4 gap-1.5 font-ui text-sm font-semibold text-ember-400">
                                {t('landing.access.begin')}
                                <Icon
                                    icon={ArrowRight}
                                    size={15}
                                    className="transition-transform group-hover:translate-x-0.5"
                                />
                            </span>
                        </button>
                    ))}
                </div>
            </div>
        </section>
    )
}
