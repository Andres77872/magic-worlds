import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { bounds } from '@/features/llmProfiles/builtinParameters'
import { Button, controlBaseClass, cx } from '@/ui/primitives'

export interface WritingBudget {
    tokens: number
    save: (tokens: number) => Promise<'saved' | 'changed' | 'failed'>
}

const { min, max } = bounds('max_input_tokens')

export function CodexWritingBudget({ budget, disabled }: { budget: WritingBudget; disabled: boolean }) {
    const { t } = useTranslation()
    const [draft, setDraft] = useState<string | null>(null)
    const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'changed' | 'failed'>('idle')
    const value = draft ?? String(budget.tokens)
    const tokens = Number(value)
    const valid = Number.isSafeInteger(tokens) && tokens >= min && tokens <= max
    const locked = disabled || status === 'saving'
    const save = async () => {
        if (!valid || locked || tokens === budget.tokens) return
        setStatus('saving')
        try {
            const result = await budget.save(tokens)
            if (result === 'saved') setDraft(null)
            setStatus(result)
        } catch {
            setStatus('failed')
        }
    }

    return (
        <details className="text-caption text-fg-muted">
            <summary className="cursor-pointer text-arcane-300">
                {t('novelEditor.codex.budget.summary', { tokens: budget.tokens })}
            </summary>
            <form className="mt-2 space-y-2" onSubmit={event => { event.preventDefault(); void save() }}>
                <p>{t('novelEditor.codex.budget.help')}</p>
                <label className="block">
                    {t('novelEditor.codex.budget.label')}
                    <input className={cx(controlBaseClass, 'mt-1 h-8 px-2 text-label')} value={value}
                        type="number" inputMode="numeric" min={min} max={max} required disabled={locked}
                        aria-invalid={!valid}
                        onChange={event => { setDraft(event.target.value); setStatus('idle') }} />
                </label>
                <Button type="submit" size="sm" variant="secondary" disabled={locked || !valid || tokens === budget.tokens}>
                    {t('novelEditor.codex.budget.save')}
                </Button>
                {!valid && <p role="alert">{t('novelEditor.codex.budget.invalid', { min, max })}</p>}
                {status !== 'idle' && <p role="status">{t(`novelEditor.codex.budget.${status}`)}</p>}
            </form>
        </details>
    )
}
