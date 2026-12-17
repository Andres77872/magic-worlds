import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GroupList } from './GroupList'
import { editorsGroup } from '../accounts.fixtures'
import { ACTIVE_FEATURE_FLAGS, ACTIVE_FEATURE_KEYS } from '@/shared/featureFlagCatalog'

vi.mock('@/app/hooks', () => ({
    useLanguage: () => ({ intlLocale: 'en' }),
}))

it('shows permissions from stored grants independently of account credits', () => {
    const flags = ACTIVE_FEATURE_KEYS.map(key => ({ key, requires: [...ACTIVE_FEATURE_FLAGS[key].requires] }))
    const group = { ...editorsGroup, feature_flags: { novels: true } }
    render(<GroupList groups={[group]} flags={flags} loading={false} onCreate={vi.fn()} onEdit={vi.fn()} onViewMembers={vi.fn()} />)
    const card = screen.getByTestId('group-card-editors')
    fireEvent.click(within(card).getByText('Feature permissions · 1/9 enabled'))
    expect(within(card).getByText('Story Studio').closest('li')).toHaveTextContent('Enabled')
    expect(within(card).getByText('Voice calls').closest('li')).toHaveTextContent('Off')
})
