/**
 * Danger-zone card for the profile Security tab — the irreversible
 * "delete all my data" entry. Opening the confirm dialog (a type-to-confirm
 * gate) is owned by the parent via {@link DeleteDataDialog}; this just renders
 * the warning surface and the trigger.
 */
import { useEffect, useState } from 'react'
import { apiService } from '@/infrastructure/api'
import { Trash2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Icon, SectionHeader } from '@/ui/primitives'

interface DangerZoneProps {
    cleanupVersion?: number
    /** Opens the delete-all-data confirmation dialog. */
    onRequestDelete: () => void
}

export function DangerZone({ onRequestDelete, cleanupVersion = 0 }: DangerZoneProps) {
    const { t } = useTranslation()

    const [pending, setPending] = useState<number | null>(null)
    const [observedWork, setObservedWork] = useState(false)
    useEffect(() => {
        let active = true
        let timer: ReturnType<typeof setTimeout> | undefined
        async function read() {
            try {
                const state = await apiService.getUserDataCleanup()
                if (!active) return
                setPending(state.pending)
                if (state.pending > 0) {
                    setObservedWork(true)
                    timer = setTimeout(read, 15_000)
                }
            } catch {
                if (active) {
                    setPending(null)
                    timer = setTimeout(read, 30_000)
                }
            }
        }
        void read()
        return () => { active = false; clearTimeout(timer) }
    }, [cleanupVersion])

    const status = pending === null ? 'profile.danger.cleanupChecking'
        : pending > 0 ? 'profile.danger.cleanupPending' : 'profile.danger.cleanupComplete'
    return (
        <section className="flex flex-col gap-4 border-t border-line-faint pt-6">
            <SectionHeader icon={TriangleAlert} title={t('profile.danger.title')} />
            {(observedWork || cleanupVersion > 0) && (
                <p role="status">{t(status, { count: pending ?? 0 })}</p>
            )}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                    <span className="font-ui text-sm font-semibold text-parchment-50">{t('profile.danger.deleteAllTitle')}</span>
                    <span className="font-ui text-label text-parchment-400">{t('profile.danger.deleteAllBody')}</span>
                </div>
                <Button
                    variant="danger"
                    size="sm"
                    iconLeft={<Icon icon={Trash2} size={15} />}
                    onClick={onRequestDelete}
                    className="shrink-0"
                >
                    {t('profile.danger.deleteAllAction')}
                </Button>
            </div>
        </section>
    )
}
