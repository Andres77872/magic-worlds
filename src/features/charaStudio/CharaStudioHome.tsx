import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, MessageCircle, Palette, Plus, Search } from 'lucide-react'
import { useData, useNavigation, useWorkspace } from '@/app/hooks'
import { charaStudioHash } from '@/features/gallery/galleryLinks'
import { AuthenticatedImage, Button, Eyebrow, Icon, IconTile, Input, PageHeader, cx } from '@/ui/primitives'
import type { Character } from '@/shared'
import { useCardDraftNames } from './useCardDraftNames'

/** Workspace entry point. Load private visual metadata only for the opened character. */
export default function CharaStudioHome() {
    const { t } = useTranslation()
    const { characters, setEditingCharacter } = useData()
    const { selectedWorkspace } = useWorkspace()
    const { setPage } = useNavigation()
    const [query, setQuery] = useState('')
    // A draft can rename its card. The assistant and connected apps report that name, so it finds the card too.
    const draftNames = useCardDraftNames('character')
    const cards = characters.filter(c => [c.name, c.race, draftNames.get(c.id)].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    const open = (card: Character | null, guided = false) => {
        setEditingCharacter(card)
        setPage('chara-studio', { hash: charaStudioHash(card?.id, guided) })
    }
    return <section className="mx-auto flex w-full max-w-screen-2xl flex-col gap-7 px-4 py-6 sm:px-8 lg:px-12 lg:py-10">
        <PageHeader title={t('charaStudio.title')} eyebrow={selectedWorkspace?.name || t('sidebar.group.create')}
            icon={<IconTile icon={Palette} tone="ember" />} subtitle={t('charaStudio.homeHelp')}
            actions={<>
                <Button variant="secondary" iconLeft={<Icon icon={MessageCircle} />} onClick={() => open(null, true)}>
                    {t('charaStudio.guided')}
                </Button>
                <Button iconLeft={<Icon icon={Plus} />} onClick={() => open(null)}>{t('charaStudio.new')}</Button>
            </>} divider />
        <div className="flex flex-wrap items-center justify-between gap-4">
            <Eyebrow tone="ember">{t('charaStudio.chooseCharacter')}</Eyebrow>
            <div className="relative w-full sm:max-w-xs">
                <Icon icon={Search} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-parchment-400" />
                <Input type="search" aria-label={t('charaStudio.search')} className="pl-10"
                    placeholder={t('charaStudio.search')} value={query} onChange={e => setQuery(e.target.value)} />
            </div>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {cards.map(card => { const draftName = draftNames.get(card.id); return <button key={card.id} type="button" onClick={() => open(card)}
                aria-label={draftName === undefined ? t('charaStudio.openCharacter', { name: card.name })
                    : t('charaStudio.openCharacterDraft', { name: card.name, draft: draftName })}
                className={cx('group relative flex aspect-[3/4] min-w-0 items-end overflow-hidden rounded-xl border',
                    'border-line-faint bg-ink-700 text-left transition hover:-translate-y-0.5 hover:border-ember-500/70 hover:shadow-card-hover')}>
                {card.image_url ? <AuthenticatedImage src={card.image_url} alt="" className="absolute inset-0 size-full object-cover" />
                    : <span className="absolute inset-0 flex items-center justify-center pb-10 font-display text-display text-ember-300">{card.name[0]}</span>}
                <span className="relative flex w-full items-center gap-2 bg-linear-to-t from-ink-900 via-ink-900/90 to-transparent px-4 pt-12 pb-4">
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-h3 font-semibold text-parchment-50">{card.name}</span>
                        {draftName !== undefined && <span className="block truncate text-label font-semibold text-ember-300">
                            {t('charaStudio.draftName', { name: draftName })}
                        </span>}
                        <span className="block truncate text-label text-parchment-200">{card.race}</span>
                    </span>
                    <Icon icon={ArrowUpRight} size={17} className="shrink-0 text-ember-400" />
                </span>
            </button> })}
            {!query.trim() && <button type="button" className="flex aspect-[3/4] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-ember-500/40 bg-ember-500/5 px-3 text-label font-semibold text-ember-300 transition hover:bg-ember-500/10" onClick={() => open(null)}>
                <Icon icon={Plus} size={24} />{t('charaStudio.startBlank')}
            </button>}
        </div>
        {query.trim() && !cards.length && <p role="status" className="text-body text-parchment-300">{t('charaStudio.noResults')}</p>}
    </section>
}
