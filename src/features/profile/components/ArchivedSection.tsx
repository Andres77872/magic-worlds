/**
 * The profile's Archived section: everything the person archived, by kind.
 * Archiving takes a thing out of the menus; here it is restored or deleted.
 *
 *     <ArchivedSection>
 *         <ArchivedWorkspaces />
 *     </ArchivedSection>
 *
 * Each child is one kind's list, with its own heading and its own empty state.
 * Without children the section says nothing is archived.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive } from 'lucide-react'
import { SectionHeader } from '@/ui/primitives'

export function ArchivedSection({ children }: { children?: ReactNode }) {
    const { t } = useTranslation()
    return (
        <section className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
                <SectionHeader icon={Archive} title={t('profile.archived.title')} />
                <p className="font-ui text-sm text-fg-muted">{t('profile.archived.intro')}</p>
            </div>
            {children ?? <p className="font-ui text-sm text-fg-muted">{t('profile.archived.empty')}</p>}
        </section>
    )
}
