# Offline writing in Story Studio

An author can keep writing when the connection drops, and can open saved scenes without one. This document describes what the browser stores, when it writes to the account, and how two versions of a scene are joined. [Story Studio](novel.md) describes the editor itself.

## What pauses without a connection

The client follows the browser's offline signal. The signal stops work. Being online is not proof that the service is healthy.

- Scene saves pause. The open scene stays editable and its draft is stored on the device. The status shows that changes wait to be synchronized.
- AI commands, acceptance and regeneration need a connection. Reconnecting never starts a generation.
- An open suggestion and an unsent instruction are kept.

When the connection returns:

1. A request that was already sent, and whose answer was lost, is sent again unchanged. The server recognizes it and does not apply it twice.
2. Otherwise the client first reads the current scene and its workspace from the account.
3. If only the device changed, the draft is saved. If the same part, text or title, also changed in the account, both versions are kept for review.

Every save still carries the revision it was based on, and the server refuses a stale one. A different account or workspace never receives a pending draft.

## Joining two versions

The unit of the comparison is a whole block, such as a paragraph or a list. The client compares both versions with the last one both sides knew.

- A block changed on one side only is taken from that side.
- A block changed on both sides, or changed on one and deleted on the other, needs a choice. So does a different order on both sides, or a different title.
- If the common version cannot be read, every difference needs a choice.
- The result must be a valid document. The client never repairs or invents content to make it fit.

The dialog shows both versions and the complete result. Nothing is applied until the author confirms, and applying creates a normal new revision. Before another version replaces the draft, the original device version is stored separately. If that fails, the replacement does not happen.

Choices made in the dialog are saved on the device. They come back after a reload only for exactly the same two versions. A saved choice is never applied by itself and cannot write to the account.

## Device copies

Opening or saving a scene keeps a confirmed copy of it in the browser. **Device novel copies** opens them from the Library and the novel list, and from the studio when the account cannot be reached. The person must be signed in on that browser.

- The list shows confirmed scenes, retained drafts, private versions and saved reviews.
- A scene opened there uses a local editor. It calls no API and no AI. Changes stay in the browser until the author opens the account version.
- The text can be copied or downloaded at any time. If the browser cannot store the current text, the editor stays open and says so.
- **Open current account version** needs a connection and the scene's own workspace selected. It reads the current scene first. A scene that was moved or removed is reported, never created again.

Copies are scoped by API address, account, workspace and novel. They stay in the browser after sign-out, and the app shows them only to the same account.

## Opening the app offline

**Download app for offline writing**, inside Device novel copies, stores the app's own files so that it opens without a connection. It is optional and never starts by itself.

- It needs a production build, HTTPS or localhost, and a browser with service workers.
- If another service worker controls the address, the download is refused and that worker is left alone.
- Every file is checked against the size and SHA-256 listed by the build before it is used. A partial download keeps the earlier copy.
- Only the app's files are stored: page, code, styles, fonts and icons. Account data, API answers, media and sign-in links are not.
- A new build waits until every tab of the old one is closed. The worker never reloads an open editor. While an offline copy is active, the update banner offers a download instead of a reload.

## Archived, trashed and erased work

The browser remembers whether each workspace, novel and unit was writable, with its revision. The workspace record also holds its name. The novel record holds no title or text.

- A newer revision replaces an older one. With equal revisions, the read-only state wins.
- Archived or trashed work opens read-only on the device. So does a scene that was removed, and any scene whose state cannot be read.
- Restoring in the account unlocks writing once the newer state is known.
- Erasing a novel is final. Its device copies are kept for manual recovery, and they can no longer be opened in the account.
- Open tabs tell each other about changes. They also read the state again when they get focus.

## Storage limits

| What | Where | Limit | Constant |
|---|---|---|---|
| Confirmed scenes of one novel | IndexedDB | 16 MiB | `DEVICE_CACHE_NOVEL_BYTES` |
| Confirmed scenes of one account | IndexedDB | 64 MiB | `DEVICE_CACHE_ACCOUNT_BYTES` |
| One saved review | IndexedDB | 16 MiB | `RECONCILIATION_RECORD_BYTES` |
| Saved reviews of one account | IndexedDB | 64 MiB | `RECONCILIATION_ACCOUNT_BYTES` |
| State of one workspace | IndexedDB | 8 KiB | `DEVICE_WORKSPACE_RECORD_BYTES` |
| Workspace states of one account | IndexedDB | 4 MiB | `DEVICE_WORKSPACE_ACCOUNT_BYTES` |
| State of one novel | IndexedDB | 2 MiB | `DEVICE_NOVEL_STATE_BYTES` |
| Novel states of one account | IndexedDB | 16 MiB | `DEVICE_NOVEL_ACCOUNT_BYTES` |
| App files, all stored builds | Cache Storage | 64 MiB | `allowance` in `shellWorkerRuntime.ts` |
| One scene draft or retained version | Local storage | 4,100,000 characters | `draftJournal.ts`, `retainedSceneDrafts.ts` |

The novel constants are in `src/features/novel/persistence/`. The app file code is in `src/app/offline/` and `build/offlineShellPlugin.ts`.

A write over a limit is refused with a message, and the earlier copies stay. Nothing is evicted to make space. Confirmed copies in an earlier stored form are deleted and read again from the server. Unsent drafts, retained versions and saved choices are never deleted automatically.

These stores are not a backup. The browser or the operating system can clear them. How long each kind is kept is [undecided](novel.md#undecided).
