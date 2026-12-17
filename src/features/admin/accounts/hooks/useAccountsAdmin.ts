import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiService } from '@/infrastructure/api'
import type {
    AccessAssignRequest,
    AccessAssignResponse,
    CreditAccount,
    CreditAccountListParams,
    CreditAccountSort,
    CreditOverviewResponse,
    AccessGroup,
    AccessGroupCreateRequest,
    AccessGroupUpdateRequest,
} from '@/shared'

export interface AccountsToast {
    tone: 'success' | 'error'
    title: string
    message?: string
}

/** Group filter for the member list; `all` clears the server filter. */
export type GroupFilter = string
const PAGE_SIZE = 25
const SEARCH_DEBOUNCE_MS = 300

export function useAccountsAdmin(isRoot: boolean) {
    const { t } = useTranslation()

    // Overview + group catalog.
    const [overview, setOverview] = useState<CreditOverviewResponse | null>(null)
    const [overviewLoading, setOverviewLoading] = useState(false)
    const [groups, setGroups] = useState<AccessGroup[]>([])
    const [flagCatalog, setFlagCatalog] = useState<import('@/shared/featureFlagRuntime').FeatureFlagDefinition[]>([])
    const [catalogRevision, setCatalogRevision] = useState<string | undefined>()
    const [groupsLoading, setGroupsLoading] = useState(false)

    // Member list filters (resolved server-side).
    const [groupFilter, setGroupFilter] = useState<GroupFilter>('all')
    const [searchInput, setSearchInput] = useState('')
    const [search, setSearch] = useState('')
    const [sort, setSort] = useState<CreditAccountSort>('recent')

    // Member list state.
    const [members, setMembers] = useState<CreditAccount[]>([])
    const [membersLoading, setMembersLoading] = useState(false)
    const [loadingMore, setLoadingMore] = useState(false)
    const [nextOffset, setNextOffset] = useState<number | null>(null)
    const [total, setTotal] = useState<number | null>(null)

    // Mutations + surfaces.
    const [savingGroup, setSavingGroup] = useState(false)
    const [assigning, setAssigning] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [toast, setToast] = useState<AccountsToast | null>(null)

    // Guards against out-of-order member responses overwriting a newer request.
    const requestSeq = useRef(0)

    useEffect(() => {
        const timer = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS)
        return () => clearTimeout(timer)
    }, [searchInput])

    const loadOverview = useCallback(async () => {
        if (!isRoot) return
        setOverviewLoading(true)
        try {
            setOverview(await apiService.getCreditOverview())
        } catch (err) {
            setError(err instanceof Error ? err.message : t('admin.accounts.errors.loadOverview'))
        } finally {
            setOverviewLoading(false)
        }
    }, [isRoot, t])

    const loadGroups = useCallback(async () => {
        if (!isRoot) return
        setGroupsLoading(true)
        try {
            const res = await apiService.listAccessGroups()
            setGroups(res.items)
            setFlagCatalog(res.flags ?? [])
            setCatalogRevision(res.catalog_revision)
        } catch (err) {
            setError(err instanceof Error ? err.message : t('admin.accounts.errors.loadPlans'))
        } finally {
            setGroupsLoading(false)
        }
    }, [isRoot, t])

    const buildParams = useCallback(
        (offset: number): CreditAccountListParams => ({
            group_code: groupFilter === 'all' ? undefined : groupFilter,
            search: search || undefined,
            sort,
            limit: PAGE_SIZE,
            offset,
        }),
        [groupFilter, search, sort],
    )

    const loadMembers = useCallback(async () => {
        if (!isRoot) return
        const seq = ++requestSeq.current
        setMembersLoading(true)
        try {
            const res = await apiService.listCreditAccounts(buildParams(0))
            if (seq !== requestSeq.current) return
            setMembers(res.items)
            setNextOffset(res.next_offset)
            setTotal(res.total)
        } catch (err) {
            if (seq !== requestSeq.current) return
            setError(err instanceof Error ? err.message : t('admin.accounts.errors.loadMembers'))
        } finally {
            if (seq === requestSeq.current) setMembersLoading(false)
        }
    }, [isRoot, buildParams, t])

    const loadMore = useCallback(async () => {
        if (nextOffset == null || loadingMore) return
        setLoadingMore(true)
        try {
            const res = await apiService.listCreditAccounts(buildParams(nextOffset))
            setMembers((current) => [...current, ...res.items])
            setNextOffset(res.next_offset)
            setTotal(res.total)
        } catch (err) {
            setError(err instanceof Error ? err.message : t('admin.accounts.errors.loadMembers'))
        } finally {
            setLoadingMore(false)
        }
    }, [nextOffset, loadingMore, buildParams, t])

    // Overview + groups on mount; members whenever a filter changes.
    useEffect(() => {
        if (!isRoot) return
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadOverview()
        void loadGroups()
    }, [isRoot, loadOverview, loadGroups])

    useEffect(() => {
        if (!isRoot) return
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadMembers()
    }, [isRoot, loadMembers])

    const reload = useCallback(() => {
        setError(null)
        void loadOverview()
        void loadGroups()
        void loadMembers()
    }, [loadOverview, loadGroups, loadMembers])

    const createGroup = useCallback(
        async (body: AccessGroupCreateRequest): Promise<AccessGroup | null> => {
            if (!isRoot || savingGroup) return null
            setSavingGroup(true)
            setError(null)
            try {
                const created = await apiService.createAccessGroup(body)
                setToast({ tone: 'success', title: t('admin.accounts.editor.toastCreated'), message: created.display_name })
                void loadGroups()
                void loadOverview()
                return created
            } catch (err) {
                const message = err instanceof Error ? err.message : t('admin.accounts.editor.toastCreateFailed')
                setError(message)
                setToast({ tone: 'error', title: t('admin.accounts.editor.toastCreateFailed'), message })
                return null
            } finally {
                setSavingGroup(false)
            }
        },
        [isRoot, savingGroup, t, loadGroups, loadOverview],
    )

    const updateGroup = useCallback(
        async (groupCode: string, body: AccessGroupUpdateRequest): Promise<AccessGroup | null> => {
            if (!isRoot || savingGroup) return null
            setSavingGroup(true)
            setError(null)
            try {
                const updated = await apiService.updateAccessGroup(groupCode, body)
                setGroups((current) => current.map((group) => (group.group_code === groupCode ? updated : group)))
                setToast({ tone: 'success', title: t('admin.accounts.editor.toastUpdated'), message: updated.display_name })
                void loadOverview()
                return updated
            } catch (err) {
                const message = err instanceof Error ? err.message : t('admin.accounts.editor.toastUpdateFailed')
                setError(message)
                setToast({ tone: 'error', title: t('admin.accounts.editor.toastUpdateFailed'), message })
                return null
            } finally {
                setSavingGroup(false)
            }
        },
        [isRoot, savingGroup, t, loadOverview],
    )

    const assignGroup = useCallback(
        async (body: AccessAssignRequest): Promise<AccessAssignResponse | null> => {
            if (!isRoot || assigning) return null
            setAssigning(true)
            setError(null)
            try {
                const result = await apiService.assignAccessGroup(body)
                const group = groups.find((candidate) => candidate.group_code === result.group_code)
                setMembers((current) =>
                    current.map((member) =>
                        member.user_id === result.user_id
                            ? {
                                  ...member,
                                  group_code: result.group_code,
                              }
                            : member,
                    ),
                )
                setToast({
                    tone: 'success',
                    title: result.changed ? t('admin.accounts.assign.toastAssigned') : t('admin.accounts.assign.toastUnchanged'),
                    message: `${result.username} → ${group?.display_name ?? result.group_code}`,
                })
                void loadGroups()
                void loadOverview()
                if (result.changed && groupFilter !== 'all' && groupFilter !== result.group_code) {
                    void loadMembers()
                }
                return result
            } catch (err) {
                const message = err instanceof Error ? err.message : t('admin.accounts.assign.toastFailed')
                setError(message)
                setToast({ tone: 'error', title: t('admin.accounts.assign.toastFailed'), message })
                return null
            } finally {
                setAssigning(false)
            }
        },
        [isRoot, assigning, groups, t, loadGroups, loadOverview, groupFilter, loadMembers],
    )

    return {
        // overview + groups
        overview,
        overviewLoading,
        groups,
        flagCatalog,
        catalogRevision,
        groupsLoading,
        // member filters
        groupFilter,
        setGroupFilter,
        searchInput,
        setSearchInput,
        sort,
        setSort,
        // member list
        members,
        membersLoading,
        loadingMore,
        hasMore: nextOffset != null,
        total,
        loadMore,
        reload,
        // mutations
        savingGroup,
        createGroup,
        updateGroup,
        assigning,
        assignGroup,
        // surfaces
        error,
        setError,
        toast,
        setToast,
    }
}
