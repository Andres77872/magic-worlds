# Lorebooks

A lorebook holds background text that reaches the model only when a conversation touches it. Each entry has content and keywords. The API decides which entries fit a turn and adds them to the prompt. The client never adds lore to a message itself.

Lorebooks need the `lorebooks` feature. Resources need `lorebookResources` as well. See [feature availability](FEATURE_STATUS.md). The HTTP contract is in the API repository, `docs/api_usage/lorebooks.md`.

## What exists

| Capability | Behavior |
| --- | --- |
| Books and entries | The studio has five tabs: entries, where the book is used, resources, test and settings. Sections of a pasted text can become entries, one per heading, without AI |
| Drafts | Edits to a saved book go to a private draft. Chats, previews and novels keep reading the published book until the author publishes. Unsaved typing is kept for the browser tab |
| Attachments | A book can be global in its workspace, or attached to a character, a world, an adventure template, a chat or an adventure session |
| Linked or snapshot | A linked attachment follows the published book. A snapshot keeps the version it was taken from. Both modes are offered in the studio and inside a session, where linked is the default |
| Resources | Text and Markdown files, PDFs and web pages can be stored as resources, shared between books or kept inside one |
| Extraction | A model turns a resource into a summary and keyworded snippets, one resource per request. A server can switch extraction off. A resource that is not extracted, or is out of date, adds nothing to a turn |
| Test | The studio shows which entries a sample text activates and why, and compares the saved book with the draft |
| Trace | A reply shows which entries it used, which ones it left out and the reason. An older reply can lack this record |
| Session memory | A chat or adventure can hold confirmed facts, claims by a character and private notes, and can mute a book for that session. Private notes never reach the model |
| Assistant | The copilot reads the book on screen and proposes changes. It never writes the book. See [assistants](assistants.md) |

Main code: [LorebookStudio.tsx](../src/features/lorebook/components/LorebookStudio.tsx), [SessionLorebookPanel.tsx](../src/features/lorebook/components/SessionLorebookPanel.tsx), [SessionContinuity.tsx](../src/features/lorebook/components/SessionContinuity.tsx), [types](../src/shared/types/lorebook.types.ts).

## How a turn chooses entries

One selection serves chats, adventures, calls and the studio's comparison.

**Which books take part.** The global books of the workspace and the books attached to the session, its adventure template, its worlds and its characters. In character chats, group chats and calls, the session can also ask for the persona's books. They are off by default.

**What is scanned.** The current message. A session can also scan the player's earlier messages, or both sides of the conversation.

**Order.** The server considers entries in this order:

1. Entries matched by the current message come before entries matched only by earlier messages.
2. A higher priority comes first.
3. At equal priority, the source decides: session, adventure template, world, character, global.

When the same book is attached more than once, the closest attachment counts. At the same distance a snapshot wins over the live book.

**Budgets.** Each book spends at most its own token budget, 1,200 tokens by default. An entry can have a lower cap of its own. The whole turn has one ceiling: the room that the selected model's input budget leaves. Session facts use that room first. An entry that does not fit is left out whole, never cut, and a later one can still fit.

**Chaining.** When a book allows it, the text of an activated entry can activate other entries of the same book. The setting "How many times it can chain" (`scanDepth`) is the number of passes, and the first pass counts.

**Keywords.** An entry activates only by its keywords. Secondary keywords can require or block a match. A keyword can be a regular expression. One expression gets 25 ms and a turn gets 250 ms. An invalid or slow expression skips its entry, and the trace gives the reason.

**Placement.** The insertion position and order arrange entries inside one block of lore. They are not separate places in the prompt.

**Without the feature.** A turn runs without lore when the account lacks `lorebooks`. Without `lorebookResources` it uses entries only.

## Limits

- Token counts are estimates of about four UTF-8 bytes per token. The model service makes the exact count.
- The test and the comparison use the books' budgets. They do not know the model or the history window of a real turn, so the real selection can differ.
- Activation works by keywords. There is no semantic search and no timed or random activation.
- Storing a PDF or a web page as a resource does not import a lorebook from another app.

## Known defects

- The session panel lists only the books attached to that session. Books inherited from a character, a world or a template, and global books, act on the turn without appearing there.
- A shared resource cannot be detached from a book after the account loses `lorebookResources`.
- The book list returns every entry, attachment and resource of every book, and the app loads all its pages at sign-in. Large libraries pay for it on every start.

## Not built

**Import and export.** A lorebook cannot be moved to or from another app. Nothing has been decided about formats. The proposal on the table:

- Keep the current lorebook model as the internal format and add one adapter per external format, such as Character Card V2, World Info and NovelAI.
- A native export keeps every field.
- Import and export to another format report what was lost. An unknown field is kept in the metadata and reported, not dropped.

Open questions: which formats come first, and what the loss report shows.

## Design decisions

- Activation and prompt construction belong to the API. The studio explains the rules, and the trace of a reply is the record of what was used.
- The triggers of a card are short context keys of that card. Lorebook entries carry their own content, keywords, priority and budget.
- An assistant's change to a book is always a proposal the author reviews.
