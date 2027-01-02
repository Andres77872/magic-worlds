# Workspaces and Library

Every signed-in account has personal workspaces. A workspace holds cards, lorebooks, novels, chats, calls, media and assistant conversations. This document describes how the client behaves. The server contract (routes, bodies, limits and error codes) is in the API repository, `docs/api_usage/workspaces.md`.

- **Default workspace.** Each account has one. It can be renamed. It cannot be archived or deleted.
- **Home workspace.** A card belongs to exactly one workspace.
- **Collection.** A flat group of cards of any type inside one workspace. A card can be in several collections. Collections have no levels, they never change AI context, and deleting one keeps its cards.
- **Copy.** Copying a card to another workspace creates an independent private card. Later edits on either side do not reach the other.

## Information architecture

The sidebar has one **Library** entry for all card types. There are no separate entries for characters, worlds, items or adventures.

The workspace switcher is in the sidebar header. Its menu lists the active workspaces, **Create workspace** and **Manage workspaces**. Archived workspaces are not in the menu. They are in the profile, under **Archived**, where each one can be opened, restored or deleted. The workspace open in the current tab stays in the menu when it is archived, marked read-only.

A workspace has a name, an optional description and a preferred use: library, writing, roleplay or sandbox. The preferred use only chooses the page a workspace opens on. It never restricts a feature.

## Selected library browsing contract

The Library root shows the collections as compact folders, then the cards of every type. Opening a folder shows the cards of that collection. A card shown at the root and in a folder is the same card.

| Element | Behaviour |
|---|---|
| Folders | Collection name, optional description and card count. Folders appear once, before the first card page |
| Order | Folders by position. Cards by creation time, newest first |
| Paging | 24 cards a page. More load on scroll or with **Load more** |
| Views | Large grid, compact grid or list. One choice for the whole browser |
| Type | All types, Character, Persona, World, Item, Adventure. A type filter never hides the folders |
| Only uncollected | At the root only. It lists cards that are in no collection |
| Search | Always visible, up to 200 characters. At the root it filters folders by name and description in the browser, and cards on the server. Inside a folder it searches that collection |
| Counts | Folders and cards are counted separately |

A folder opens with no search and all types. Going back restores the root's search, filters, loaded cards and scroll position. When a search inside a folder finds nothing, **Search entire library** repeats the same query at the root. A search never reaches another workspace.

Adventure cards appear only when the account's access group grants adventures.

## Creation from the unified library

The **New** menu in the Library header offers New collection, Character, Persona, World, Item, Adventure and Import card. New collection is offered at the root only. Adventure and Import card depend on the account's grants. The type filter never removes an option.

Choosing a card type opens its creator directly. Before it opens, the Library captures a creation origin:

- the workspace;
- the open collection, if any;
- the place to return to: folder, search, filters and scroll position.

The creator shows where the card will be saved, as workspace and collection, before anything is submitted. A card started at the root has no initial collection. A creator opened from a link saves to the root of the selected workspace.

Manual saves, AI generation and the first card of a card assistant conversation all use that origin. A late result keeps it even when another workspace is open. Editing an existing card stays in the card's own workspace and never changes its collections. A duplicate made inside a collection joins that collection.

After a manual save the client returns to the captured place and highlights the card. If the restored search or filters hide it, a notice says so and offers **View card**. Filters are never cleared silently. **View card** pins the card on top of the root, and Back restores the earlier view.

If the chosen collection is deleted while a card is being generated, the card is still saved and a notice says it is not in that collection. A manual save into a deleted collection is refused, and the creator says why.

Import card takes a shared card link, shows its preview and saves the copy in the open workspace and collection.

## Bulk organization

Selection mode is separate from opening a card. **Select this page** selects the cards loaded so far. There is no selection of every matching card.

- **Add to collection** and **Remove from this collection** change membership only. Removing never deletes a card.
- **Copy to workspace** accepts up to 20 cards. Above that the button is disabled and the limit is shown.
- Cards can also be dragged to a folder, or out of the open collection. The card menu and the toolbar do the same without dragging.

Opening another folder or switching workspace clears the selection.

## Copy drawer

1. Choose the destination. Only active workspaces other than the current one are listed.
2. Choose collections of the destination, if any. Submit is disabled until they have loaded.
3. Read the summary and copy.

The published version of each card is copied, with its attached lorebooks and their linked resources. Unpublished drafts are not copied. A copy is never a default persona. A character keeps its default persona only when that persona is in the same copy.

A copy is all or nothing. While it runs, the drawer shows progress and cannot be submitted again or closed. Any error is shown with the reason and the words "Nothing was copied". There is no partial copy and no background job.

The client creates one request ID for each combination of cards, destination and collections. **Try again** reuses it, so a copy that finished before the connection dropped comes back as the same result. Changing any input, or **Copy again** after a success, uses a new ID.

After a success, **View copies** opens the destination through the guarded switch below. The copy itself never switches workspace.

## Workspace-switch state machine

One coordinator in `src/app/providers/NavigationProvider.tsx` handles everything that can change the workspace: the switcher, links to content of another workspace, browser Back and Forward, and hashes typed or pasted into the address bar.

1. Resolve the destination workspace. An unknown or foreign one is reported as unavailable.
2. Run the editors' save, discard or cancel guards while the source workspace stays open.
3. End a live voice call and wait for the server to confirm it. If that fails, stop and offer a retry.
4. Read the destination again. If it was archived or removed meanwhile, stop.
5. Commit the workspace and the route in one update, and clear the in-app back stack.

A cancelled or failed switch keeps the source workspace and its URL. A failure notice offers **Try again**, except when the destination no longer exists. Only the latest request can commit.

On commit, private pages mount again. Selections, form state, the assistant panel and floating previews close. Late results of the earlier workspace never reach the new one. Work the server already admitted continues in its own workspace: aborting a browser request does not cancel it.

After a switch, a browsing page reopens at its root in the new workspace. An editor, chat or session page goes to the page of the destination's preferred use, because the record belongs to the earlier workspace.

## Selected URL and browser-history algorithm

Private pages carry `workspace=<uuid>` as the first parameter of the hash. Public and account pages do not.

```text
#/library?workspace=<uuid>[&collection=<uuid>][&q=<text>][&card_type=<type>][&character_role=<role>][&uncollected=true]
#/character?workspace=<uuid>&card=<id>
```

`reveal=<card_type>:<card_id>` on a library URL pins one card on top of the root.

- A link that names a workspace is validated before its page loads.
- A link to a stored record without a workspace is resolved to the record's own workspace first. It is never opened in the selected workspace just because the parameter is missing.
- A link that cannot be opened shows "This content isn't available", with Library and Home actions.

Each history entry the app writes carries a stamp under `magicWorldsNavigation` in `history.state`: an ID, a growing index, the workspace and the hash. Other fields of the state are kept.

1. Back or Forward to a stamped entry, when a guard or another workspace is involved, first returns to the committed entry using the known index difference. After approval the client travels to the requested entry and commits once. A cancel leaves the restored entry.
2. An entry without a stamp has no known distance. The client puts the committed URL back in place, then replaces it if the guards approve.
3. `popstate` and `hashchange` for the same hash count as one event. Restoring an entry never runs a guard.

## Lifecycle and origin interactions

| Action | Effect |
|---|---|
| Archive | The workspace becomes read-only and leaves the menu. Refused for the default workspace and while a call is live in it |
| Restore | Writing is possible again. Nothing else changes |
| Delete | Removes the workspace and everything in it, archived or not. It cannot be undone. The dialog asks the person to type the start of the name. Refused for the default workspace and while a call is live in it |

Deleting the open workspace first switches to the default one, with the same guards. If that switch does not happen, nothing is deleted. Each of these actions sends the version the client last read. After a version conflict the client reloads the list.

An archived workspace allows reading, search, export and Copy to workspace. Every control that writes is disabled, and a banner offers Restore. If another tab archives the open workspace, this tab keeps it open as read-only once it reads the list again.

Notifications, tasks and the audio player cover the whole account. An item of another workspace is labelled "From" and the workspace name. Opening it goes through the guarded switch. A missing target is reported as unavailable, never opened in the selected workspace.

- A song of another workspace keeps playing with its label. Its card opens only from its own workspace.
- A chat, call or assistant conversation keeps the workspace it was opened in for every request, whatever is selected later.
- Only one voice call is live per account.

## Release compatibility and rollout UI

The API requires a workspace on every private content request and never falls back to account-wide data. A tab can run a build that does not match the API, for example one left open during an update. In that case the client shows an explicit state instead of an empty library.

### Startup handshake

After sign-in, and before any private request:

1. `GET /workspaces/capabilities`, without a workspace header.
2. `GET /workspaces?include_archived=true`, for the default workspace and the list.
3. Select the last workspace used in this browser if it is still active, otherwise the default one. Private loading starts here.

Pages are classified in `src/app/router/pageAccess.ts`. Private pages wait for the handshake. Account pages (profile, AI settings, voices, notifications, admin) and public pages (community, shared card, docs, legal, sign-in flows) do not. The home page waits only while signed in.

| Result | Behaviour |
|---|---|
| Supported contract | Continue |
| API unreachable | Private pages show "Your library is unavailable while the service is updating", or "You're offline" without a connection |
| Older contract, or none | The same blocking state. The client never reads account-wide data instead |
| Newer contract | The build is stale, see below |
| Session expired | The normal refresh and sign-in flow |

A blocked handshake retries every 60 seconds while the tab has focus, and as soon as the health check reports the API back. A tab that was already working stays usable when a later refresh fails.

### Stale browser tabs

A newer contract marks the tab as stale. So does `WORKSPACE_REQUIRED`, as an HTTP 422 or as socket close code 4422. A call that gets that code in a `voice_error` frame ends with the same message.

- The client checks `/version.json` at once. It also checks it every 2 minutes while the tab has focus.
- A dialog says that the page is out of date and offers **Reload**. **Not now** uncovers the page so unsaved text can be copied. The update banner stays.
- Private writes are refused in the browser until the page reloads. Reads still work.
- The page never reloads by itself, and repeated failures do not stack more dialogs.

Close code 4404 means that the session does not exist in that workspace. Like 4422, it is final: the socket does not reconnect.

## Browser storage keys

`src/shared/workspaceStorage.ts` builds the keys.

- Content kept for one workspace (drafts, assistant focus, novel view) is keyed by API origin, user hash and workspace ID.
- Account values such as the last workspace used are keyed by API origin and user hash.
- Interface preferences (language, library view, sidebar, playlist, cookie consent) and the session token are not keyed by workspace.

The selected workspace belongs to the tab. Changing it in one tab does not change another.

## Empty, error, and accessibility states

| State | What the person sees |
|---|---|
| Empty workspace | "No cards here yet", with the suggestion to create a card or copy one |
| Empty collection | "This collection is empty", with a way back to the Library |
| No results | "Nothing was deleted", with **Clear filters** |
| Folders or cards failed to load | A message for the part that failed, with **Try again** |
| Deleted collection | "This collection no longer exists. Its cards are still in your library" |
| Archived workspace | The read-only banner with Restore |
| Switch failed | The reason, and the name of the workspace that stays open |

Folders, selection and paging work with the keyboard. Counts, selection size and results are announced. Menus and dialogs return focus to the control that opened them. Selected and active states never depend on colour alone.

## Not built

- Collections inside collections, and collections that fill themselves by a rule.
- A search across workspaces.
- Moving cards between workspaces. Copying is the only way.
