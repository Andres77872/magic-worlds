# Assistants

The app has four assistants. They share one client core and one set of API routes, and differ by **kind**.

| Kind | Where it lives | What it changes |
| --- | --- | --- |
| `card` | Panel in the character, world, item and adventure editors, and the chat of Chara Studio | In an editor it proposes changes to the form on screen. In Chara Studio a turn can save the card |
| `lorebook` | Panel in the lorebook studio | It proposes changes to the draft on screen |
| `app` | The `#/assistant` page, "General assistant" in the sidebar | With permission, it saves a new or existing card, or proposes a lorebook change. Novels are read-only |
| `novel` | Drawer in Story Studio | It proposes writing that the author reviews and accepts. See [Story Studio](novel.md) |

The contract with the API is in the API repository: `docs/api_usage/assistant.md` for conversations, turns and the stream, and `docs/api_usage/app_assistant_tools.md` for the tools of the general assistant.

## Who can use them

The card assistant has no feature of its own. The lorebook assistant follows `lorebooks`, the general one `appAssistant` and the novel one `novels`. See [feature availability](FEATURE_STATUS.md). The client sends no request for a kind or a card type that is off, and it leaves those conversations out of the history.

The server can also switch off a kind for everyone. It then answers `503 ASSISTANT_DISABLED`, which the client treats as a state and not as an error. A panel says that the assistant is switched off and hides its suggestions. The assistant page offers to check again.

Each kind runs on the model chosen for its own activity. See [models, voices and keys](models_and_voices.md). Prices are in [credits](credits.md).

## Code

| Piece | File |
| --- | --- |
| Wire types | [assistant.types.ts](../src/shared/types/assistant.types.ts), [appAssistantTools.types.ts](../src/shared/types/appAssistantTools.types.ts) |
| Check of every finished turn | [assistantContract.ts](../src/infrastructure/api/assistantContract.ts) |
| Conversation, stream and recovery | [useAssistant.ts](../src/features/creation/common/components/assistant/useAssistant.ts) |
| Shared model of status, notices and bindings | [assistantModel.ts](../src/features/creation/common/components/assistant/assistantModel.ts) |
| Adapters | [card](../src/features/creation/common/components/assistant/cardAssistantAdapter.ts), [lorebook](../src/features/lorebook/lorebookAssistantAdapter.ts), [app](../src/features/appAssistant/appAssistantAdapter.ts) |
| Panel of the editors | [AssistantChatbot.tsx](../src/features/creation/common/components/assistant/AssistantChatbot.tsx) |
| Assistant page | [AppAssistantPage.tsx](../src/features/appAssistant/components/AppAssistantPage.tsx), [AppAssistantView.tsx](../src/features/appAssistant/components/AppAssistantView.tsx) |
| Tool groups and sources | [useAppAssistantTools.ts](../src/features/appAssistant/hooks/useAppAssistantTools.ts), [useAssistantKnowledge.ts](../src/features/appAssistant/hooks/useAssistantKnowledge.ts) |
| Links in replies | [replyLinks.ts](../src/features/appAssistant/replyLinks.ts), [hoverCards](../src/features/appAssistant/hoverCards/index.ts) |

`useAssistant` owns everything the kinds share. An adapter is a set of pure functions that says what differs: the conversation's scope, its title and the body of a turn.

| | Card | Lorebook | General |
| --- | --- | --- | --- |
| Opens | On demand, on the newest conversation of this card | On demand, on the newest conversation of this book | Always open, with the history of every kind |
| A turn sends | The form on screen, saved or not, with `apply: 'propose'`. It can name up to six cards or lorebooks to read | The book on screen, saved or not, with `mode: 'propose'`. It can name sources too | The reply language, the page the person came from and what the turn may read and edit |
| On a saved document it adds | The saved revision | The saved revision and its write stamp | Nothing. The server finds the record |

Chara Studio is the exception among the card turns. It sends no `apply`, so its turns save. A new persona adds `creation_role: 'persona'`.

## Who writes what

- In the editors, a reply never saves. The author puts the proposed changes in the form and saves it.
- In the general assistant, an ordinary change to a card that the person asked for is saved without a second approval. The reply shows a receipt of what was saved.
- A lorebook change is always a proposal, wherever it was asked for.
- No assistant deletes, publishes, imports or moves content, or starts an image. It can prepare an image idea for [Chara Studio](chara_studio.md), and the author reviews the image and its price there.
- On an older version of a card, and in an archived workspace, the assistants are read-only. Conversations stay readable.

## A turn

**Conversation.** A conversation is reused while it is about the document on screen. When a new form is saved for the first time, its conversation is bound to the saved card or book and goes on.

**Before sending.** On a saved document the client reads the saved revision first and sends it with the turn. If the document changed elsewhere, the server refuses with `ASSISTANT_TARGET_SNAPSHOT_STALE`. The client offers a reload and never retries that turn by itself.

**Retry.** A turn that may still have been accepted is resent with the same request id and the same body, so it cannot run twice. A turn that was refused before it was accepted is built again from the form as it is now.

**A cut stream.** When the stream closes without a result, the client reads the turn by its request id and uses that answer as if it had arrived. Only a complete result changes the form.

**Stop.** In the general assistant, Stop asks the server to cancel the turn. If the turn had already saved its change, the client shows the receipt. In the other assistants, Stop closes the stream and the server may still finish the turn. "Check conversation" shows what was saved.

**Unsaved edits.** In Chara Studio, a saved card replaces the form only when the turn changed something and the form has no unsaved edits. Otherwise the saved version waits behind "Load in editor".

**Unsent messages.** In the general, card and lorebook assistants they live in memory only, separate for each account, workspace, document and conversation. A page reload loses them. The novel assistant keeps its own copy.

## What the general assistant may read

The client sends identifiers and permissions. The server reads the content itself and checks each read.

- **Tool groups** are saved per account and workspace. Reading the guide, cards, lorebooks and novels starts on. Reading resources and conversations, and editing cards and lorebooks, starts off.
- **Source switches** are a second filter for the guide, the library, lorebooks, resources and novels. They live in the browser. A source is read only when its switch and its tool group are both on.
- **Focus** holds up to six records that the assistant reads first. It can still search the other enabled sources. A record whose source is off is left out.
- **Novels** can be limited to the story up to one saved scene. The limit applies to the chosen novel only.

Editing is available when the library or lorebook source and its read and edit groups are on. The person describes the change and the assistant finds the record. There is no target to select, and each request starts without one.

If a permission changed in another tab, the server refuses the turn and the page reads the saved settings again.

**The product guide** the assistant searches is the same localized text that the Docs page shows. Run `pnpm assistant:guide` after changing the guide. The script writes the result into a checkout of the API repository.

## Links in replies

- A link to a card or a lorebook previews on hover or keyboard focus. A click opens it over the conversation. Previews can be nested, locked and pinned to the focus list.
- A link to another page of the app, or to the web, opens in a new tab, so the conversation stays in place.
- A link to a feature that is off is plain text.

## History

The page lists the conversations of the current workspace, of every kind the account can use. A card, lorebook or novel conversation continues in its own editor. Seeing it on the page gives the general assistant no permission over that document.

## Known defects

- The small type label of a focused record has too little contrast, about 2:1 (`AssistantKnowledgePanel.tsx`).
- The source switches are stored under one browser key, so two accounts on the same browser share them (`useAssistantKnowledge.ts`).
- Saving the focus picker, or pinning a record from a preview, drops the saved pins whose source is off (`useAssistantKnowledge.ts`, `AppAssistantPage.tsx`).

## Not built: evaluation of the general assistant

There is no set of real tasks that measures the general assistant with a live model.

**Scope.** At least 60 authorized tasks in English and Spanish that cover answers, discovery, comparison, edits, creation, ambiguous requests and requests it should decline, with several runs per model. A run checks that the assistant picks the right record, tool and result, that cited facts are in the source, that partial reads are disclosed, and that nothing is read or written without permission.

**Open questions.** Which success rate is enough, and which time and cost targets apply once a baseline exists.
