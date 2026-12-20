import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ImageIcon } from 'lucide-react'
import { CatalogPicker } from './CatalogPicker'

const options = ['Harbour', 'Beacon'].map(source => ({
    source, item: source, key: JSON.stringify([source, 'sky/iris']), name: 'Iris', model: 'sky/iris',
    detail: 'Portraits and scenes',
}))

function CatalogExample() {
    const [selected, choose] = useState<string | null>('Harbour')
    return <div className="w-[min(380px,calc(100vw-3rem))]">
        <CatalogPicker label="Image model" icon={ImageIcon} options={options}
            selectedKey={options.find(option => option.item === selected)?.key} onChange={choose} />
    </div>
}

const meta = {
    title: 'Components/AI/Catalog picker', component: CatalogExample, tags: ['autodocs'],
} satisfies Meta<typeof CatalogExample>
export default meta
type Story = StoryObj<typeof meta>
export const SameModelTwoProviders: Story = { name: 'One model through two providers' }
