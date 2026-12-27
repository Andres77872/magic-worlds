import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useEditorState, type Editor } from '@tiptap/react'
import {
    AlignLeft,
    AtSign,
    Bold,
    Ellipsis,
    Eraser,
    Highlighter,
    Italic,
    Link2,
    List,
    ListOrdered,
    Minus,
    Quote,
    Redo2,
    Sparkles,
    Strikethrough,
    Undo2,
    Unlink,
    type LucideIcon,
} from 'lucide-react'
import { Button, Icon, IconButton, Popover, Select } from '@/ui/primitives'
import { useWriting } from '../WritingContext'

export function EditorToolbar({
    editor,
    canMention,
    onLink,
}: {
    editor: Editor
    canMention: boolean
    onLink: () => void
}) {
    const { t } = useTranslation()
    const { openCodex, insertBeat } = useWriting()
    const [open, setOpen] = useState(false)
    const ref = useRef<HTMLButtonElement>(null)
    const l = (key: string) => t('novelWriting.write.' + key)
    const state = useEditorState({
        editor,
        selector: ({ editor: e }) =>
            e.isDestroyed
                ? null
                : {
                      undo: e.can().undo(),
                      redo: e.can().redo(),
                      bold: e.isActive('bold'),
                      italic: e.isActive('italic'),
                      strike: e.isActive('strike'),
                      highlight: e.isActive('highlight'),
                      link: e.isActive('link'),
                      quote: e.isActive('blockquote'),
                      bullet: e.isActive('bulletList'),
                      ordered: e.isActive('orderedList'),
                      heading: e.getAttributes('heading').level as number | undefined,
                  },
    })
    if (!state) return null
    const command = (id: string, icon: LucideIcon, run: () => unknown, active?: boolean, disabled?: boolean) => (
        <IconButton
            key={id}
            size="sm"
            label={l(id)}
            disabled={disabled}
            aria-pressed={active}
            tone={active ? 'active' : 'default'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run()}
        >
            <Icon icon={icon} size={17} />
        </IconButton>
    )
    const chain = () => editor.chain().focus()
    // Use the same suggestion plugin and keyboard handling as a typed @.
    function mention() {
        if (!canMention) {
            openCodex()
            return
        }
        if (!editor.isEditable || editor.isDestroyed) return
        const { $to, to } = editor.state.selection
        if (!$to.parent.isTextblock) return
        const before = $to.parent.textBetween(0, $to.parentOffset, '', ' ')
        const prefix = before && !before.endsWith(' ') ? ' @' : '@'
        chain().insertContentAt(to, { type: 'text', text: prefix }).run()
    }
    const extras: [string, LucideIcon, () => unknown, boolean?][] = [
        ['bold', Bold, () => chain().toggleBold().run(), state.bold],
        ['italic', Italic, () => chain().toggleItalic().run(), state.italic],
        ['strike', Strikethrough, () => chain().toggleStrike().run(), state.strike],
        ['highlight', Highlighter, () => chain().toggleManuscriptHighlight().run(), state.highlight],
        ['quote', Quote, () => chain().toggleBlockquote().run(), state.quote],
        ['list', List, () => chain().toggleBulletList().run(), state.bullet],
        ['numbers', ListOrdered, () => chain().toggleOrderedList().run(), state.ordered],
        ['break', Minus, () => chain().setHorizontalRule().run()],
        ['link', Link2, onLink, state.link],
        ...(state.link
            ? [
                  ['unlink', Unlink, () => chain().extendMarkRange('link').unsetLink().run()] satisfies [
                      string,
                      LucideIcon,
                      () => unknown,
                  ],
              ]
            : []),
        ['mention', AtSign, mention],
        ['clear', Eraser, () => chain().unsetAllMarks().clearNodes().run()],
    ]
    return (
        <div role="group" aria-label={l('format')} className="writing-tools">
            <div className="flex items-center gap-0.5">
                {command('undo', Undo2, () => chain().undo().run(), undefined, !state.undo)}
                {command('redo', Redo2, () => chain().redo().run(), undefined, !state.redo)}
            </div>
            <span className="tool-separator" />
            <div className="tool-paragraph">
                <Select
                    size="sm"
                    className="w-full"
                    aria-label={l('paragraph')}
                    value={state.heading ? 'h' + state.heading : 'paragraph'}
                    options={['paragraph', 'h1', 'h2', 'h3'].map((value) => ({ value, label: l(value) }))}
                    onChange={(value) =>
                        value === 'paragraph'
                            ? chain().setParagraph().run()
                            : chain()
                                  .setHeading({ level: Number(value[1]) as 1 | 2 | 3 })
                                  .run()
                    }
                />
            </div>
            <div className="tool-emphasis flex items-center gap-0.5">
                {command('bold', Bold, () => chain().toggleBold().run(), state.bold)}
                {command('italic', Italic, () => chain().toggleItalic().run(), state.italic)}
                <span className="tool-rich">
                    {command(
                        'highlight',
                        Highlighter,
                        () => chain().toggleManuscriptHighlight().run(),
                        state.highlight,
                    )}
                </span>
            </div>
            <span className="tool-separator" />
            <div className="tool-wide">
                {command('quote', Quote, () => chain().toggleBlockquote().run(), state.quote)}
                {command('list', List, () => chain().toggleBulletList().run(), state.bullet)}
                {command('mention', AtSign, mention)}
            </div>
            <IconButton ref={ref} size="sm" label={l('moreFormat')} aria-expanded={open} onClick={() => setOpen(!open)}>
                <Icon icon={Ellipsis} />
            </IconButton>
            <span className="flex-1" />
            <Button
                variant="arcane"
                size="sm"
                aria-label={t('novelWriting.beat.add')}
                title={t('novelWriting.beat.add') + ' · Ctrl / ⌘ ↵'}
                iconLeft={<Icon icon={Sparkles} size={16} />}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertBeat(editor)}
            >
                {t('novelWriting.beat.label')}
            </Button>
            <Popover open={open} label={l('moreFormat')} anchorRef={ref} onClose={() => setOpen(false)} width={248}>
                <div className="flex flex-col items-stretch overflow-y-auto p-1.5">
                    <div className="tool-mobile">
                        <Select
                            size="sm"
                            value={state.heading ? 'h' + state.heading : 'paragraph'}
                            aria-label={l('paragraph')}
                            options={['paragraph', 'h1', 'h2', 'h3'].map((value) => ({
                                value,
                                label:
                                    value === 'paragraph' ? (
                                        <span className="flex items-center gap-2">
                                            <Icon icon={AlignLeft} size={15} />
                                            {l(value)}
                                        </span>
                                    ) : (
                                        l(value)
                                    ),
                            }))}
                            onChange={(value) => {
                                setOpen(false)
                                if (value === 'paragraph') chain().setParagraph().run()
                                else
                                    chain()
                                        .setHeading({ level: Number(value[1]) as 1 | 2 | 3 })
                                        .run()
                            }}
                        />
                    </div>
                    {extras.map(([id, icon, run, active]) => (
                        <button
                            type="button"
                            key={id}
                            aria-pressed={active}
                            className="flex min-h-10 cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-left text-label text-fg hover:bg-parchment-50/5 aria-pressed:text-ember-300"
                            onClick={() => {
                                setOpen(false)
                                run()
                            }}
                        >
                            <Icon icon={icon} size={16} />
                            {l(id)}
                        </button>
                    ))}
                </div>
            </Popover>
        </div>
    )
}
