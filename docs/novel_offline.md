# Offline writing in Story Studio

If the connection drops while you write, your text stays on the device and goes to your account later. Scenes you have opened also leave a copy in the browser.

| | |
|---|---|
| **Open it** | Offline writing starts on its own in an open scene. Device copies: **Novels** or **Library** → **Device novel copies**. |
| **Who can use it** | Accounts with the **Story Studio** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Story Studio](novel.md), [AI writing](novel_ai.md), [Import and export](novel_import_export.md) |

## When the connection drops

The studio shows **Writing offline**. The draft is stored on the device as you type. While changes are waiting, the status bar shows **Offline · pending sync**.

| Keeps working in the open scene | Waits for the connection |
|---|---|
| Typing and formatting | Saving to your account |
| Changing the scene title | Changes to the outline, details and goals |
| Undo, and find in the scene | AI writing, the assistant and accepting a suggestion |
| Copying your text | Find across the book, Read book, history, snapshots and export |
| | Changes to the Codex, imports and project packages |

You can go to another scene when nothing is waiting in the open one and the other one has a copy on this device. With changes waiting, the studio stays in the scene until they are saved.

If the page says **Feature access is temporarily unavailable. Please try again.**, the studio opens again when the connection returns. Your draft is already on the device.

## When you reconnect

If the studio closed, it opens again at the same scene. Select **Resume device draft** to continue with your text. Do the same if you closed the tab and open the scene later.

The studio checks the scene in your account before it saves.

| What changed | Result |
|---|---|
| Only the text on your device | It is saved. |
| Only the text in the account | The studio shows the account version. |
| Both | Nothing is replaced. The studio keeps the two versions and asks you to compare them. |

The scene title is checked in the same way, separately from the text. Text written in one account or workspace is never sent to another. Reconnecting never starts an AI request.

## Choose between two versions

Select **Compare versions**. The review shows the device version, the account version and the combined text.

- A paragraph or other block that changed in only one version is combined for you.
- A block that changed in both needs your choice: **Device version** or **Account version**.
- You also choose the title when the two differ, and the order when both versions moved the same blocks.
- If the studio cannot read the version that both started from, every difference needs your choice.

Then finish in one of three ways:

| Button | Result |
|---|---|
| **Use reviewed merge** | Saves the combined text. It is available when every choice is made. |
| **Use device version** | Saves your device text. The account version stays in the history. |
| **Use account version** | Keeps the account text. |

Whatever you choose, the studio first keeps a separate copy of your device text. You find it in the scene under **Retained device versions**, where you can copy or download it. If the browser cannot keep that copy, your choice is not applied.

Your choices are stored on the device while you decide. If you leave, they come back for the same two versions. **Download device version** and **Download review and choices** save files you can keep.

## Use device copies

Reverie keeps a copy of each scene you open or save while connected. **Device novel copies** lists them by novel and chapter, with the workspace of each novel. Scenes you have not opened show **Not retained on this device**. Scenes that left the outline are under **Earlier scene copies**.

Select a scene to read or edit it there. Those edits stay in the browser, also when the connection returns.

- **Retain draft on device** stores the draft at once.
- **Copy manuscript** and **Show copyable manuscript** give you the text, with its formatting written as Markdown.
- **Download recovery JSON** downloads a file with the text and its formatting.
- **Open current account version** opens the same scene in the studio. You need a connection, and the workspace of the novel must be open. If you have a draft, the studio asks which version to use.

The same window has two more lists:

- **Saved reconciliations** holds the choices you made when you compared versions. You can change and download them there. To apply them, compare the versions again from the scene.
- **Private suggestion drafts on this device** holds your own versions of AI suggestions. See [AI writing](novel_ai.md).

Copies of work that is archived or in Trash open read-only. If you erase a novel, its copies stay on the device so that you can recover the text by hand. They cannot restore the novel.

## Open the app without a connection

The browser can keep the files of the app, so that Reverie opens offline.

1. While connected, open **Device novel copies**.
2. Under **Offline app copy**, select **Download app for offline writing**.
3. Wait for the message that the app files are verified. Later, **Check offline app copy** checks them again.

- The browser must support it, and the address must use HTTPS. If not, the window says why.
- The download holds only the app. Your novels are not part of it.
- You must already be signed in on that browser.
- The studio and **Device novel copies** open when the app can confirm your **Story Studio** permission, which needs a connection. Until then your drafts and copies stay stored.
- When the app has an update, the strip at the top of the page offers **Download offline update**. After the download, close every Reverie tab and open the app again.

## Session expired, signing out and other accounts

If your session ends while you write, the studio closes and the sign-in window opens with **Session expired, please log in again**. Your draft is on the device. Sign in with the same account and select **Resume device draft**.

After you log out, sign in again with the same account in the same browser to open your drafts and copies. They are not shared between browsers or devices.

## Storage limits

| What | Limit |
|---|---|
| Saved copies of one novel | 16 MiB |
| Saved copies of one account in this browser | 64 MiB |
| Files of the app for offline use | 64 MiB |

**Device novel copies** shows how much of the space for copies is used. Drafts are stored apart from it.

If a copy does not fit, the studio says so and keeps the earlier ones. Reverie does not delete copies to make room. If the browser cannot store your draft, a notice asks you to keep the tab open and copy your text.

Device copies are not a backup. The browser or the system can clear them. For a file of your own, use [a project package or an export](novel_import_export.md).

---

[Wiki home](README.md) · Source: [`src/features/novel`](../src/features/novel/), [`src/app/offline`](../src/app/offline/)
