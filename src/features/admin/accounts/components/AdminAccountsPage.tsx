import { useCredits } from '@/features/credits/context'
import { AdminCreditDialog } from '@/features/credits/AdminCreditDialog'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, Layers, RefreshCw, Users, WalletCards } from 'lucide-react'
import { useAuth } from '@/app/hooks'
import type { CreditAccount, AccessGroup } from '@/shared'
import { Button, Callout, Icon, IconTile, PageHeader, TabPanel, Tabs, Toast, type TabOption } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { useAccountsAdmin } from '../hooks/useAccountsAdmin'
import { AssignGroupDialog } from './AssignGroupDialog'
import { MembersList } from './MembersList'
import { MembersToolbar } from './MembersToolbar'
import { AccountOverviewTiles } from './AccountOverviewTiles'
import { GroupEditorDialog, type GroupEditorMode } from './GroupEditorDialog'
import { GroupList } from './GroupList'
import { ProviderCostByPayer } from './ProviderCostByPayer'
import { UsageBreakdown } from './UsageBreakdown'

type AccountsTab = 'groups' | 'members' | 'usage'

interface EditorState {
    mode: GroupEditorMode
    group: AccessGroup | null
}

const TAB_ID_BASE = 'admin-accounts'

export function AdminAccountsPage() {
    const { t } = useTranslation()
    const { isAuthenticated, user, openLoginModal } = useAuth()
    const isRoot = isAuthenticated && user?.user_type === 'root'
    const admin = useAccountsAdmin(Boolean(isRoot))
    const [tab, setTab] = useState<AccountsTab>('members')
    const [editor, setEditor] = useState<EditorState | null>(null)
    const { balance, failed } = useCredits()
    const [creditTarget, setCreditTarget] = useState<CreditAccount | null>(null)
    const [assignTarget, setAssignTarget] = useState<CreditAccount | null>(null)

    if (!isAuthenticated) {
        return (
            <RootAccessState
                message={t('admin.accounts.access.title')}
                secondaryText={t('admin.accounts.access.loginRequired')}
                action={{ label: t('admin.common.logIn'), onClick: openLoginModal }}
            />
        )
    }

    if (!isRoot) {
        return <RootAccessState message={t('admin.accounts.access.title')} secondaryText={t('admin.accounts.access.rootOnly')} />
    }

    const tabs: TabOption<AccountsTab>[] = [
        { value: 'members', label: t('admin.accounts.tabs.members'), icon: <Icon icon={Users} size={16} /> },
        { value: 'usage', label: t('admin.accounts.tabs.usage'), icon: <Icon icon={Activity} size={16} /> },
        { value: 'groups', label: t('admin.accounts.tabs.groups'), icon: <Icon icon={Layers} size={16} /> },
    ]

    const loading = admin.overviewLoading || admin.groupsLoading || admin.membersLoading

    const openMembersForGroup = (group: AccessGroup) => {
        admin.setGroupFilter(group.group_code)
        setTab('members')
    }

    const handleCreate = async (body: Parameters<typeof admin.createGroup>[0]) => {
        const created = await admin.createGroup(body)
        if (created) setEditor(null)
    }

    const handleUpdate = async (groupCode: string, body: Parameters<typeof admin.updateGroup>[1]) => {
        const updated = await admin.updateGroup(groupCode, body)
        if (updated) setEditor(null)
    }

    const handleAssign = async (groupCode: string) => {
        if (!assignTarget) return
        const result = await admin.assignGroup({ user_id: assignTarget.user_id, group_code: groupCode })
        if (result) setAssignTarget(null)
    }

    return (
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 px-5 py-8 sm:px-8 sm:py-10">
            <PageHeader
                eyebrow={t('admin.common.rootConsole')}
                eyebrowTone="arcane"
                icon={<IconTile icon={WalletCards} tone="arcane" />}
                title={t('admin.accounts.page.title')}
                subtitle={t('admin.accounts.page.subtitle')}
                size="lg"
                actions={
                    <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={<Icon icon={RefreshCw} size={15} className={loading ? 'animate-spin' : undefined} />}
                        onClick={admin.reload}
                        disabled={loading}
                    >
                        {t('admin.common.refresh')}
                    </Button>
                }
                divider
            />

            {admin.error && (
                <Callout
                    tone="danger"
                    role="alert"
                    action={
                        <Button variant="secondary" size="sm" onClick={() => admin.setError(null)}>
                            {t('admin.common.dismiss')}
                        </Button>
                    }
                >
                    {admin.error}
                </Callout>
            )}

            <AccountOverviewTiles overview={admin.overview} loading={admin.overviewLoading && !admin.overview} />

            <Tabs
                options={tabs}
                value={tab}
                onChange={setTab}
                idBase={TAB_ID_BASE}
                aria-label={t('admin.accounts.tabs.label')}
            />

            <TabPanel value="groups" idBase={TAB_ID_BASE} active={tab} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                    <h2 className="font-display text-h3 font-semibold text-parchment-50">{t('admin.accounts.groups.title')}</h2>
                    <p className="max-w-[72ch] font-ui text-[13px] leading-relaxed text-parchment-300">
                        {t('admin.accounts.groups.description')}
                    </p>
                </div>
                <GroupList
                    groups={admin.groups}
                    flags={admin.flagCatalog}
                    loading={admin.groupsLoading}
                    onCreate={() => setEditor({ mode: 'create', group: null })}
                    onEdit={(group) => setEditor({ mode: 'edit', group })}
                    onViewMembers={openMembersForGroup}
                />
            </TabPanel>

            <TabPanel value="members" idBase={TAB_ID_BASE} active={tab} className="flex flex-col gap-4">
                <MembersToolbar
                    groups={admin.groups}
                    groupFilter={admin.groupFilter}
                    onGroupFilterChange={admin.setGroupFilter}
                    search={admin.searchInput}
                    onSearchChange={admin.setSearchInput}
                    searching={admin.membersLoading}
                    sort={admin.sort}
                    onSortChange={admin.setSort}
                    total={admin.total}
                />
                <MembersList
                    members={admin.members}
                    loading={admin.membersLoading}
                    hasMore={admin.hasMore}
                    loadingMore={admin.loadingMore}
                    onLoadMore={() => void admin.loadMore()}
                    onAssign={setAssignTarget}
                    onCredits={balance && !failed ? setCreditTarget : undefined}
                    busy={admin.assigning}
                />
            </TabPanel>

            <TabPanel value="usage" idBase={TAB_ID_BASE} active={tab} className="flex flex-col gap-8">
                <UsageBreakdown overview={admin.overview} />
                <ProviderCostByPayer active={tab === 'usage'} />
            </TabPanel>

            {editor && (
                <GroupEditorDialog
                    key={`${editor.mode}:${editor.group?.group_code ?? 'new'}`}
                    open
                    mode={editor.mode}
                    group={editor.group}
                    flags={admin.flagCatalog}
                    catalogRevision={admin.catalogRevision}
                    saving={admin.savingGroup}
                    onCreate={(body) => void handleCreate(body)}
                    onUpdate={(groupCode, body) => void handleUpdate(groupCode, body)}
                    onClose={() => setEditor(null)}
                />
            )}

            {creditTarget && <AdminCreditDialog key={creditTarget.user_id} actor={user.username} member={creditTarget} onClose={() => setCreditTarget(null)} onSaved={admin.reload} />}

            {assignTarget && (
                <AssignGroupDialog
                    key={`assign:${assignTarget.user_id}`}
                    open
                    member={assignTarget}
                    groups={admin.groups}
                    assigning={admin.assigning}
                    onConfirm={(groupCode) => void handleAssign(groupCode)}
                    onClose={() => setAssignTarget(null)}
                />
            )}

            {admin.toast && (
                <Toast
                    open
                    tone={admin.toast.tone}
                    title={admin.toast.title}
                    message={admin.toast.message}
                    onClose={() => admin.setToast(null)}
                    autoCloseMs={3500}
                />
            )}
        </div>
    )
}

function RootAccessState({
    message,
    secondaryText,
    action,
}: {
    message: string
    secondaryText: string
    action?: { label: string; onClick: () => void }
}) {
    return (
        <div className="mx-auto flex w-full max-w-[960px] px-5 py-10 sm:px-8">
            <EmptyState icon={<Icon icon={WalletCards} size={44} />} message={message} secondaryText={secondaryText} button={action} />
        </div>
    )
}
