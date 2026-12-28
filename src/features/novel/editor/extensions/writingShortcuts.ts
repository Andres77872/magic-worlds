import { Extension, type Editor } from '@tiptap/core'
import { Selection, TextSelection } from '@tiptap/pm/state'

/** Synchronize the document selection before a following Enter can split
 * the old paragraph. A trailing Beat is not an editable text position. */
function moveToProseEnd(editor: Editor, extend: boolean) {
    const { doc, selection, tr } = editor.state
    const end = Selection.findFrom(doc.resolve(doc.content.size), -1, true)
    if (!end) return false
    const target = extend ? TextSelection.between(selection.$anchor, end.$head) : end
    editor.view.dispatch(tr.setSelection(target).scrollIntoView())
    // A click immediately after reopening can move the DOM caret before
    // ProseMirror observes it. An equal selection skips its normal DOM sync.
    if (target.eq(selection) && editor.view.hasFocus()) editor.view.focus()
    return true
}

/**
 * The prose's own AI shortcuts. Mod-Enter opens the beat composer at the cursor; Mod-Shift-Enter asks for a completion
 * (A27) while completions are on, and otherwise opens the composer too. They have to be keymaps: the view cancels a real
 * Enter before the editor shell sees it. The extension runs before StarterKit's hard break, which also binds Mod-Enter;
 * each handler declines when it does not apply, so Regenerate during review still answers Mod-Enter.
 */
export function createWritingShortcuts({ onBeat, onCompletion }: { onBeat: () => boolean; onCompletion: () => boolean }) {
    return Extension.create({
        name: 'manuscriptWritingShortcuts',
        priority: 1000,
        addKeyboardShortcuts() {
            return {
                'Mod-End': ({ editor }) => moveToProseEnd(editor, false),
                'Mod-Shift-End': ({ editor }) => moveToProseEnd(editor, true),
                'Mod-Enter': () => onBeat(),
                'Mod-Shift-Enter': () => onCompletion() || onBeat(),
            }
        },
    })
}
