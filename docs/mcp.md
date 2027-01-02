# Connected apps (MCP)

Connect an AI app that you already use, such as Claude or ChatGPT, to your Reverie workspaces. The app can research your cards, lorebooks and novels, write or edit cards and lorebooks, organize collections, create resources and send images to Chara Studio. You choose what it can read. By default, nothing is saved until you approve it. MCP (Model Context Protocol) is the standard that these apps use to connect to other services.

| | |
|---|---|
| **Open it** | Setup guide: account menu → **Docs** → **MCP**, or `#/docs?view=mcp`. Permissions and changes: **General assistant** → **Context** → **MCP connections** |
| **Who can use it** | Accounts with the **App assistant** permission. See [Feature availability](FEATURE_STATUS.md). Everyone can read the setup guide. |
| **Related** | [Assistants](assistants.md), [Workspaces](workspaces.md), [Tasks and notifications](tasks_and_notifications.md), [Chara Studio](chara_studio.md), [Lorebook resources](resources.md) |

## Connect an app

The guide in Docs covers three groups of apps: **Claude & Claude Code**, **Codex & ChatGPT**, and **Gemini CLI & compatible clients**. It shows the address of the connector, a command for each group and example requests to copy.

1. Open **Docs** and choose the **MCP** view.
2. Select **Copy address**, or **Copy command** on the card of your app.
3. Add the connector in the other app, as its card explains. Its name there is Magic Worlds.
4. Sign in with your Reverie account in the browser and approve the access. You do not need an API key.
5. In the other app, ask "Which workspaces can I use?" and name one of them in your request.

Each action of an app works in one workspace. The list of tools that the app shows can include tools you share in other workspaces.

## Choose what each workspace shares

Permissions belong to a workspace and apply to every app you connected. Until you save a choice here, apps follow the permissions of the [General assistant](assistants.md#choose-what-it-can-read) in that workspace. If you turn on editing there, your apps can propose changes too.

To make a separate choice:

1. In **General assistant** → **Context**, turn on each permission that you want to share. One that is off there cannot be shared.
2. Select **MCP connections**. If it opens on **Changes**, select **Permissions**.
3. Turn permissions on or off and select **Save permissions**.
4. If a connected app keeps its old list of tools, refresh its tools, reconnect it or start another session in that app.

| Permission | At the start | Needs |
|---|---|---|
| **App guide** | On | |
| **Read and search cards** | On | |
| **Create and edit cards** | Off | **Read and search cards** |
| **Read and search lorebooks** | On | |
| **Create and edit lorebooks** | Off | **Read and search lorebooks** |
| **Read saved resources** | Off | |
| **Read and search novels** | On | |
| **Read and search conversations** | Off | |
| **Read collections** | Off | **Read and search cards** |
| **Create and edit collections** | Off | **Read collections** |
| **Organize cards in collections** | Off | **Read collections** |
| **Create resources** | Off | **Read saved resources** |
| **Accept its own changes** | Off | Any permission to create, edit or organize |

- Only connected apps have the last five. They stay off until you share them here.
- Sharing cards includes their drafts. Sharing conversations includes the saved messages.
- The **Sources** switches of the General assistant do not affect connected apps.
- **Save permissions** also discards every open proposal in the workspace, including accepted ones that are not saved.
- If your connections have different permissions, the window says so and marks only the ones they have in common. Saving gives all of them the same choice.

Novels are shared whole at the start. To stop at a scene, set **Novel reading scope** in **Context** first. Then open **MCP connections**, select **Share only the selected novel through the chosen scene** and save. Apps then read only that novel, and only up to that scene. To remove the limit, set **Novel reading scope** to **Full novel analysis**, then select **Share all eligible novels** in **MCP connections** and save.

## What an app can read and propose

| Content | It can read | It can propose |
|---|---|---|
| App guide | The guide of Reverie, in English or Spanish | Nothing |
| Cards | Drafts and published versions, links, where a card is used, and what it is missing | A card, or changes to a saved one |
| Lorebooks | Settings, entries and links | A lorebook, or changes to a saved one and its entries |
| Novels | Scenes, saved summaries, approved facts, the outline and the entries of the novel's [Codex](novel_ai.md) | Nothing |
| Resources | The saved text, and the lorebooks that use it | A resource made from text, from a `.md`, `.txt` or `.pdf` file, or from a public link |
| Conversations | Character chats, group chats, adventures and your messages to the General assistant | Nothing |
| Collections | Names, card counts and cards | Creating, editing or deleting a collection. Adding, moving or removing up to 200 cards per request |
| Images | The layouts of Chara Studio | One image at a time for a saved character or persona |

Jina Reader, an external service, converts public links to text. A resource holds up to 524,288 characters. A longer text is refused whole.

## Review a change

A proposal waits in these places:

- **Notifications** → **Needs approval** collects the changes of all your active workspaces. Marking a notice as read does not decide anything.
- **MCP connections** → **Changes** lists those of the open workspace. This tab appears when an edit permission is shared.
- The editor of a card or lorebook shows a notice when an app proposes a change to it. **Review** opens the proposal there.

The review shows the workspace, what is there and what there will be. **Exact changes (JSON)** shows the full data. For a resource, **Read the full text** shows all of it. For an image, **Preview image** shows the picture.

| Control | Result |
|---|---|
| **Approve and save** | Saves the change. The app does not need to do anything else |
| **Include** | In a lorebook change with several parts, turn it off on what you do not want. **Save what I kept** saves the rest, and the app is told what you left out |
| **I confirm the listed deletions** | Turn it on to approve a change that deletes a collection or lorebook entries |
| **Reject** | Discards the proposal. The app cannot apply it |

The review shows until when the proposal is valid. A proposal expires after 7 days. If its content changed after the app prepared it, nothing is saved. Reject it and ask the app to prepare it again.

## Where an approved change goes

| Change | Where it goes |
|---|---|
| A card | Your library |
| Changes to a saved card | Its private draft. The published card stays as it is |
| A lorebook | Your lorebooks, with a first published version |
| Changes to a saved lorebook | Its draft. Chats use the published lorebook until you publish |
| Collections | Your collections. No card is changed or deleted |
| A resource | Resources. It informs chats only after you attach it to a lorebook and generate its metadata |
| An image | The image drafts of the character |

If you approve from the editor, the change also goes into the card or lorebook on screen. In a card, where you have unsaved text, the version of the app waits until you select **Accept** or **Discard**. In a lorebook with unsaved edits, **Compare latest saved version** opens and shows both copies.

## Let an app accept its own changes

With **Accept its own changes** on, each connected app can approve and save its own proposals in that workspace without waiting for you. Saved cards and lorebooks still change only in their drafts, and only you publish them.

A change can be accepted and not saved. In **Changes**, choose **All open** to find it as **Approved · Not saved**. Select **Save now**, or **Withdraw approval** to discard it. It expires 24 hours after it was accepted.

## Images from a connected app

The other app makes the image, and it may charge you for it. The image must be a still PNG, JPEG or WebP of up to 20 MiB, with the proportions of its template. If the app sends a link, the link must be public and lead straight to the image.

1. The app sends the image for a saved character or persona.
2. Review it in **Notifications**, in **MCP connections**, or in Chara Studio → **Image drafts**.
3. Select **Approve and save** or **Reject**. In Chara Studio these buttons are **Save as draft** and **Reject image**.
4. Open the saved draft in Chara Studio and select **Add to visual sheet**. For a portrait, you can select **Use as cover**. **Remove draft** leaves the file in your gallery.

An image draft never replaces your cover or the chat reference by itself. To teach an app how to make and send these images, download the skill described in [Chara Studio](chara_studio.md#examples-and-skill-to-download).

## What an app can never do

- Edit novels or conversations
- Edit or delete a resource
- Delete a card or a lorebook
- Publish changes to a saved card or lorebook
- Create, rename, archive, restore or delete a workspace
- Generate images in Reverie
- Read your provider keys or switch models

## Limits of each connected app

An app can leave up to 20 changes open in each workspace. It can also do only so many things in a minute: start changes, import files and links, send images, and accept its own changes. When it reaches a limit, it has to wait.

## Stop sharing

Select **Revoke access** in **Permissions**. It stops all sharing in that workspace and discards its open proposals. Repeat it in each workspace where you want to stop. To share again, turn permissions on and select **Save permissions**.

In an archived workspace, **MCP connections** is not available.

---

[Wiki home](README.md) · Source: [`src/features/appAssistant`](../src/features/appAssistant/), [`src/features/docs/components/mcp`](../src/features/docs/components/mcp/), [`src/features/notifications`](../src/features/notifications/)
