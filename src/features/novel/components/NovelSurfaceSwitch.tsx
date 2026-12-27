import { useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { FilePenLine, ListChecks, PanelsTopLeft } from 'lucide-react'
import { Icon } from '@/ui/primitives'

export type NovelSurface = 'write' | 'plan' | 'review'

export function NovelSurfaceSwitch({
    value,
    onChange,
    review,
    reviewCount = 0,
}: {
    value: NovelSurface
    onChange: (next: NovelSurface) => void
    review: boolean
    reviewCount?: number
}) {
    const { t } = useTranslation()
    const refs = useRef<Array<HTMLButtonElement | null>>([])
    const options: NovelSurface[] = review ? ['write', 'plan', 'review'] : ['write', 'plan']
    function change(event: KeyboardEvent, n: number) {
        const step = ['ArrowRight', 'ArrowDown'].includes(event.key)
            ? 1
            : ['ArrowLeft', 'ArrowUp'].includes(event.key)
              ? -1
              : 0
        if (!step && !['Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const to =
            event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? options.length - 1
                  : (n + step + options.length) % options.length
        onChange(options[to])
        refs.current[to]?.focus()
    }
    return (
        <div
            role="radiogroup"
            className="book-modes"
            aria-label={t('novelEditor.surfaces.label')}
            data-testid="novel-surface-switch"
        >
            {options.map((mode, i) => {
                const count = mode === 'review' ? reviewCount : 0
                const label = t('novelEditor.surfaces.' + mode)
                return (
                    <button
                        key={mode}
                        type="button"
                        role="radio"
                        ref={(el) => {
                            refs.current[i] = el
                        }}
                        aria-checked={mode === value}
                        aria-label={count ? t('novelEditor.surfaces.reviewCount', { count }) : label}
                        title={label}
                        tabIndex={value === mode ? 0 : -1}
                        onKeyDown={(e) => change(e, i)}
                        onClick={() => onChange(mode)}
                    >
                        <Icon
                            icon={mode === 'write' ? FilePenLine : mode === 'plan' ? PanelsTopLeft : ListChecks}
                            size={16}
                        />
                        <span>{label}</span>
                        {count > 0 && <span className="text-caption tabular-nums text-ember-300">{count}</span>}
                    </button>
                )
            })}
        </div>
    )
}
