# Lorebooks

A lorebook is a collection of facts about your fiction. Each fact is an entry with its own keywords, and the AI receives its text when a keyword appears in a chat or an adventure.

For example, the entry "The glass market" has the keyword "glass market" and the text "A night bazaar under the Aurelian Bridge. Traders accept memories as payment." When somebody mentions the glass market, the AI knows what it is. The rest of the time the text takes no room.

| | |
|---|---|
| **Open it** | Sidebar → **Assets** → **Lorebooks**, or `#/gallery/lorebooks` |
| **Who can use it** | Accounts with the **Lorebooks** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Lorebook resources](resources.md), [Character chats](chats.md), [Adventures](adventures.md), [Assistants](assistants.md), [Workspaces](workspaces.md) |

## Find and open a lorebook

The **Lorebooks** page lists the books of the current workspace. Search by name, tag or key (a key is a keyword), or select a tag on a book to search for it. Switch between **Large grid**, **Compact grid** and **List**.

Each book says **enabled** or **disabled**, has a **Draft** mark when it holds saved changes that are not published, and shows these counts:

| Count | Meaning |
|---|---|
| **Entries** | Entries that are on, out of all entries |
| **Keys** | Keywords in the whole book |
| **Resources** | Resources with up-to-date metadata (the summary and keywords that a chat uses), out of all resources. Needs the **Lorebook resources** permission |
| **Targets** | Places where the book is attached |

Select a book to open it in Lorebook Studio. Its menu has **Edit**, **Add resources** and **Delete**. **New lorebook** opens an empty book.

In an archived workspace you can open, search and test books, but not change them.

## Find your way around the studio

The name of the book is at the top. Select it to change it. Beside it, **Saved** or **Draft** tells whether there are edits to save, and a second mark says **No issues** or counts them. Select the count to go to the next issue.

| Tab | What it is for |
|---|---|
| **Entries** | Write the entries: the list on one side, the open entry on the other |
| **Where it is used** | Attach the book to cards, chats and adventures. A warning sign on the tab means that the book is not attached anywhere |
| **Resources** | Add longer sources. Needs the **Lorebook resources** permission. See [Lorebook resources](resources.md) |
| **Test** | Check which entries a text activates, and compare your draft with the saved version |
| **Settings** | Description, tags and the values for the whole book |

On a small screen, **Back to the entries** returns from the open entry to the list.

**Copilot**, in the top bar, suggests entries, completes the open one and reviews the book. See [Assistants](assistants.md).

## Add entries

Open the **New** menu in the entry list.

| Option | Result |
|---|---|
| **Blank entry** | One empty entry |
| **Several from a text…** | One entry for each heading of a text you paste, without AI |
| **Ask the copilot…** | The copilot suggests entries and you choose which ones go in |
| **From a card…** | You choose up to 6 cards and the copilot suggests entries from what they say |

With **Several from a text…**, a heading is a line that starts with `#`, and the keywords of each entry come from its title. Text before the first heading, or a text without headings, is offered paragraph by paragraph, without a title and unchecked. Check what you want before you add it. Nothing is shortened.

The list groups the entries by type and shows an estimate of the tokens in each one. A token is the unit that measures text for the AI, about four characters. Search by title, type, keyword or text, or turn on **Only with notices** to see the entries with something to fix. **Select** lets you **Turn on**, **Turn off** or **Delete** several entries at once.

## Write an entry

| Setting | What it does |
|---|---|
| **Title** | Names the entry. Up to 255 characters |
| **Type** | Groups the entry in the list: Character, World, Faction, Place, Item, Rule, Secret, Quest, State, Relationship or Other |
| **Active** | An entry that is off never activates |
| **Text the AI receives** | The fact itself |
| **It activates when the chat mentions** | The keywords: words or phrases. Press Enter after each one. The studio suggests some from the title. Without keywords the entry never activates |
| **Test** | Type a line from the chat to see whether this entry alone would activate, and why not |

**Write**, beside an empty text, asks the copilot to write it. The entry needs a title. **Shorten** asks for a shorter version, which waits until you accept it. The entry menu has **Duplicate** and **Delete this entry**.

### Activation options

This row under the entry is folded. Its summary shows the current choices.

| Setting | What it does |
|---|---|
| **When it activates** | How the keywords and the extra words combine. See the next table |
| **Extra words** | A second list of words, which the condition can require or use to block the entry. It appears when the condition uses it |
| **Whole words** | On, a keyword does not match inside a longer word. Off, "port" also matches in "portal" |
| **Tell capitals apart** | On, "Rose" and "rose" are different keywords |
| **Use the book's values** | The entry follows the book for the two settings above. Entries you add start this way |

| Condition | The entry activates when |
|---|---|
| **Any keyword** | One keyword appears. Extra words are ignored |
| **Every keyword** | All the keywords appear. Extra words are ignored |
| **A keyword and any extra word** | A keyword and at least one extra word appear |
| **A keyword and every extra word** | A keyword and all the extra words appear |
| **Not if an extra word appears** | A keyword appears and no extra word does |
| **Not if every extra word appears** | A keyword appears, unless all the extra words do too |

### For experts

This folded row is inside the activation options.

| Setting | What it does |
|---|---|
| **The keywords are regular expressions** | Treats each keyword as a search pattern: `dragons?` finds "dragon" and "dragons". A pattern that takes too long to check leaves the entry out |
| **Entry token cap** | The most tokens the text may have. An entry over its cap is left out. Empty means no cap |
| **Position** | Places the text in one of four groups of the lore the AI reads: **First group**, **Second group**, **Third group** or **Last group**. New entries go in the second |
| **Order and priority** | Two whole numbers, **Insertion order** and **Priority**. A new entry takes its order from its place in the book and has priority 0 |

## Fix what the studio points out

A notice appears under the field it is about. One about a keyword offers **Remove it** and **Edit it**. Errors stop you from saving:

- The book has no name, or the name is over 255 characters.
- An entry has no text, or its title is missing, is over 255 characters or has spaces at either end.
- A regular expression is not valid, or a number is not a whole number in range.
- A resource, or all of them together, is over the size limit. See [Formats and sizes](resources.md#formats-and-sizes).

Warnings let you save. They cover a book without entries or resources, an entry without keywords, a keyword of one or two characters, a keyword that two entries share, a text over about 220 tokens, and a condition that needs extra words and has none.

## Set the values of the book

These are in the **Settings** tab, together with **Description** and **Tags**.

| Setting | What it does | Starts as |
|---|---|---|
| **Book active** | A book that is off never activates, even where it is attached | On |
| **How much text from this book fits in each reply** | The token budget. Entries that do not fit are left out of that reply | 1,200 tokens |
| **Activated entries can activate others** | The text of an active entry is also searched for keywords | Off |
| **How many times it can chain** | The most rounds of chained activation | 8 |
| **Whole words** | The value for the entries that follow the book | On |
| **Tell capitals apart** | The value for the entries that follow the book | Off |

## Save a draft and publish it

The first **Save** creates the book and publishes it. After that, your edits go to a private draft:

1. Select **Save draft** to keep your edits.
2. Select **Publish** when chats should use them. The button appears once there is a saved draft, and works when there are no unsaved edits.

| Where | What it uses |
|---|---|
| Lorebook Studio | Your draft |
| A chat or adventure with a linked book | The published version |
| A chat or adventure with a snapshot | The copy made when the book was attached |
| A novel | Its own copy. You review changes from its Codex, the collection of references of the novel. See [AI writing in Story Studio](novel_ai.md) |

Edits you have not saved stay in this browser tab. When you come back to a saved book, a message says that they were restored.

To drop edits, open **More actions**:

- **Discard draft** removes the saved draft and the unsaved edits. The published book stays as it is.
- **Compare latest saved version**, then **Replace local draft with saved book**, drops only the edits you have not saved.

## Resolve changes made elsewhere

If another tab or app saved the book, the studio opens **Compare latest saved version** when you save. It shows the fields where the two copies differ.

- **Keep non-conflicting edits in draft** joins both. It appears when they did not change the same fields.
- **Replace local draft with saved book** drops your edits.

If you close the comparison, your edits stay, but you cannot save or publish until you choose. Open it again from **More actions**.

If the published book changed after you started the draft, for example because a story added a fact, select **Update draft** to bring the changes in. You cannot publish until you do. If both changed the same fields, choose between **Keep my draft** and **Discard draft**.

If a connected app proposes a change to the book, a notice in the studio offers **Review**. See [Connected apps (MCP)](mcp.md).

## Attach a book

No chat or adventure uses a book until it is attached. Save a new book first, then open **Where it is used**:

1. Choose the **Target**, which decides where the book is active: **Global**, **Character**, **World**, **Adventure template**, **Adventure session** or **Character chat**.
2. Search for the card, chat or adventure and choose it. **Global** does not ask for one.
3. Choose the **Mode**.
4. Select **Attach target**. The attachment is saved at once and does not wait for you to publish.

| Mode | What it does |
|---|---|
| **Linked** | Follows the book each time you publish it |
| **Snapshot** | Keeps a fixed copy of the published book |

A snapshot needs a book without unsaved edits. If some resources have no up-to-date metadata, generate it or turn on **Create the snapshot without pending or outdated resources**.

The tab lists every attachment and lets you delete each one. A snapshot says **Source changed** when the book is different from the copy. With the **Story Studio** permission, **Novels using a copy** lists the novels that hold copies of entries.

### Attach from a chat or an adventure

1. Go to the details panel, to the left of the conversation. On a small screen, open it from the top bar: **Character details** or **Adventure details**.
2. In **Lorebooks**, select **Add lorebook**. The section appears once the chat or adventure is saved.
3. Choose one or more books. Turn on **Pin the saved version** to attach a snapshot, or leave it off to follow the published book. Generate any pending metadata of a book before you pin it.
4. Select the add button, which shows how many books you chose.

The list shows the books attached to this chat or adventure, each one marked **Linked** or **Snapshot**. Select a name to preview the book in a floating window, or remove it from the same row.

Words that match a keyword of these books are underlined in the conversation and in the message box. Ctrl-click or Cmd-click one to read its entry. On a touch screen, tap it in the conversation.

## Test which entries activate

In the **Test** tab, write a sample message and select **Run preview**. It checks that message against this book only. You see how many entries activate and how many are skipped, the tokens used, the words that matched, the reason for each skipped entry and the text the AI would receive.

**Compare in context** checks the same message in two versions of the book, the **Saved version** and **With this draft**:

1. Choose **This book only**, a **Character chat** or an **Adventure**. If the book is not attached there, the test simulates adding it.
2. Select **Compare versions**.

In the result, **Go to entry** opens an entry of your draft. **Prepare a question for the assistant** writes the decisions about this book in the message box of the copilot, for you to send.

To keep a message as a test, choose the **Expected entry** and whether it **Should activate** or **Should be excluded**, then select **Save private test with book**. It becomes part of the book when you save. Later, select the test and compare again to see **Passed** or **Check result**.

The comparison is a simulation with the budgets of the books. The chosen model and the history it reads can change the result of a real reply.

## Guide what a session remembers

A session is one chat or one adventure. Its **Session memory** is below the attached books, in the details panel, and belongs to that session only.

**History** sets which messages are checked for keywords: **Current turn only**, **Include my earlier messages** or **Include my earlier messages and replies**. In a character chat, **Include my persona's books** also uses the books of your persona.

To add something to remember, open **Confirm for this session**. Write **Who or what**, **Property** and **Value**, such as "Seal", "keeper" and "Eve", and choose the **Memory type**. Then select the **Confirm for this session** button.

| Memory type | What the AI does with it |
|---|---|
| **Confirmed fact** | Receives it in every reply |
| **Character claim** | Receives it in every reply. Use it for a character's version of the events |
| **Private author note** | Never receives it |

- **Only for the next completed reply** uses a fact or a claim once.
- In an adventure, **Depends on** ties an item to another active fact or claim.
- **Undo** withdraws an item. It first shows how many facts depend on it.
- **Propose for a book** turns a confirmed fact into an entry. Choose the book and select **Prepare draft**. The entry opens in the studio for you to edit, save and publish.

Each item shows its type and its state, such as **Active**, **Used** or **Prerequisite missing**. Only active facts and claims reach the AI.

## See the lore of a reply

Open **Lore for this reply** under a reply of the AI. It lists the books that took part and the entries that were considered, each with:

- its order and estimated tokens
- the words that matched, and where: **Current message**, **History** or **Recursion**, which means the text of another entry
- the reason, if it was skipped, such as **No matching key** or **Exceeds book budget**

If a reply has no record, the panel says so.

From here you can also:

- **Mute** a book for this session. **Unmute** it here or in **Session memory**.
- **Record a fact from this reply**. If the reply used an entry of type State, the fact can replace it in this session.

## Delete a lorebook

On the **Lorebooks** page, open the menu of the book and select **Delete**. After you confirm, the book is removed with its entries and its attachments. This cannot be undone.

To delete one entry, use the menu of that entry. Your chats change when you save and publish.

---

[Wiki home](README.md) · Source: [`src/features/lorebook`](../src/features/lorebook/)
