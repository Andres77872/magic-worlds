/**
 * Several entries from one pasted text, without AI: each heading becomes an entry with its keywords taken from the
 * title. The text goes on the left and what it will become on the right, so the author unchecks what they do not
 * want before anything is added. A paragraph without a title starts unchecked, and so does a heading with no text
 * under it.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListPlus } from 'lucide-react'
import { Button, Callout, Field, Icon, Modal, Tag, Textarea, cx } from '@/ui/primitives'
import { entriesFromText, type TextEntry } from '../textToEntries'

interface EntriesFromTextDialogProps {
    onClose: () => void
    onAdd: (items: TextEntry[]) => void
}

/** What the author changed by hand, kept per item while the text is edited around it. */
const identity = (item: TextEntry) => `${item.title}\u0000${item.content}`
const startsChecked = (item: TextEntry) => Boolean(item.title) && Boolean(item.content.trim())

export function EntriesFromTextDialog({ onClose, onAdd }: EntriesFromTextDialogProps) {
    const { t } = useTranslation()
    const [text, setText] = useState('')
    const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map())
    const { items, headings } = useMemo(() => entriesFromText(text), [text])
    const checked = (item: TextEntry) => toggled.get(identity(item)) ?? startsChecked(item)
    const chosen = items.filter(checked)

    const toggle = (item: TextEntry, value: boolean) => setToggled(new Map(toggled).set(identity(item), value))

    return (
        <Modal
            open
            onClose={onClose}
            size="xl"
            icon={<Icon icon={ListPlus} size={18} className="text-ember-400" />}
            title={t('loreStudio.fromText.title')}
            footer={<>
                <Button size="sm" variant="ghost" onClick={onClose}>{t('loreStudio.fromText.cancel')}</Button>
                <Button size="sm" disabled={chosen.length === 0} onClick={() => onAdd(chosen)}>
                    {chosen.length ? t('loreStudio.fromText.add', { count: chosen.length }) : t('loreStudio.fromText.nothing')}
                </Button>
            </>}
        >
            <p className="font-ui text-caption text-parchment-300">{t('loreStudio.fromText.help')}</p>
            <div className="mt-4 grid gap-5 md:grid-cols-2">
                <Field label={t('loreStudio.fromText.text')}>
                    <Textarea
                        value={text}
                        rows={12}
                        spellCheck={false}
                        placeholder={t('loreStudio.fromText.placeholder')}
                        onChange={(event) => setText(event.target.value)}
                    />
                </Field>
                <section aria-label={t('loreStudio.fromText.list')} className="min-w-0">
                    <h3 className="mb-2 font-ui text-label font-semibold text-fg">{t('loreStudio.fromText.list')}</h3>
                    {!headings && items.length > 0 && <Callout tone="info" role="status" className="mb-2">{t('loreStudio.fromText.noHeadings')}</Callout>}
                    {items.length === 0 ? (
                        <p className="font-ui text-caption text-parchment-300">{t('loreStudio.fromText.empty')}</p>
                    ) : (
                        <ul className="divide-y divide-line-faint">
                            {items.map((item, index) => {
                                const title = item.title || t('loreStudio.fromText.untitled')
                                const on = checked(item)
                                return (
                                    <li key={index}>
                                        <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 py-2.5">
                                            <input
                                                type="checkbox"
                                                checked={on}
                                                onChange={(event) => toggle(item, event.target.checked)}
                                                aria-label={t('loreStudio.fromText.pick', { title })}
                                                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-ember-500"
                                            />
                                            <span className="min-w-0">
                                                <span className={cx('block truncate font-ui text-label font-medium',
                                                    !item.title && 'italic', on ? 'text-parchment-100' : 'text-parchment-400')}>
                                                    {title}
                                                </span>
                                                <span className="mt-0.5 line-clamp-2 whitespace-pre-line font-ui text-caption text-parchment-300">
                                                    {item.content || t('loreStudio.fromText.noText')}
                                                </span>
                                                <span className="mt-1.5 flex flex-wrap gap-1.5">
                                                    {item.keys.length
                                                        ? item.keys.map((key) => <Tag key={key}>{key}</Tag>)
                                                        : <span className="font-ui text-caption text-parchment-400">{t('loreStudio.fromText.noKeys')}</span>}
                                                </span>
                                            </span>
                                        </label>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </section>
            </div>
        </Modal>
    )
}
