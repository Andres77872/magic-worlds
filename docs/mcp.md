# MCP connector

Magic Worlds has an MCP server. An app such as Claude, Codex, ChatGPT or Gemini CLI connects to it with the author's account. It then reads what the author shares in each workspace and proposes changes to it.

The server address is `https://api-magic-worlds.arz.ai/mcp`.

## Connect an app

The user guide is the MCP page inside the app, at `#/docs?view=mcp`, in English and Spanish. It has the steps for each client, the tools, example requests and how to refresh an old tool list.

The command-line clients need one command:

```sh
claude mcp add --transport http magic-worlds https://api-magic-worlds.arz.ai/mcp
codex mcp add magic-worlds --url https://api-magic-worlds.arz.ai/mcp
gemini mcp add --transport http magic-worlds https://api-magic-worlds.arz.ai/mcp
```

Sign-in is OAuth in the browser. There is no API key.

## How it behaves

- **Sharing.** The author chooses the tools of each workspace in **General assistant → Context → MCP connections → Permissions**. Until the first save, a connection gets the tools that are on in the General assistant for that workspace. Collections, creating resources and accepting its own changes are never inherited.
- **One choice per workspace.** A save applies to every connection in that workspace. It also discards the proposals that are not saved yet.
- **Proposals.** An app never writes directly. It stages a change, and approving that change saves it. With **Accept its own changes** shared, the app can accept its own proposals and must then apply them.
- **Drafts.** A change to an existing card or lorebook goes to its [draft](cards.md#drafts). A new card is saved as accepted. A new lorebook starts published. Only the author publishes a draft.
- **Where the author reviews.** In **Notifications → Needs approval** for every workspace, in **MCP connections → Changes** for the open one, and in the editor of a card or lorebook that has a change waiting. Part of a lorebook change can be left out. Deletions need a separate confirmation.
- **Images.** An image sent for a saved character or persona waits in [Chara Studio](chara_studio.md) as an image draft.

Limits:

- Novels and chats are read-only.
- Resources can be created but not edited or deleted.
- No tool manages workspaces, publishes or restores a version, generates images or audio, or changes a model or voice choice.
- Provider keys, payments, sign-in, MCP permissions, account deletion and administration stay in the app.

## Code in this repository

| Piece | File |
|---|---|
| Permissions and the queue of changes | [AssistantMcp.tsx](../src/features/appAssistant/components/AssistantMcp.tsx) |
| Review of one change | [McpReviewCard.tsx](../src/features/appAssistant/components/McpReviewCard.tsx), [McpReviewSummary.tsx](../src/features/appAssistant/components/McpReviewSummary.tsx) |
| Review from Notifications | [McpNotificationReview.tsx](../src/features/notifications/components/McpNotificationReview.tsx) |
| Notice inside an editor | [WaitingChange.tsx](../src/features/appAssistant/components/WaitingChange.tsx) |
| Actions the permissions panel lists for each tool, and which tool needs which | [toolCatalog.ts](../src/features/appAssistant/toolCatalog.ts) |
| In-app guide: address, commands and order | [mcpContent.ts](../src/features/docs/components/mcpContent.ts) |
| In-app guide: text in both languages | [docsMcp.ts](../src/app/i18n/locales/docsMcp.ts) |

`MCP_ACTIONS` in `toolCatalog.ts` must list the same actions as the tool descriptors the API serves.

The contract is in the API repository, `docs/api_usage/mcp.md`. It covers sign-in, tools and arguments, review routes, limits and errors.

## Known defects

### Reproduced

- The Chara Studio index does not show a character that a connected app created until the page is reloaded. The index uses the list the tab already holds, while the character pickers read it again when they open.
- Card search from a connected app matches only the draft's name. See [card defects](cards.md#known-defects).

### Read in source, not reproduced

- The permissions panel does not list the `review` action of `mw_cards_read`, which the API offers.
- An app cannot read the published text of a lorebook that has a draft. `mw_lorebooks_read` has no `basis` argument, and the card tool does.
- The review shows one message for almost every refusal: that the proposal expired or its content changed. It says the same when the app cancelled the proposal or the permissions changed.
- The review names the tool and the workspace, not the app that sent the change.

## Not built: an app inside the client

A proposal to show the review and the context inside the MCP client, with no decision yet.

**Decision to take.** The API would serve one static, versioned HTML resource, `ui://magic-worlds/assistant-v1.html`, with the type `text/html;profile=mcp-app`. It would hold no account state. Every account, scope and write check would stay on the server. Today the server offers tools only.

**Scope**

- Workspace choice, shared tools and sources, focus records and the novel reading boundary.
- The exact change, with a separate confirmation for deletions, and the receipt.
- The client keeps its own model choice and its own chat history.

**Rules it would follow**

- No credentials in the resource.
- Saved text is shown as inert text. Links in it are never fetched.
- The content security policy allows only the domains it needs.
- Links to Magic Worlds are built from one fixed app address.
- Opening a review link approves nothing.
- A text-only client keeps every function.
- English and Spanish copy, keyboard use and readable changes on a narrow screen.

**Open questions**

- Can a decision made inside the client count as the author's approval?
- Which clients come first?
- How does it fit with today's tools and the review that already exists in the app?
