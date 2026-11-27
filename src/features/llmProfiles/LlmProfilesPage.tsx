/**
 * Root's "App models" console. The list, the editor, the test and the activity
 * panel each keep their own state (`useProfileList`, `useProfileEditor`,
 * `useProfileTest`, `useConsoleActivity`); the assignment is the model
 * context's. Layout lives in `LlmProfilesConsoleView`.
 */
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Crown } from 'lucide-react'
import { useAuth } from '@/app/hooks'
import type { ModelContextStore } from '@/shared/ai/modelContext'
import { Button, IconTile, PageHeader } from '@/ui/primitives'
import { LlmProfilesConsoleView } from './LlmProfilesConsoleView'
import { useConsoleActivity } from './useConsoleActivity'
import { useProfileEditor } from './useProfileEditor'
import { useProfileList } from './useProfileList'
import { useProfileTest } from './useProfileTest'

/** `store`: the model context to read and write (tests pass their own). */
export function AdminLlmProfilesPage({ store }: { store?: ModelContextStore } = {}) {
    const { t } = useTranslation()
    const { isAuthenticated, accountKey, user, openLoginModal } = useAuth()
    const authorized = isAuthenticated && user?.user_type === 'root'
    const list = useProfileList(authorized, accountKey ?? null)
    // Bumped by every write, so the audit trail is read again when it is showing.
    const [writes, setWrites] = useState(0)
    const { reload } = list
    const changed = useCallback(() => { setWrites(value => value + 1); void reload() }, [reload])
    const editor = useProfileEditor(changed)
    const test = useProfileTest(true)
    const activity = useConsoleActivity(writes, changed)

    if (!authorized) return <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8 sm:px-8">
        <PageHeader title={t('llmProfiles.rootTitle')} subtitle={t(isAuthenticated ? 'llmProfiles.rootOnly' : 'llmProfiles.loginRequired')}
            icon={<IconTile icon={Crown} tone="arcane" />} />
        {!isAuthenticated && <div><Button onClick={() => openLoginModal()}>{t('admin.common.logIn')}</Button></div>}
    </div>

    return <LlmProfilesConsoleView list={list} editor={editor} test={test} activity={activity} store={store} />
}
