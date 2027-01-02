import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, BellRing, ScanSearch, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { useAuth, useNavigation } from '@/app/hooks'
import { Button, Icon, IconTile, PageHeader, Tabs, TabPanel } from '@/ui/primitives'
import { EmptyState } from '@/ui/components/common/EmptyState'
import { EnginesTab } from './EnginesTab'
import { DetectionsTab } from './DetectionsTab'

import { OverviewTab, type Selection } from './OverviewTab'
import { AlertsTab } from './AlertsTab'

type Tab = 'engines' | 'detections' | 'overview' | 'alerts'
const BASE = '#/admin/moderation'
const href = (tab: Tab) => tab === 'engines' ? BASE : BASE + '?tab=' + tab

export function AdminModerationPage() {
    const { t } = useTranslation()
    const { user, isAuthenticated, openLoginModal, accountKey, authEpoch } = useAuth()
    if (!isAuthenticated || user?.user_type !== 'root') {
        return (
            <EmptyState message={t('moderation.title')} secondaryText={t('moderation.access')}>
                {!isAuthenticated && <Button onClick={() => openLoginModal()}>{t('admin.common.logIn')}</Button>}
            </EmptyState>
        )
    }
    return <Console key={`${accountKey}-${authEpoch}-${user.user_hash}`} />
}

function Console() {
    const { t } = useTranslation()
    const { currentHash, setPage, replaceHash } = useNavigation()
    const [denied, setDenied] = useState(false)
    const [selection, select] = useState<Selection>()
    const [started, setStarted] = useState(!currentHash.includes('?tab='))
    const loseAccess = useCallback(() => setDenied(true), [])
    const params = new URLSearchParams(currentHash.split('?')[1])
    const name = params.get('tab')
    const tab: Tab = name === 'detections' || name === 'overview' || name === 'alerts' ? name : 'engines'
    const go = (value: Tab, next?: Selection) => {
        if (value === 'engines') setStarted(true)
        if (next) select(next)
        setPage('admin-moderation', { hash: href(value) })
    }
    useEffect(() => {
        if (currentHash !== href(tab)) replaceHash(href(tab))
    }, [currentHash, replaceHash, tab])

    if (denied) return <EmptyState message={t('moderation.title')} secondaryText={t('moderation.access')} />
    return (
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 px-4 py-7 font-ui sm:px-8 sm:py-10">
            <PageHeader eyebrow={t('admin.common.rootConsole')} eyebrowTone="arcane" size="lg"
                title={t('moderation.title')} subtitle={t('moderation.subtitle')}
                icon={<IconTile icon={ShieldCheck} tone="arcane" />} />
            <Tabs<Tab> className="min-w-0 overflow-x-auto max-sm:flex-wrap max-sm:[&>button]:grow max-sm:[&>button]:basis-2/5"
                idBase="moderation" value={tab} aria-label={t('moderation.title')}
                onChange={value => go(value)}
                options={[
                    { value: 'overview', label: t('moderation.ops.overview'), icon: <Icon icon={Activity} size={16} /> },
                    { value: 'alerts', label: t('moderation.ops.alerts'), icon: <Icon icon={BellRing} size={16} /> },
                    { value: 'engines', label: t('moderation.engines'), icon: <Icon icon={SlidersHorizontal} size={16} /> },
                    { value: 'detections', label: t('moderation.detections'), icon: <Icon icon={ScanSearch} size={16} /> },
                ]} />
            <TabPanel idBase="moderation" value="overview" active={tab} mountOnEnter>
                {tab === 'overview' && <OverviewTab loseAccess={loseAccess} open={go} />}
            </TabPanel>
            <TabPanel idBase="moderation" value="alerts" active={tab} mountOnEnter>
                {tab === 'alerts' && <AlertsTab loseAccess={loseAccess} />}
            </TabPanel>
            <TabPanel idBase="moderation" value="engines" active={tab}>
                {(started || tab === 'engines') && <EnginesTab selection={selection} active={tab === 'engines'} loseAccess={loseAccess} />}
            </TabPanel>
            <TabPanel idBase="moderation" value="detections" active={tab} mountOnEnter>
                <DetectionsTab key={selection && JSON.stringify(selection)} selection={selection} loseAccess={loseAccess} />
            </TabPanel>
        </div>
    )
}
