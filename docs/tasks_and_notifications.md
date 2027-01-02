# Tasks and notifications

Tasks follows the work that runs in the background while you do something else. Notifications collects what happened in your account and the changes that wait for your approval.

| | |
|---|---|
| **Open it** | Tasks: sidebar → **Tasks**. Notifications: sidebar → **Notifications**, or `#/notifications` |
| **Who can use it** | Every signed-in account. |
| **Related** | [Images, theme songs and music](media.md), [Connected apps (MCP)](mcp.md), [Workspaces](workspaces.md), [Credits and limits](credits.md) |

## What appears in Tasks

| Work | While it runs, the row says |
|---|---|
| A theme song | **Writing lyrics**, **Composing**, then **Saving audio** |
| An image for a card, a chat or an adventure | **Generating image** |
| The narration of a reply | **Generating narration** |
| A PDF imported as a resource | **Reading PDF** |
| Metadata for a resource or a lorebook | **Generating metadata** |

Tasks that belong to a feature your account does not have are not listed.

On a wide screen, **Tasks** opens a panel next to the sidebar. On a phone, open the navigation menu and select **Tasks**. The number beside the entry counts the tasks that are waiting or running. Above nine it says 9+.

## Follow a task

The panel has three lists, each with its count:

| List | States it holds |
|---|---|
| **Active** | **Queued**, which means waiting for its turn, and the states in the table above. Before they finish, some tasks say **Saving result** |
| **Completed** | **Ready** |
| **Failed** | **Failed** and **Canceled** |

Select a row to unfold it. Depending on the task, you find:

- when it was created and last updated, and the length and format of the audio
- a link to the card, resource or lorebook it belongs to. A card opens in a preview with **Open card**, which goes to its editor. The link of a PDF works once it is ready
- **Open chat**, for images and narration made in a chat or an adventure
- the finished image, or a player for the finished audio
- the reason, if it failed
- **Cancel**, while the task is queued and can be canceled

The lists update by themselves while something is running, and **Refresh** reads them again. **Load more** shows older tasks.

**Clear completed** and **Clear failed** remove every task from that list, including those that are not loaded. **Clear failed** also removes canceled tasks.

When a task ends, a short message says **Task completed** or **Task failed**. **Open tasks** in that message shows the same lists in a panel at the side of the page. While that side panel is open, tasks that end are not announced.

Several tasks that end at once are announced together. A task you cancel is not announced.

### Tasks of other workspaces

Tasks lists the work of the selected workspace. If you switch while something is running, it continues and stays in the list with the label **From** and the name of its workspace. The links of that task take you there. **Open card**, a resource or a lorebook opens the item itself. **Open chat** opens the list of chats or adventures of that workspace.

## Kinds of notifications

| Kind | What selecting it does |
|---|---|
| A change suggested by a connected app | Opens the review of the change |
| A finished generation | Opens the result. An image opens in Media and a theme song in Tasks, unless the notice has its own link |
| A failed image, song or narration | Opens Tasks with the details |
| A promotion or another account update | Opens the related page, or unfolds the message if there is none |

Each row shows a title, a short text and the time. A dot marks the unread ones. Icons tell information, success, warnings and errors apart. You can read a notice about a feature that your account does not have, but it opens nothing.

## Find and read notifications

Notifications are grouped by date: **Today**, **Yesterday**, **Last 7 days** and **Earlier**. Identical failures in a row on the same day are folded into one line, such as "3 images failed to generate". Select it to see each one.

Three filters sit above the list:

| Filter | What it shows |
|---|---|
| **All** | Everything |
| **Unread** | Only what you have not read, with its count |
| **Needs approval** | Only changes from connected apps that wait for a decision, with their count |

Opening a notification marks it as read. **Mark all read** does it for all of them. **Load more** brings older ones.

The list updates by itself while the page is in view, until you load older ones. The circular arrow refreshes it at any time.

The button with three dots on each row offers:

- **Mark read**
- **View message** or **Hide message**, to read the full text without following the notice
- **Dismiss notification**, which removes it from the list. **Undo** brings it back while the message is on screen
- **Review change**, for changes from connected apps. They cannot be dismissed

The sidebar and the phone bar show the number of unread notifications. Above nine it says 9+.

### Notifications of other workspaces

The list covers the whole account. A notice from a workspace that is not the selected one says **From** and its name. Opening its content takes you to that workspace. If the content or its workspace is gone when you select the notice, the row says **This item is no longer available. Its workspace may have been removed.**

## Approve or reject a change

Apps connected through MCP, a standard for linking AI apps with other tools, can suggest changes to your cards, lorebooks, resources, collections and images. By default nothing is saved until you decide.

1. Open **Needs approval** and select a change. **Review MCP change** opens with the name of its workspace and the date until which it is valid.
2. Read what would change. **Exact changes (JSON)** shows the technical detail.
3. If the change deletes something, turn on **I confirm the listed deletions**.
4. Select **Approve and save**, or **Reject**.

In a lorebook change with several parts you can leave some out. The button then says **Save what I kept**. After a decision, **Review next** opens the next one that is waiting.

- Reading a notice does not decide anything. The change stays in **Needs approval** until you decide or it expires.
- The review works on the workspace of the change without switching the one you have selected.
- Approving a change to an existing card or lorebook saves it as a draft. What you published stays as it is.
- If the content changed after the app prepared it, or the time ran out, nothing is saved and the page tells you.
- Reviewing needs the **App assistant** permission, and the permission of the content it changes if there is one. See [Feature availability](FEATURE_STATUS.md).
- If you cannot review a change, for example because its workspace is archived, its row says **This proposal is unavailable. Check workspace access and refresh.**

[Connected apps (MCP)](mcp.md) explains how to connect an app and choose what it can do.

---

[Wiki home](README.md) · Source: [`src/features/tasks`](../src/features/tasks/), [`src/features/notifications`](../src/features/notifications/)
