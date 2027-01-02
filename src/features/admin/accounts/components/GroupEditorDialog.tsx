import { useRef, useState, type FormEvent } from 'react'
import type { FeatureFlagDefinition } from '@/shared/featureFlagRuntime'
import { useTranslation } from 'react-i18next'
import { Layers, Loader2, Pencil } from 'lucide-react'
import type {
    AccessGroup,
    AccessGroupCreateRequest,
    AccessGroupUpdateRequest,
} from '@/shared'
import { Button, Callout, Field, Icon, Input, Modal, SwitchRow } from '@/ui/primitives'

export type GroupEditorMode = 'create' | 'edit'

interface GroupEditorDialogProps {
    open: boolean
    mode: GroupEditorMode
    /** The group being edited (edit mode). Ignored in create mode. */
    group: AccessGroup | null
    flags?: readonly FeatureFlagDefinition[]
    catalogRevision?: string
    saving: boolean
    onCreate: (body: AccessGroupCreateRequest) => void
    onUpdate: (groupCode: string, body: AccessGroupUpdateRequest) => void
    onClose: () => void
}

const GROUP_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/

export function GroupEditorDialog({
    open,
    mode,
    group,
    saving,
    flags = [],
    catalogRevision,
    onCreate,
    onUpdate,
    onClose,
}: GroupEditorDialogProps) {
    const { t } = useTranslation()
    const editing = mode === 'edit' && group != null
    const isDefault = editing && group.is_default

    const [code, setCode] = useState(() => (editing ? group.group_code : ''))
    const [name, setName] = useState(() => (editing ? group.display_name : ''))
    const [active, setActive] = useState(() => (editing ? group.is_active : true))
    const [grants, setGrants] = useState<Record<string, boolean>>(() => Object.fromEntries(
        flags.map(flag => [flag.key, editing && group.feature_flags?.[flag.key] === true]),
    ))
    const mutation = useRef({ input: '', id: '' })
    const toggleGrant = (key: string, value: boolean) => setGrants(current => {
        const next = { ...current, [key]: value }
        // Revoke dependent selections explicitly; never auto-grant a parent.
        for (let pass = 0; pass < flags.length; pass++) {
            for (const flag of flags) if (flag.requires.some(parent => next[parent] !== true)) next[flag.key] = false
        }
        return next
    })
    const codeValid = editing || GROUP_CODE_PATTERN.test(code)
    const nameValid = name.trim().length > 0 && name.trim().length <= 64
    const canSubmit = codeValid && nameValid && !!catalogRevision && !saving
    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!canSubmit || !catalogRevision) return
        const fields = { display_name: name.trim(), is_active: active, feature_flags: grants, catalog_revision: catalogRevision }
        const input = JSON.stringify({ code, ...fields })
        if (mutation.current.input !== input) mutation.current = { input, id: crypto.randomUUID() }
        const payload = { ...fields, mutation_id: mutation.current.id }
        if (editing) onUpdate(group.group_code, { ...payload, expected_version: group.version })
        else onCreate({ ...payload, group_code: code })
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="lg"
            icon={<Icon icon={editing ? Pencil : Layers} size={18} className="text-ember-300" />}
            title={editing ? t('admin.accounts.editor.editTitle') : t('admin.accounts.editor.createTitle')}
        >
            <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
                {!editing && <Callout tone="info">{t('moderation.newGroup')} {t('moderation.ops.restrictedNew')}</Callout>}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                        label={t('admin.accounts.editor.codeLabel')}
                        helper={t('admin.accounts.editor.codeHelper')}
                        error={code && !codeValid ? t('admin.accounts.editor.codeError') : undefined}
                    >
                        <Input
                            value={code}
                            onChange={(event) => setCode(event.target.value.toLowerCase())}
                            placeholder={t('admin.accounts.editor.codePlaceholder')}
                            maxLength={32}
                            disabled={editing || saving}
                            autoComplete="off"
                            spellCheck={false}
                        />
                    </Field>
                    <Field
                        label={t('admin.accounts.editor.nameLabel')}
                        error={name && !nameValid ? t('admin.accounts.editor.nameError') : undefined}
                    >
                        <Input
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder={t('admin.accounts.editor.namePlaceholder')}
                            maxLength={64}
                            disabled={saving}
                        />
                    </Field>
                </div>

                <SwitchRow
                    variant="plain"
                    label={t('admin.accounts.editor.activeLabel')}
                    description={
                        isDefault ? t('admin.accounts.editor.defaultActiveDescription') : t('admin.accounts.editor.activeDescription')
                    }
                    checked={active}
                    onChange={setActive}
                    disabled={isDefault || saving}
                />

                {flags.length > 0 && catalogRevision && (
                    <section className="flex flex-col gap-3 border-t border-line-faint pt-4" aria-labelledby="group-features-heading">
                        <h4 id="group-features-heading" className="font-ui text-label font-semibold text-parchment-50">
                            {t('admin.accounts.editor.featuresTitle')}
                        </h4>
                        <p className="font-ui text-caption text-parchment-300">{t('admin.accounts.editor.featuresDescription')}</p>
                        {flags.map(flag => (
                            <SwitchRow key={flag.key} variant="plain"
                                label={t(`featureFlags.labels.${flag.key}`, { defaultValue: flag.key })}
                                description={flag.requires.length ? t('admin.accounts.editor.featureRequires', {
                                    features: flag.requires.map(key => t(`featureFlags.labels.${key}`, { defaultValue: key })).join(', '),
                                }) : undefined}
                                checked={grants[flag.key] === true}
                                disabled={saving || flag.requires.some(parent => grants[parent] !== true)}
                                onChange={value => toggleGrant(flag.key, value)} />
                        ))}
                    </section>
                )}
                <div className="flex justify-end gap-2 pt-1">
                    <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
                        {t('admin.common.cancel')}
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={!canSubmit}
                        iconLeft={saving ? <Icon icon={Loader2} size={15} className="animate-spin" /> : undefined}
                    >
                        {editing ? t('admin.accounts.editor.save') : t('admin.accounts.editor.create')}
                    </Button>
                </div>
            </form>
        </Modal>
    )
}
