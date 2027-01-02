# Activity views

Chats, Adventures, Calls, Novels and Notifications list what the reader has under way and what happened while they were elsewhere. This page lists the defects these views have today and a proposed common pattern for the four lists.

| View | Page component |
| --- | --- |
| Chats | [ChatroomPage.tsx](../src/features/characterChat/components/ChatroomPage.tsx) |
| Adventures | [ActiveAdventuresPage.tsx](../src/features/interaction/components/ActiveAdventuresPage.tsx) |
| Calls | [CallsPage.tsx](../src/features/call/components/CallsPage.tsx), with [CallTranscriptView.tsx](../src/features/call/components/CallTranscriptView.tsx) for one call |
| Novels | [NovelGalleryPage.tsx](../src/features/novel/components/NovelGalleryPage.tsx) |
| Notifications | [NotificationsPage.tsx](../src/features/notifications/components/NotificationsPage.tsx) |

Chats and Adventures share the session card [ResumeCard.tsx](../src/features/landing/components/ResumeCard.tsx) and its data model [resumeModel.ts](../src/features/landing/components/resumeModel.ts).

Two behaviors hold today and must survive any change:

- A failed load never shows as an empty list. Each list shows an error with a retry instead.
- In Calls, the live region that announces that calls are unavailable stays mounted, so a switch-off that lands while the page is open is announced.

## Known defects

### All views

| Defect | Where |
| --- | --- |
| Session titles, counts and fallback texts are fixed in English: "Untitled session", "Ready to continue", "Unknown character", and the plurals of turn, message, chapter and word | `resumeModel.ts` |
| The sidebar and the page use different names: "Chats" opens "Character conversations" and "Adventures" opens "Active adventures". Spanish has the same mismatch | `src/app/i18n/locales/en.ts` and `es.ts` |
| The first load waits for the window to have focus. A visible window without focus stays on the loading screen with no explanation | [DataProvider.tsx](../src/app/providers/DataProvider.tsx), [usePageFocus.ts](../src/app/hooks/usePageFocus.ts) |
| The accessible names of grids, shelves and lists have no singular form ("Grid of 1 items") | `gridLabel`, `shelfLabel` and `listLabel` in the locales |
| No view announces how many results a search found | The four list pages |

### Session card (Chats and Adventures)

| Defect | Where |
| --- | --- |
| Several chats with the same character look identical. The card shows neither the persona nor the context line that the model already computes, although the search matches both | `ResumeCard.tsx`, `resumeModel.ts` |
| The message count and the last-message preview never appear, because the lists the API returns carry no turns | `resumeModel.ts` |
| The kind badge repeats the same icon on every card of a single-kind list and takes space from the title | `ResumeCard.tsx` |
| The card is a `role="button"` that contains the menu button | `ResumeCard.tsx` |
| Card titles are `h3` under an `h1`, with no `h2` between them | `ResumeCard.tsx` and the two pages |
| On desktop the menu appears only on hover or focus. "Start a call" is inside it | `ResumeCard.tsx` |
| Two font sizes are fixed in pixels instead of using type tokens | `ResumeCard.tsx` |

### Chats and Adventures

| Defect | Where |
| --- | --- |
| Typing a search loads every remaining page with no sign that the search is still incomplete | Both pages |
| In Adventures, "Try again" reloads the whole app behind the global loader | `ActiveAdventuresPage.tsx` |
| Adventures has no create action in its header | `ActiveAdventuresPage.tsx` |

### Calls

| Defect | Where |
| --- | --- |
| The call history sits below the character gallery | `CallsPage.tsx` |
| The search filters characters only, not the history | `CallsPage.tsx` |
| The empty state of a search with no match offers "Find characters" but no button to clear the search | `CallsPage.tsx` |
| When calls are unavailable, the full gallery stays on screen with every call button disabled | `CallsPage.tsx` |
| The "Voice set" badge has no counterpart that says which voice the other characters will use | `CallsPage.tsx` |
| The history count sits at the far right, away from its heading | `CallsPage.tsx` |
| Opening a transcript does not change the URL, although `#/calls?call=<id>` is a valid link | `CallsPage.tsx` |
| Going back from a transcript loses the scroll position of the list | `CallsPage.tsx` |

### Call transcript

| Defect | Where |
| --- | --- |
| The duration appears twice | `CallTranscriptView.tsx` |
| "Back to calls" is the last action in the header | `CallTranscriptView.tsx` |
| A failed load has no retry | `CallTranscriptView.tsx` |
| The list uses the ember accent and the transcript the arcane accent for the same call | `CallsPage.tsx`, `CallTranscriptView.tsx` |
| Each missing clip shows its own error and a retry, which cannot work when the audio no longer exists | [CallTranscriptLines.tsx](../src/features/call/components/CallTranscriptLines.tsx) |

### Novels

| Defect | Where |
| --- | --- |
| In the trash, restoring and erasing for good use the same trash icon | `NovelGalleryPage.tsx` |
| A select switches between only two views, library and trash | `NovelGalleryPage.tsx` |
| The text that confirms a move to the trash joins the title and a generic sentence with a dot | `NovelGalleryPage.tsx` |
| Nothing confirms that a novel was moved to the trash or restored | `NovelGalleryPage.tsx` |
| The empty trash explains original IDs, parents and containers instead of what the trash is | `trashHelp` in `src/app/i18n/locales/novelStructure.ts` |
| The header has no icon or subtitle, unlike the other lists | `NovelGalleryPage.tsx` |
| Pending deletions, creations, copies and erasures stack as up to four separate notices | `NovelGalleryPage.tsx` |

### Notifications

| Defect | Where |
| --- | --- |
| A failed image, song or narration does not name the card it was for | [NotificationRow.tsx](../src/features/notifications/components/NotificationRow.tsx) |
| The expanded row prints the technical message of the server | `NotificationRow.tsx` |

## How the four lists differ

| | Chats | Adventures | Calls | Novels |
| --- | --- | --- | --- | --- |
| Loading | Spinner with text | Spinner | Text for the gallery, skeleton rows for the history | Card skeletons |
| Load error | Empty state with a retry | Empty state with a retry that reloads the app | Plain row for the gallery, left border for the history, small text for the next page | Red box with a retry |
| More results | Full-width button with no loading state | Full-width button with no loading state | Small centered button with a loading state | Infinite scroll |
| Search | Below the header | Inside the header | In the gallery section | In the toolbar |

## Not built

### Common list pattern

The four lists would share one documented pattern, as a component or as a recipe in the `ui-components` skill, and move to it one at a time.

| Zone | Proposed behavior |
| --- | --- |
| Header | `PageHeader` with an icon, the same name as the sidebar, a one-line subtitle and the create action |
| Search | One field below the header. Escape and a clear button empty it, a spinner shows that it is still loading, and a polite live region announces the number of results |
| Loading | Skeletons in the shape of the final row or card. A silent refresh keeps the rows already on screen |
| Error | A `Callout` with a message of the view and a retry that reloads only that list |
| More results | One control with a loading state |

### Session data from the API

Telling apart several chats with the same character needs a message count and a short last-message preview in the chat and adventure lists. This is an API change. The persona line needs no API change.

### Acceptance criteria

- Each session card shows the persona. A search for a persona name returns only cards that show that name.
- No English text appears in Chats, Adventures or Novels when the interface is in Spanish, including plurals and fallback titles.
- Opening a transcript changes the URL. Browser back and "Back to calls" return to the same position in the list.
- A call without audio shows one notice and no retry.
- A visible window loads its data without a click.
- An automated accessibility check reports no nested interactive control and no skipped heading level in the four lists.
