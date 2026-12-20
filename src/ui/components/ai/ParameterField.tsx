/** The caller translates the catalog. Only these native controls can be rendered. */
import type { ReactNode } from 'react'
import { Field, Input, Select, type SelectOption } from '@/ui/primitives'

type ParameterFieldProps = {
    label: string
    value: string
    onChange: (raw: string) => void
    disabled?: boolean
    helper?: ReactNode
    error?: ReactNode
    size?: 'sm' | 'md'
} & (
    | { kind: 'int' | 'float'; min?: number; max?: number; placeholder?: string; step?: number }
    | { kind: 'enum' | 'bool'; options: readonly SelectOption[] }
)

export function ParameterField(props: ParameterFieldProps) {
    const { label, helper, error, value, onChange, disabled } = props
    return <Field className="min-w-0" label={label} helper={helper} error={error}>
        {'options' in props
            ? <Select value={value} disabled={disabled} size={props.size} options={props.options} onChange={onChange} />
            : <Input type="number" min={props.min} max={props.max} step={props.step ?? (props.kind === 'int' ? 1 : 'any')}
                inputMode={props.kind === 'int' ? 'numeric' : 'decimal'} value={value} placeholder={props.placeholder}
                disabled={disabled} onChange={event => onChange(event.target.value)} />}
    </Field>
}
