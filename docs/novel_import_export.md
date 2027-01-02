# Import and export in Story Studio

Bring a manuscript or an outline into Story Studio, download the book in a format you can share, or back up a whole novel and restore it later.

| | |
|---|---|
| **Open it** | Import or restore: sidebar → **Create** → **Novels** → **Import manuscript**, or `#/gallery/stories`. Export or back up: open a novel → **Book options** → **Export** or **Back up novel** |
| **Who can use it** | Accounts with the **Story Studio** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Story Studio](novel.md), [Planning and review](novel_planning.md), [AI writing](novel_ai.md), [Offline writing](novel_offline.md), [Workspaces](workspaces.md) |

| You want to | Use |
|---|---|
| Turn a finished or half-written file into a novel | **Import manuscript** |
| Add a plan of chapters and scenes to a novel you have open | **Import outline** |
| Read, print or send the book | **Export** |
| Keep a backup that can become a novel again | **Back up novel** |

All of them need a connection. An archived novel keeps **Export** and **Back up novel** in its menu, but you cannot add an outline to it. You cannot import or restore into an archived workspace.

## Import a manuscript

An import always creates a new novel in the current workspace. Nothing is saved until you choose **Create novel**.

1. In **Novels**, choose **Import manuscript**, then **Choose a file**.
2. Under **How to divide it**, set **Chapters start at**. **Detect from headings** chooses the level for you, or you can pick a heading level from 1 to 6. Headings above that level become parts. Headings below it stay inside their scenes.
3. Keep or turn off **Start a new scene at each scene break**. When it is on, lines such as `***` or `#` and horizontal rules divide scenes. When it is off, they stay in the scene as dividers.
4. Check **This import creates**: the number of parts, chapters and scenes, the words, and the language if the file gives one. Open **Outline** to see every title with the start of each scene.
5. Read **What the conversion changes**.
6. Correct the **Novel title** if you need to and choose **Create novel**. The novel opens.

| Format | File |
|---|---|
| Markdown | `.md`, `.markdown` |
| Plain text, saved as UTF-8 | `.txt`, `.text` |
| Word | `.docx` |
| EPUB | `.epub` |
| OpenDocument text | `.odt` |
| RTF | `.rtf` |

A file can be up to 10 MB, or 64 MB once unpacked, and can create up to 2,000 chapters and 20,000 scenes. PDF files, older Word files (`.doc`), password-protected files and EPUB books with DRM cannot be imported.

### What an import does not keep

**What the conversion changes** counts everything that the novel does not keep as it was in the file:

| The file has | In the novel |
|---|---|
| Images and drawings, footnotes, comments, embedded documents, its own table of contents | Left out |
| Ruby reading aids (small pronunciation notes) | Left out. The base text stays |
| HTML tags | Removed |
| Tables, code, links with an unsupported address | Kept as plain text |
| Line breaks inside paragraphs | Joined |
| Titles longer than 255 characters | Shortened |
| Tracked changes | Accepted: inserted text stays and deleted text goes |

If there is nothing to report, it says that everything in the file is kept. Front and back matter found in the file, such as a dedication or a glossary, keeps its role. You can change it later under **Export section** in the chapter's details.

### Find the original file again

The original file is kept with the novel. Open **Book options** → **Book details** → **Creation sources** to see the name of the file and the date of the import, read the report again and choose **Download original file**.

## Add an outline to the open novel

An outline adds planning only: titles, synopses and planned beats, which are short notes on what should happen in a scene. The new scenes start empty and your manuscript does not change.

1. In the **Contents** panel, choose **Import outline**.
2. Paste the text, or choose **Open a file…** for a Markdown or plain-text file.
3. Under **Chapters are**, keep **Detect from headings** or pick the heading level of your chapters.
4. Under **Chapters without a part go to**, choose a part of the novel or **No part (top level)**. Parts that come with the outline go at the end of the novel, each with its chapters.
5. Check **What will be added** and clear the chapters you do not want.
6. Choose the button at the bottom, which says how many chapters it adds. The first new chapter opens.

| In the outline | Becomes |
|---|---|
| A heading above the chapter level | A part |
| A heading at the chapter level, or a line that starts with "Chapter" | A chapter |
| A heading one level below, or a list item | A scene |
| A deeper heading, or a nested list item | A planned beat |
| Text under a heading | Its synopsis |

A chapter without scenes gets one empty scene. Scenes listed before the first chapter go into a chapter called "Opening". A title longer than 255 characters is shortened, and its full text becomes the synopsis. Paragraphs before the first heading and code blocks are left out. The preview says when any of this happens.

An outline can have up to 500,000 characters, 50 parts, 500 chapters, 5,000 scenes and 100 beats in each scene. The whole addition is one change: choose **Undo** in the same window, or reverse it later from the [organization history](novel.md#organize-parts-chapters-and-scenes). A chapter plan from the [writing assistant](novel_ai.md#review-what-it-proposes) opens in this window too. If an AI suggestion is waiting for your decision, accept or decline it before you add an outline.

## Export the book

**Export** downloads one file with the whole novel in reading order. Only text saved in your account is included.

1. Choose the **File**: the manuscript, or one of the three companion files.
2. Choose the **Format**.
3. Choose what goes in.
4. Read **This file holds**: scenes, chapters, words, size, file name, and the scenes left out with the reason.
5. Choose **Download**, or **Build in background** for a long book.

| File | What it holds |
|---|---|
| **Manuscript** | The novel, ready to read or send |
| **Review notes** | Your personal notes on the exported scenes, each with the passage it marks. Bookmarks and notes in the Trash stay out |
| **AI changes** | Every AI suggestion you accepted into the exported scenes: the command, your request, the scene's word count before and after, and the accepted text |
| **Style sheet** | The writing settings, style guide, conventions, examples and character voices |

| Format | Good for |
|---|---|
| **Word (.docx)** | Editing and sending, with real headings, lists and links |
| **EPUB** | Ebook readers. Each chapter opens on a new page, with a table of contents. The novel's synopsis becomes the book's description |
| **Markdown** | Keeping bold, italics, links, quotes and lists in a plain file |
| **Plain text** | Text only, without formatting |
| **PDF** | Printing, with the page layout you choose. Headings become bookmarks |

All four files can be made in any of these formats.

### Choose what the manuscript includes

| Option | At the start | Effect |
|---|---|---|
| **Title page** | On | The novel title opens the file |
| **Contents page** | Off | Lists parts and chapters with links, after the title page. Word, EPUB and PDF |
| **Part titles**, **Chapter titles** | On | Each part or chapter opens with its title |
| **Scene titles** | Off | Shows the scene title in place of a scene break |
| **Include archived scenes** | Off | Adds archived parts, chapters and scenes |
| **Start parts and chapters on a new page** | On | Word and PDF |

With a contents page, Word asks to update the file when you open it. Accept, so that the page numbers appear. In LibreOffice, choose Update index. In a PDF the entries are links without page numbers.

Scenes in the Trash, scenes merged into another one, and those with **Include in export** set to **Exclude** are always left out. The manuscript also leaves out beats, highlights and personal notes, and shows Codex mentions as plain names.

A chapter whose **Export section** is front matter, such as a dedication, goes before the main text. Back matter, such as an afterword, goes after it. Copyright, dedication and epigraph pages have no heading. You set the section in the chapter's details.

**Add a glossary from the Codex** lets you choose up to 200 Codex entries that are on. Each becomes a term with the first paragraph of its description, in alphabetical order, at the back of the book. Check the definitions before you share the file, because descriptions can hold private notes or spoilers.

The review notes and AI changes files can also include archived scenes. Review notes can include resolved notes, marked as resolved.

### Set the page for a PDF

| Setting | Choices | At the start |
|---|---|---|
| **Page size** | Trade paperback (6 × 9 in), Digest (5.5 × 8.5 in), A5, A4 or US Letter | Trade paperback |
| **Margins** | Narrow, Normal or Wide | Normal |
| **Typeface** | Serif or Sans serif | Serif |
| **Text size** | 9 to 16 pt | 11 pt |
| **Line spacing** | Single, 1.5 lines or Double | 1.5 lines |
| **Page numbers** | On or off. The title page and the first page of a part have none | On |
| **Justified text** | On or off. Off aligns the text to the left | On |

### Build a file in the background

**Build in background** makes the file from the summary on screen while you keep writing, even if you close the window. Come back to **Export** to find it in the list of files, with its state, its size, a log and a **Download** button.

The newest 5 files stay ready. Older ones are removed, but their log stays. You can cancel a build, and try a failed or canceled one again while the novel has not changed. Up to three files can build at the same time.

## Back up a novel

**Back up novel** makes a project package, a `.mwnovel` file that Story Studio can turn back into a novel. Choose what it includes, check **The package holds** and choose **Download package**.

| Always included | Your choice |
|---|---|
| Every part, chapter and scene, also archived and trashed ones | **Comments and bookmarks**. Starts on |
| The novel's settings | **Planning**: revision tasks, story facts and the stash. Starts on |
| Its Codex entries | **Scene history**: every saved revision of every scene. Starts off and makes the file larger |

The package contains only saved work, so changes that are still on a device stay out until they are saved. It refers to the cover image but does not contain it. A package can be up to 64 MB. If yours is larger, leave out the scene history.

## Restore a backup

1. In **Novels**, choose **Import manuscript**, then **Choose a file**, and pick the `.mwnovel` file. The window changes to **Restore a backup** and checks the package.
2. Review what it holds, and change the **Novel title** if you want.
3. Under **Restore**, turn off what you do not need. Anything the backup was made without shows **Not in this package**. Without the scene history, each scene starts a new history from its current text.
4. Choose **Restore novel**. The novel opens.

A restore creates a new novel in the current workspace, and nothing in your library changes. To restore into another workspace, switch to it first. Restoring the same package twice makes two novels. Archived and trashed items come back as they were. The cover returns only if its image is in that workspace.

## If something changes or fails

- **The file or the novel changed after the preview.** The action stops and shows a new summary. Check it and try again.
- **A file or a backup cannot be read.** The message gives the reason, such as damage, a password, text that is not UTF-8, or a backup made by a newer version of the app.
- **One scene is too large, or there are too many chapters or scenes.** Add headings or scene breaks, or change how the file is divided.
- **The export holds nothing.** For a manuscript, check archived scenes and the **Include in export** setting of each part, chapter and scene. The other files need at least one note, accepted suggestion or style entry.
- **PDF is not available.** The other formats still work.

A failed import saves nothing. A failed export or backup never changes your writing.

---

[Wiki home](README.md) · Source: [`src/features/novel/components`](../src/features/novel/components/)
