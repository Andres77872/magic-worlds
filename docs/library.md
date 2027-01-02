# Library and collections

The Library holds all your cards: characters, personas (who you play), worlds, items and adventures. It shows the cards of the open [workspace](workspaces.md) and lets you search them, group them in collections, and create or import more.

| | |
|---|---|
| **Open it** | Sidebar → **Library**, or `#/library` |
| **Who can use it** | Every signed-in account. Adventure cards need the **Adventures** permission, and importing needs **Community card sharing**. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Cards](cards.md), [Workspaces](workspaces.md), [Sharing and Community](community.md) |

## What the page shows

The name of the open workspace is above the title. Collections come first, then the cards of every type, newest first. A line above them counts both.

Each card shows its image, its type and its name. It can also show:

- its description. In a grid, a card without one shows its trigger words instead, the keywords that bring it into a chat. The **List** layout shows both
- on an adventure, the name of its world and up to three labels, such as a category or a trigger word
- a detail such as the race of a character or the type of a world
- the collection it is in, with **+1**, **+2** and so on when it is in more
- its version number, and **Draft** when it has changes that are not published
- **Default**, on your default persona
- how much it is used, for example "Used in 2 sessions · 1 story"

Click a card to open it in its editor. Click an adventure to begin it. The card's menu has the other actions: see [Cards](cards.md). A right click on the card, or holding a finger on it, shows those actions together with the [share options](community.md) and, if the card has a theme song, the options to play or download it. Characters have **New chat** on the card, and **Call** with the Voice calls permission.

The top of the page can also have these buttons:

| Button | What it opens | Permission |
|---|---|---|
| **Group chat** | A new [group conversation](chats.md). Not shown inside a collection | Group chats |
| **Ask the assistant** | The [General assistant](assistants.md) | App assistant |
| **Device novel copies** | The [novels kept on the device](novel_offline.md) | Story Studio |

## Find a card

| Control | What it does |
|---|---|
| Search | Finds collections by name or description, and cards by name or trigger word. Up to 200 characters |
| **Card type** list | **All types**, **Character**, **Persona**, **World**, **Item** or **Adventure**. Collections stay visible |
| **Only uncollected** | Shows only the cards that are in no collection. Not shown inside a collection |
| Layout buttons | **Large grid**, **Compact grid** or **List**. Community, Lorebooks and Novels use the same choice |

- Click a trigger word on a card to search for it.
- Search covers the open workspace only.
- The page loads 24 cards at a time. More load as you scroll, or with **Load more cards**.
- The address keeps the search, the filters and the open collection, so you can bookmark a view.

## Collections

A collection is a group of cards of any type, for example the cast of one story. A card can be in several collections and always stays in the Library.

### Create, edit and delete

- To create a collection, choose **New collection** in the **Collections** section or in the **New** menu, outside any open collection.
- To change one, open its menu and choose **Edit collection**.
- To delete one, choose **Delete collection** in the same menu and confirm. Only the collection is removed. Its cards stay.

The **Name** is required, with up to 160 characters. The **Description** is optional, with up to 2,000, and the search also looks in it.

### Inside a collection

Click a collection to open it. It starts with no search and all types.

- Search looks only in that collection. If it finds nothing, **Search entire library** repeats the search in the whole Library.
- A row of buttons shows all your collections, so you can go from one to another.
- To go back, click **Library** above the row, or **Back to library** on a phone. If you opened the collection from the Library, your search and filters are still there.

### Add and remove cards

| Way | How |
|---|---|
| One card | Card menu → **Add to collection**, choose one or more collections, then **Add** |
| Several cards | [Select them](#select-several-cards), then **Add to collection** |
| Dragging | Drag a card onto a collection. If you drag one of several selected cards, all of them go |

The window marks the collections a card is already in. **New collection** in that window creates one and puts the cards in it.

To take cards out, open the collection and use **Remove from this collection** in the card menu or in the selection bar. You can also drag them onto **Remove from** and the collection name. Removing never deletes a card.

## Create a card

Choose **New** at the top of the page, then **Character**, **Persona**, **World**, **Item** or **Adventure**.

The card is saved in the open workspace. If a collection is open, the card also goes into it. The editor says so before you save, for example "Will be saved in My novel / Villains".

After you save a new card, you return to the same place in the Library with the card highlighted. If the search or filters hide it, a notice offers **View card**.

**Duplicate** in the card menu follows the same rule: inside a collection, the duplicate joins that collection.

## Import a card

Import a card that another person shared through a link:

1. Choose **New** → **Import card**.
2. Paste the link in **Shared card link**. The window says where the copy goes: the open workspace and, if one is open, the collection.
3. Choose **Preview** and look at the card.
4. Choose **Import**.

The copy is yours. If you already imported that card, Reverie asks before it makes another copy, and **Open existing** takes you to the one you have. You can also import from [Community](community.md#import-a-copy).

## Select several cards

Choose **Select**. In this mode, a click selects a card instead of opening it.

| Action | What it does |
|---|---|
| **Select this page** | Selects all the cards loaded so far, in place of the earlier selection |
| **Clear** | Empties the selection |
| **Add to collection** | Puts the cards in one or more collections |
| **Remove from this collection** | Inside a collection, takes them out of it |
| **Copy to workspace** | Copies up to 20 cards to another workspace |
| **Done** | Leaves selection mode |

The selection stays when you change the search or the filters. It is cleared when you open another collection, switch workspace, or add or remove the cards.

## Copy cards to another workspace

1. Choose **Copy to workspace** in a card's menu, or in the selection bar for several cards.
2. Choose the **Destination workspace**. Archived workspaces are not listed.
3. If you want, choose collections of that workspace under **Add copies to collections**.
4. Choose the copy button, for example **Copy 3 cards**. The panel stays open until the copy finishes.
5. **View copies** opens the Library of the other workspace. **Copy again** makes another set.

| | What happens |
|---|---|
| Version | The published version of each card is copied. Drafts that are not published stay behind |
| Lorebooks | Attached [lorebooks](lorebooks.md) and their linked resources are copied too |
| Later edits | The copies are independent. An edit in one workspace does not change the other |
| Personas | A copy is never a default persona. A character keeps the link to its default persona only if you copy that persona too |

You can copy up to 20 cards at a time. All the cards are copied, or none. If something fails, the panel says **Nothing was copied** with the reason and offers **Try again**. If the connection drops, trying again does not repeat a copy that already finished.

If you have no other workspace in use, the panel asks you to create one first.

## Empty and read-only views

| You see | Meaning |
|---|---|
| **No cards here yet** | The workspace has no cards. Create one or copy one from another workspace |
| **This collection is empty** | Add cards to it, or choose **Browse library** |
| **No matching cards in this workspace**, or in the collection | The search or filters hide everything. Nothing was deleted. Choose **Clear filters** |
| **This collection no longer exists. Its cards are still in your library.** | It was deleted. **Back to library** takes you out of it |
| **Could not load cards.** or **Could not load collections.** | Choose **Try again** |
| A notice that the workspace is archived | You can browse, download and copy cards out. Clicking an adventure opens it instead of beginning it. To change anything, [restore the workspace](workspaces.md#archive-and-restore) |

Without an account, the page invites you to sign in.

---

[Wiki home](README.md) · Source: [`src/features/library`](../src/features/library/)
