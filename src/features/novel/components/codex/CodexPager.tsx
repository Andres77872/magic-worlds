import { ChevronsLeft, ChevronsRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Icon, IconButton } from '@/ui/primitives'

// Keep the number of interactive DOM rows bounded while an author types.
// Filtering, mention matching and keyboard traversal use the entire collection.
export const CODEX_PAGE_SIZE = 40

interface Props {
    first: number
    total: number
    onChange: (first: number) => void
    preserveFocus?: boolean
}

export function CodexPager({ first, total, onChange, preserveFocus }: Props) {
    const { t } = useTranslation()
    if (total <= CODEX_PAGE_SIZE) return null
    const last = Math.floor((total - 1) / CODEX_PAGE_SIZE) * CODEX_PAGE_SIZE
    return (
        <div className="flex items-center justify-between gap-0.5" onMouseDown={preserveFocus ? event => event.preventDefault() : undefined}>
            <IconButton size="sm" label={t('novelEditor.codex.firstPage')} disabled={!first} onClick={() => onChange(0)}>
                <Icon icon={ChevronsLeft} size={15} />
            </IconButton>
            <IconButton size="sm" label={t('novelEditor.codex.previousPage')} disabled={!first} onClick={() => onChange(first - CODEX_PAGE_SIZE)}>
                <Icon icon={ChevronLeft} size={15} />
            </IconButton>
            <span role="status" className="text-center text-caption tabular-nums text-fg-muted">
                {t('novelEditor.codex.range', { start: first + 1, end: Math.min(first + CODEX_PAGE_SIZE, total), total })}
            </span>
            <IconButton size="sm" label={t('novelEditor.codex.nextPage')} disabled={first === last} onClick={() => onChange(first + CODEX_PAGE_SIZE)}>
                <Icon icon={ChevronRight} size={15} />
            </IconButton>
            <IconButton size="sm" label={t('novelEditor.codex.lastPage')} disabled={first === last} onClick={() => onChange(last)}>
                <Icon icon={ChevronsRight} size={15} />
            </IconButton>
        </div>
    )
}
