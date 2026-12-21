/**
 * CreatorEntry — the first screen of a creator, with three ways in: have the
 * card written from one sentence, start blank, or start from a template.
 * Blank and template both open the creator's essential view.
 */
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { CardActionMenu, type CardMenuAnchor } from '@/ui/components'
import { Button, Icon, cx } from '@/ui/primitives'
import type { CardTemplate } from '../engine'

export interface CreatorEntryProps {
    /** The question the entry asks («Who are they?»). */
    heading: string
    subheading: string
    /** The "write it from a sentence" path. */
    generator: ReactNode
    /** Start with the standard fields and nothing filled in. */
    onBlank: () => void
    /** Says what the blank form asks for. */
    blankHint: string
    templates: CardTemplate[]
    onPick: (template: CardTemplate) => void
}

const HINT = 'm-0 mt-2 font-ui text-caption leading-snug text-parchment-300'

export function CreatorEntry({ heading, subheading, generator, onBlank, blankHint, templates, onPick }: CreatorEntryProps) {
    const { t } = useTranslation()
    const menuId = useId()
    const templateButton = useRef<HTMLButtonElement>(null)
    const [anchor, setAnchor] = useState<CardMenuAnchor | null>(null)

    const toggleTemplates = () => {
        if (anchor) {
            setAnchor(null)
            return
        }
        const rect = templateButton.current?.getBoundingClientRect()
        if (rect) setAnchor({ top: rect.bottom + 8, left: rect.left })
    }

    return (
        <div className="flex w-full flex-col">
            <h2 className="m-0 font-display text-h2 font-semibold leading-tight text-parchment-50">{heading}</h2>
            <p className="m-0 mb-3.5 mt-1.5 font-ui text-body text-parchment-300">{subheading}</p>

            {generator}
            <p className={HINT}>{t('creation.common.entry.savedNote')}</p>

            <div className="my-6 flex items-center gap-3.5 font-ui text-eyebrow font-semibold uppercase text-parchment-400" aria-hidden="true">
                <span className="h-px flex-1 bg-line-faint" />
                {t('creation.common.entry.or')}
                <span className="h-px flex-1 bg-line-faint" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <Button variant="secondary" size="sm" className="min-h-11" onClick={onBlank}>
                        {t('creation.common.entry.blank')}
                    </Button>
                    <p className={HINT}>{blankHint}</p>
                </div>
                <div>
                    <Button
                        ref={templateButton}
                        id={`${menuId}-trigger`}
                        variant="secondary"
                        size="sm"
                        className="min-h-11"
                        aria-haspopup="menu"
                        aria-expanded={Boolean(anchor)}
                        aria-controls={`${menuId}-menu`}
                        onClick={toggleTemplates}
                        iconRight={<Icon icon={ChevronDown} size={14} className={cx('transition-transform', anchor && 'rotate-180')} />}
                    >
                        {t('creation.common.entry.template')}
                    </Button>
                    <p className={HINT}>{t('creation.common.entry.templateHint')}</p>
                    <CardActionMenu
                        open={Boolean(anchor)}
                        anchor={anchor}
                        menuId={`${menuId}-menu`}
                        labelledBy={`${menuId}-trigger`}
                        excludeRefs={[templateButton as RefObject<HTMLElement>]}
                        returnFocusRef={templateButton as RefObject<HTMLElement>}
                        onClose={() => setAnchor(null)}
                        options={templates.map((template) => ({
                            type: 'custom' as const,
                            label: template.nameKey ? t(template.nameKey) : template.name,
                            description: template.taglineKey ? t(template.taglineKey) : template.tagline,
                            onClick: () => onPick(template),
                        }))}
                    />
                </div>
            </div>
        </div>
    )
}
