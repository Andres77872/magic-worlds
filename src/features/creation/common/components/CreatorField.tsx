/**
 * Common field component for creator forms — delegates to the Reverie <Field>
 * primitive. Help text is shown inline (no floating popover that can overflow).
 */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Field, Input, Textarea } from '@/ui/primitives';
import type { CardPlace } from '../copilot/cardEdits';
import { CopilotFieldBody, CopilotFieldEnd } from '../copilot/CopilotField';
import { useCopilotField } from '../copilot/copilotFields';

export interface CreatorFieldProps {
    label: string;
    htmlFor?: string;
    required?: boolean;
    /** Optional helper text rendered inline beneath the control. */
    tooltip?: string;
    /** Inline validation error — takes priority over the helper text. */
    error?: ReactNode;
    /**
     * A tag after the label, as the essential view shows it: «obligatorio», «obligatoria»
     * (for a feminine noun) or «opcional». It takes the asterisk's place.
     */
    requirement?: 'required' | 'requiredFeminine' | 'optional';
    /** Where the card stores it, for a field the copilot writes. */
    place?: CardPlace;
    children: ReactNode;
    className?: string;
}

export function CreatorField({
    label,
    htmlFor,
    required = false,
    tooltip,
    error,
    requirement,
    place,
    children,
    className = ''
}: CreatorFieldProps) {
    const { t } = useTranslation();
    const copilot = useCopilotField(place);
    const labelNode = (
        <>
            {label}
            {requirement ? (
                <>
                    {/* The space keeps the label and its tag apart in the field's accessible name. */}
                    {' '}
                    <Badge tone={requirement === 'optional' ? 'neutral' : 'ember'} className="ml-1 px-2 py-0.5 align-middle">
                        {t(`creatorAids.essentials.${requirement}`)}
                    </Badge>
                </>
            ) : required && <span className="ml-1 text-blood-500">*</span>}
        </>
    );

    return (
        <Field
            label={labelNode}
            labelEnd={copilot ? <CopilotFieldEnd place={place} field={label} /> : undefined}
            htmlFor={htmlFor}
            helper={tooltip}
            error={error}
            className={className}
        >
            <CopilotFieldBody place={place}>{children}</CopilotFieldBody>
        </Field>
    );
}

interface InputProps {
    'aria-label'?: string;
    id?: string;
    type?: string;
    value: string;
    onChange: (value: string) => void;
    /** Blur hook — creators use it to mark a required field as touched. */
    onBlur?: () => void;
    placeholder?: string;
    required?: boolean;
    autoFocus?: boolean;
    rows?: number;
    maxLength?: number;
    className?: string;
}

export function CreatorInput({
    'aria-label': ariaLabel,
    id,
    type = 'text',
    value,
    onChange,
    onBlur,
    placeholder,
    required,
    autoFocus,
    maxLength,
    className = ''
}: InputProps) {
    return (
        <Input
            aria-label={ariaLabel}
            id={id}
            className={className}
            type={type}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            placeholder={placeholder}
            required={required}
            autoFocus={autoFocus}
            maxLength={maxLength}
        />
    );
}

export function CreatorTextarea({
    'aria-label': ariaLabel,
    id,
    value,
    onChange,
    onBlur,
    placeholder,
    required,
    autoFocus,
    rows = 4,
    maxLength,
    className = ''
}: InputProps) {
    return (
        <Textarea
            aria-label={ariaLabel}
            id={id}
            className={`leading-normal ${className}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            placeholder={placeholder}
            required={required}
            autoFocus={autoFocus}
            rows={rows}
            maxLength={maxLength}
        />
    );
}
