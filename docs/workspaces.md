# Workspaces

A workspace is a separate space for your content. Use one for each project, or keep everything in one. The cards, chats and novels of one workspace do not mix with those of another.

| | |
|---|---|
| **Open it** | Sidebar → the workspace name at the top. Archived workspaces are in the account menu → **Your profile** → **Archived**, or `#/profile?tab=archived` |
| **Who can use it** | Every signed-in account. |
| **Related** | [Library and collections](library.md), [Sharing and Community](community.md), [Account and profile](account.md), [Connected apps](mcp.md) |

## What a workspace holds

| Belongs to one workspace | The same in all of them |
|---|---|
| Cards and collections | Profile, [credits and usage limits](credits.md) |
| Chats, adventures and call history | [AI settings](ai_settings.md) |
| [Lorebooks](lorebooks.md) and their resources | Voices in [Voice Studio](voices.md) |
| [Novels](novel.md) | [Notifications](tasks_and_notifications.md) |
| Images and theme songs in [Media](media.md) | Language and display choices |
| Conversations with the [assistants](assistants.md) | |
| Permissions of [connected apps](mcp.md) | |

A card belongs to one workspace. To use it in another, [copy it](library.md#copy-cards-to-another-workspace).

Every account has one default workspace, marked **Default**. You can edit it. It can't be archived or deleted.

## Switch workspace

1. Click the workspace name at the top of the sidebar. If the sidebar is collapsed, click its workspace icon. On a phone, open the navigation menu first.
2. Choose a workspace. The open one has a check mark.

Where you land depends on where you were:

| You were on | You land on |
|---|---|
| Library, Chats, Adventures, Calls, Novels, Lorebooks, Resources or Media | The same page, in the other workspace. The Library opens with no search, no filters and no open collection |
| An editor, a chat, an adventure, Chara Studio or the General assistant | The page set by the [preferred use](#preferred-use) of the other workspace |
| Any other page, such as Home, Community, your profile or AI settings | The same page. Home shows the other workspace |

Each browser tab has its own open workspace. Switching in one tab leaves the others as they are. The browser remembers the last workspace you used and opens it the next time. If it was archived or deleted, the default one opens.

### What a switch does to open work

| Open work | What happens |
|---|---|
| A card with unsaved changes | Reverie asks **Leave without saving?** **Leave** discards the changes and switches. **Keep editing** cancels the switch |
| A novel in Story Studio | Your text is saved first. If it can't be saved, Reverie asks before it discards anything |
| A lorebook with unsaved changes | The changes stay in the browser tab. They come back when you open the book again in that tab |
| A voice call | It ends. Reverie does not ask first |
| Background tasks | They keep running in their own workspace |
| Music | It keeps playing |
| Floating card previews | They close |

If the switch fails, you stay where you were and see **Could not switch workspace** with the reason: the call could not be ended, the other workspace was archived or deleted in the meantime, or the request failed. **Try again** repeats the switch, unless the other workspace is gone.

## Create or edit a workspace

Choose **Create workspace** in the switcher. To change a workspace, choose **Manage workspaces** → **Edit**. The form has:

- **Name**: required, up to 160 characters.
- **Description**: optional, up to 2,000 characters.
- **Preferred use**: the page where the workspace opens.

A new workspace opens as soon as you create it. When you edit one, the form also shows how many cards and collections it has.

### Preferred use

The preferred use only chooses a starting page. It never hides a feature.

| Preferred use | Opens on |
|---|---|
| **Library** | Library |
| **Writing** | Novels, if your account has the Story Studio permission |
| **Roleplay** | Adventures, if your account has the Adventures permission |
| **Sandbox** | Library |

Without the permission, the workspace opens on Library.

The starting page applies when you create the workspace, when you open it from **Archived**, and when you switch to it from an editor, a chat or another page that stays in the earlier workspace.

## Manage workspaces

**Manage workspaces** lists the workspaces in use, with their preferred use. The open one is marked **Current**. Each one has **Edit**, **Archive** and **Delete**, and the others also have **Open**. If you have archived workspaces, the window shows how many, and **View archived** takes you to them.

If a workspace changed elsewhere, for example in another tab, the window says so and loads it again. Repeat your change after that.

## Archive and restore

Archiving puts a workspace away without deleting anything. It leaves the switcher and becomes read-only. In **Manage workspaces**, choose **Archive** and confirm.

- You can't archive a workspace during a voice call in it. End the call first.
- If you archive the workspace you have open, it stays open. The switcher shows it as **Read-only** until you leave it, and **Manage workspaces** offers **Restore**.

To use an archived workspace again, go to **Your profile** → **Archived**. Each one shows the date it was archived and offers:

- **Open read-only**: look at it without restoring it.
- **Restore**: bring it back to the switcher, with editing on.
- **Delete**: remove it for good.

### What read-only means

| You can | You can't |
|---|---|
| Browse, search and read cards, lorebooks, chats, call history and novels | Create, edit, duplicate or delete content |
| Look at a card's versions | Send messages, start chats or adventures, or call |
| Download a card as PNG | Share cards |
| Copy cards to another workspace | Change collections or import cards |

The pages of the workspace show the notice "This workspace is archived. Restore it to create or edit content." with a **Restore** button.

## Delete a workspace

Deleting removes the workspace and everything in it: cards, collections, lorebooks, chats, adventures, novels, and the images and audio made in it. Files that another workspace also uses stay there. This cannot be undone.

1. Choose **Delete** in **Manage workspaces** or in **Your profile** → **Archived**.
2. Type or paste the text shown. It is the workspace name, or its first 30 characters when the name is longer. A button copies it. Capital letters do not matter.
3. Choose **Delete workspace**.

- If the workspace is open, Reverie first switches to the default one. That ends a voice call and asks about unsaved work. If the switch does not happen, nothing is deleted.
- A workspace with an active voice call, for example in another tab, can't be deleted. End the call first.

## Items from another workspace

Tasks, notifications and the music player can show items of a workspace that is not open. Their label says **From** and the name of the workspace, or **From another workspace** when the name is not available.

- When a task or a notification opens something of that workspace, Reverie switches to it, with the same checks as the switcher. If the workspace is gone, a message says so.
- The card of a song opens only while its own workspace is open.

## Links and workspaces

The address of a content page includes its workspace. A reload, a bookmark or the Back button of the browser returns to the right one.

- A link to content in another of your workspaces switches to it.
- A link to a card, chat, lorebook, novel or resource that does not name a workspace opens in the one that holds it.
- A link into a workspace that can't be opened shows **This content isn't available**, with **Go to library** and **Go home**.

To show a card to somebody else, use the [share options](community.md).

## When the service is unavailable

| Message | What it means | What to do |
|---|---|---|
| **Your library is unavailable while the service is updating** | Your workspaces can't be loaded. Your content is safe | Wait. The page tries again every minute while its tab is in front. **Try again** does it at once |
| **You're offline** | The browser has no connection | Reconnect. The page tries again by itself |
| **This page is out of date** | The app was updated while this tab was open | Choose **Reload**. To copy unsaved text first, choose **Not now**. Until you reload, this tab can't save anything in your workspaces |

Novels that the browser keeps are described in [Offline writing](novel_offline.md).

Your profile, AI settings, Voice Studio, Notifications and Community do not wait for the workspaces to load.

---

[Wiki home](README.md) · Source: [`src/features/workspaces`](../src/features/workspaces/)
