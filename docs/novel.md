# Story Studio

Story Studio is the novel editor. It is available to accounts whose access group grants `novels`. It works for one author: there is no shared editing, presence, invitation or reviewer access.

The server contract is in the API repository: `docs/api_usage/stories.md` for novels and `docs/api_usage/assistant.md` for the assistant. Writing without a connection is described in [Offline writing](novel_offline.md). Workspace rules are in [Workspaces](workspaces.md), and model choice is in [Models and voices](models_and_voices.md).

## What it has

- **Structure.** A novel has optional parts, chapters and scenes. Each scene is an independent document with its own revisions. Scenes and chapters can be split, merged, copied, archived, trashed and restored. Organization changes have their own undo history.
- **Views.** Write shows one scene. Plan shows a board, a timeline, a matrix, facts and summaries of the saved outline. Review shows revision tasks and the stash, the one place for cut text and alternative takes.
- **Saving.** Every save checks the revision it was based on. When the account version changed, both versions are kept until the author chooses. Named snapshots freeze the whole manuscript.
- **AI in the scene.** AI Beat writes at a chosen place from an instruction. Inline commands continue, rewrite, expand, condense, describe or critique. Every result is a suggestion until the author accepts it.
- **Assistant.** A conversation bound to one novel. It answers with cited sources, or proposes changes that the author reviews and applies.
- **Codex.** Frozen copies of library cards and lorebook entries used as story context. Library changes are offered for review, never applied by themselves.
- **Import and export.** Import reads Markdown, plain text, Word (`.docx`), EPUB, OpenDocument (`.odt`) and RTF into a new novel, with a report of what it could not keep. Export writes Word, EPUB, PDF, Markdown and text, plus companion files for review notes, AI changes and the style sheet. A `.mwnovel` package backs up one novel and restores it as a new one.

## Keyboard and focus

The app has no screen that lists all of these. `Mod` is Ctrl, or Cmd on a Mac.

| Keys | Action |
|---|---|
| `Mod+S` | Save now. While a suggestion is open, a notice asks to accept or decline it first |
| `Mod+F` | Find in the scene. Enter and Shift+Enter move between matches, Escape closes |
| `Mod+Shift+F` | Focus mode on or off |
| `Mod+Enter` in the prose | Open AI Beat at the cursor. While a suggestion is under review, regenerate it |
| `Mod+Enter` in an AI Beat field | Write, or accept the text shown |
| `Mod+Shift+Enter` | Ask for a completion when completions are on, otherwise open AI Beat |
| `Mod+End`, `Mod+Shift+End` | Move or select to the end of the prose |
| `Mod+K` | Link |
| `Mod+Shift+H` | Highlight |
| `Alt+Enter` | Details of the reference at the cursor |
| `Alt+Shift+Up`, `Alt+Shift+Down` | Move the current block |
| `Mod+Z` | Undo. While a suggestion is open, reject it |
| `Mod+Y`, `Mod+Shift+Z` | Redo. Blocked while a suggestion is open |
| Escape | Stop or reject the open suggestion. Leave focus mode when nothing else uses the key |
| `/` and `@` | Command menu and references |

Rules that new controls follow:

- Tab moves focus. It never accepts a suggestion.
- A panel returns focus to a visible control when it closes.
- Anything that can be dragged also has a menu or keyboard action.
- The layout follows the width of the studio, not of the window.
- Ember marks actions of the author. Arcane marks AI.

## Known limits

**Editor**

- The undo stack belongs to the open scene. It is lost when the scene changes or the page reloads.
- Find matches literal text, with an option for letter case. It does not normalize Unicode.
- Word counts use English word segmentation for every language, in the client and on the server.
- Smart quotes offer straight, curly and angle styles only.

**Planning**

- A saved fact cannot be edited. It can be approved, rejected or trashed.
- Tasks, facts and the stash load the 500 most recently changed items of each kind.
- The timeline and the matrix draw every scene, so they slow down in very long novels.
- Conflicts are checked between approved facts. They are compared with the Codex only inside a library review.

**AI**

- Finding passages for the assistant matches words. It does not find a paraphrase.
- A second open tab does not refresh the assistant's conversation list until a conversation is selected again or the page reloads.

**Import, copies and packages**

- An outline is added to the open novel. It cannot create a novel or match existing chapters, and it reads Markdown and plain text only.
- Copies of a novel, chapter or scene leave out tasks, facts and the stash. A restored package keeps them.
- A package leaves out images, generation history, conversations, snapshots and organization history.

**Not checked.** No screen reader session, keyboard-only pass, 200 % or 400 % zoom, physical phone or low-end device has been tried. Exported files have not been validated with EPUBCheck or opened in Microsoft Word or an e-reader.

## Not built

**AI**

- Inline AI has its own context and review path. It sends whole scenes instead of cited passages and shows no preview before sending. Stop cancels the browser request and gives no receipt.
- AI Beat does not read the scene's synopsis, planned beats or goal. The author can insert a planned beat by hand.
- Continue works at the cursor only. There is no action for the end of the scene.
- Expand and Condense take no length target.
- The assistant can change point of view and tense, but not narrative distance or voice.
- Takes cannot be compared side by side. AI Beat shows one earlier result at a time and inserts a copy.
- Proposals, revisions and snapshots show no word-by-word difference, and single changes inside a proposal cannot be accepted or rejected.
- Accepted AI text is not marked in the scene, and the revision list does not link to the generation it came from.

**Editor**

- Footnotes, images and tables.
- A page or section break the author can place.
- Character count, reading time and the count of a selection.
- Right-to-left text, a source view and a visible plain-paste command.
- Spaced French quotes, German quotes and dialogue dashes as typing styles.
- A command palette and a list of shortcuts.
- Layout that adapts to the on-screen keyboard of a phone.

**Structure and Codex**

- Dropping a scene at the end of a chapter, or into an empty or collapsed one. Parts cannot be dragged. A drag applies at once, without review.
- The exact text of a merge. The review shows the first 240 characters of each scene.
- Saving an edited outline as a reusable template.
- Links between facts and Codex cards. Subjects are free text.
- A priority setting for Codex entries.

**Delivery**

- Importing a file into an existing novel.
- Export jobs in the shared Tasks drawer. They appear in the export dialog.
- Generating a cover. The cover field picks or uploads an image.
- Publishing to an external destination.
- A sample novel for a first visit.

## Undecided

| Question | Scope | Open points |
|---|---|---|
| Draft branches | Alternative versions of one novel | Is a branch a parallel head or a linked copy? Which canon, facts and tasks does it inherit? |
| External research | Notes from sources outside the novel | Supplied by the author, or fetched by a service with its own budget? |
| Series | Canon and style shared between novels of one author | Can a series span workspaces? The proposal is that a changed entry offers a review and an impact list, and never changes earlier manuscripts or exports |
| Story time and point of view | What a character knows at a scene | Reading order, story time and knowledge are separate. It also needs rules for flashbacks and unreliable narrators |
| One path for AI writing | Inline commands and the assistant | The proposal is one context builder and one review, with the same sources in the preview and in the request |
| Plans with several steps | Work over many scenes | The proposal is to show the plan and its limits first, save each step, and keep finished proposals when a later step fails |
| Read-aloud and dictation | Voice in the editor | Whether to build them, and how they fit the [voice](voice.md) engines |
| Retention | Revisions, Trash, drafts and device copies | How long each is kept, and how much space it may use |
