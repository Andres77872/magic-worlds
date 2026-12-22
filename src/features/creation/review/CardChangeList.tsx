/** A card's changes side by side, with the names its creator gives each place. */
import { useTranslation } from 'react-i18next'
import { ChangeComparison, ChangedValue } from '@/ui/components/common/ChangeComparison'
import { cardChangeRows, type CardChange } from './cardChangeRows'
import type { LabelledCard } from './cardLabels'

interface CardChangeListProps {
    kind: LabelledCard
    changes: readonly CardChange[]
    /** The card does not exist yet: there is nothing to compare with. */
    created?: boolean
}

export function CardChangeList({ kind, changes, created = false }: CardChangeListProps) {
    const { t } = useTranslation()
    return (
        <ChangeComparison
            changes={cardChangeRows(kind, changes, t, created).map((row, index) => ({
                id: `${index}`,
                label: row.label,
                detail: row.about && <p className="mt-0.5 font-ui text-caption text-parchment-300 wrap-anywhere">{row.about}</p>,
                ...('before' in row
                    ? { before: <ChangedValue value={row.before} empty={row.missing === 'absent' ? t('copilot.changes.absent') : undefined} /> }
                    : {}),
                after: <ChangedValue value={row.after} empty={row.missing === 'removed' ? t('copilot.changes.removed') : undefined} />,
            }))}
        />
    )
}
