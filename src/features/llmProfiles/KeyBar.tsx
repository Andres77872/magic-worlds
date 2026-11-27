/**
 * The entry of a missing key, where the user is working.
 *
 * A request on a model that runs on the caller's own key waits when the key is
 * not held in this tab (after a reload, for example). A composer places this
 * bar above its input: what was typed stays, the key is entered here, and every
 * request waiting on that provider goes on. `KeyRequestDialog` covers the
 * screens that place no bar.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'
import { API_BASE_URL } from '@/infrastructure/api/baseUrl'
import { keyRequests, type KeyRequest } from '@/shared/ai/keyRequests'
import { modelContext } from '@/shared/ai/modelContext'
import { useKeyRequests } from '@/shared/ai/useProviderKey'
import type { LlmFeature } from '@/shared/types/llm.types'
import { KeyField } from '@/ui/components/ai/KeyField'
import { Button, Icon, Modal, cx } from '@/ui/primitives'

/** The words that say whose key is asked for, and for which model. */
function useRequestCopy(request: KeyRequest | undefined) {
    const { t } = useTranslation()
    const snapshot = useSyncExternalStore(modelContext.subscribe, modelContext.getSnapshot, modelContext.getSnapshot)
    if (!request) return null
    const provider = request.endpoint.label
    const model = snapshot.context?.models.find(item => item.profile_id === request.profile.profile_id)?.name
    return {
        text: model ? t('aiModels.key.bar.text', { provider, model }) : t('aiModels.key.bar.textNoModel', { provider }),
        label: t('aiModels.key.label', { provider }),
        note: t(API_BASE_URL.startsWith('http://') ? 'aiModels.key.noteLocal' : 'aiModels.key.note'),
    }
}

/** Above a composer's input: shown only while one of `features` has a request waiting for a key. */
export function KeyBar({ features, className }: { features: LlmFeature | readonly LlmFeature[]; className?: string }) {
    const { t } = useTranslation()
    const list = typeof features === 'string' ? [features] : features
    const hostedKey = list.join(',')
    // Tells the store this screen shows the entry itself, so no dialog opens for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list is identified by its members
    useEffect(() => { const ends = list.map(feature => keyRequests.host(feature)); return () => ends.forEach(end => end()) }, [hostedKey])
    const request = useKeyRequests().find(item => item.features.some(feature => list.includes(feature)))
    const copy = useRequestCopy(request)
    if (!request || !copy) return null
    return <div role="group" aria-label={t('aiModels.key.bar.title')}
        className={cx('flex flex-col gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2.5', className)}>
        <p className="flex items-start gap-2 font-ui text-label text-fg">
            <Icon icon={KeyRound} size={15} className="mt-0.5 shrink-0 text-amber-500" />
            <span className="min-w-0 flex-1">{copy.text}</span>
        </p>
        <KeyField label={copy.label} autoFocus submitLabel={t('aiModels.key.bar.send')}
            onSubmit={key => keyRequests.submit(request.id, key)}
            actions={<Button variant="ghost" size="sm" onClick={() => keyRequests.dismiss(request.id)}>{t('aiModels.key.bar.cancel')}</Button>} />
        <p className="font-ui text-caption text-fg-subtle">{copy.note}</p>
    </div>
}

/** For a request whose screen places no bar: the same entry, as a dialog. One at a time; the others wait their turn. */
export function KeyRequestDialog() {
    const { t } = useTranslation()
    const request = useKeyRequests().find(item => !item.hosted)
    const copy = useRequestCopy(request)
    const dismiss = () => { if (request) keyRequests.dismiss(request.id) }
    return <Modal open={request !== undefined} onClose={dismiss} title={t('aiModels.key.bar.title')} size="sm" icon={<Icon icon={KeyRound} size={18} />}>
        {request && copy && <div className="flex flex-col gap-3">
            <p className="text-body text-fg">{copy.text}</p>
            <KeyField key={request.id} label={copy.label} autoFocus submitLabel={t('aiModels.key.bar.send')}
                onSubmit={key => keyRequests.submit(request.id, key)}
                actions={<Button variant="ghost" size="sm" onClick={dismiss}>{t('aiModels.key.bar.cancel')}</Button>} />
            <p className="text-caption text-fg-subtle">{copy.note}</p>
        </div>}
    </Modal>
}
