# Roadmap

What is left to do in the client and with its paired API. Finished rows are removed. Behaviour that exists is described in the [documentation index](README.md), and access rules in [feature availability](FEATURE_STATUS.md).

Security findings, moderation operations, voice release gates and provider questions are kept in the API repository.

## Checks before a release

These features are built. The listed check needs the deployed client, API and providers.

| ID | Area | What to check |
|---|---|---|
| REL-01 | Release | Record the client bundle, the API and schema versions, the group grants and the enabled profiles. Open a route whose feature is not granted and confirm the page and the API both refuse it. |
| WS-01 | [Workspaces](workspaces.md) | Deep links to a non-default workspace, read-only archived workspaces, copying cards with what they depend on, and switching in two tabs at once. |
| LLM-01 | [Models](models_and_voices.md) | Each activity on an app model and on a personal key, including a retry. Add a custom provider with a real endpoint. |
| CALL-01 | [Voice](voice.md) | Browsers and real devices: microphone, interruptions, reconnection and session end. Measure the time to the first audible reply. |
| LORE-01 | [Lorebooks](lorebooks.md) | Keyword and resource scenarios with an accurate trace, and extraction retries without duplicates. |
| ADV-01 | Adventures | Create, play, edit, delete and reload a session. After each change, `/messages` must match the visible history. Writes are refused during an active turn and in an archived workspace. |
| GROUP-01 | Group chats | Single chats keep working for an account without the group grant. |
| CHAT-01 | [Chatroom](chatroom_reading.md) | How often each model's reply fails the segment format. Decide whether the server may retry once by itself. |
| COM-01 | Community | Open a shared link signed in, signed out and after it is revoked. |
| ASST-01 | [Assistants](assistants.md) | A disabled kind answers `503 ASSISTANT_DISABLED` and the client makes no further call. An interrupted request recovers without writing twice. |
| STREAM-01 | Streaming | Through the public proxy, text appears before the final event, Stop interrupts, and a dropped connection recovers without a second generation. |
| EXPORT-01 | PNG export | Render a card with a private portrait, and check size, fonts and the error when the renderer is missing. |
| LAND-01 | Landing and first chat | Real iOS and Android devices, VoiceOver and TalkBack, an IME, and one first chat that is sent, answered and resumed. |
| IMG-01 | [Chara Studio](chara_studio.md) | How well each model keeps a character's identity, and what each route spends. |
| IMG-02 | [Chara Studio](chara_studio.md#automatic-scene-references) | Automatic scene references with the released agents and each image model. |

## Not built

| ID | Area | Scope |
|---|---|---|
| CALL-02 | Group calls | One shared call with a voice per character, one speaker at a time, interruption between speakers and a transcript with names. Calls are one-to-one today. |
| CALL-03 | [Voice](voice.md) | Trim the saved recording of an interrupted reply to the part that was heard. Its text is already cut. |
| CHAT-02 | [Chatroom reading design](chatroom_reading.md#not-built-one-narrative-style-for-both-sides) | The player's turn in the same narrative type as the AI's, the persona's name, and consistent spacing and group headers. |
| ACT-01 | [Activity views](activity_views.md) | Defects that remain in the chat, adventure, call, novel and notification lists, and one shared list pattern. |
| CARD-01 | [Cards](cards.md) | Draft defects, and which extra card fields become first-class. |
| NOV-01 | [Story Studio](novel.md#not-built) | The items under "Not built". |
| ONB-01 | [Onboarding](onboarding.md#not-built) | Progress saved on the server, the interest survey and owner totals. |
| IMG-03 | [World and object art](chara_studio.md#proposal-world-and-object-art) | A proposal, with no decision yet. Painted masks are under consideration. |
| CRED-01 | [Quota groups](credits.md#not-built-quota-groups) | A proposal, with no decision yet. |
| ASST-03 | [Assistants](assistants.md#not-built-evaluation-of-the-general-assistant) | An evaluation of the general assistant with a real model. |
| MCP-01 | [MCP](mcp.md#not-built-an-app-inside-the-client) | A proposal for an app inside the connected client, with no decision yet. |
| FLAG-01 | [Feature flags](feature_flags.md) | The review date of the nine flags has passed. For each one, release it to everybody and delete the flag, or set a new date. |

## Chat and home

UX-01. Confirmed in the source:

- Unsent text in the chat composer is lost on reload.
- The editor of a turn closes when it is saved. If the save fails, the edited text is lost.
- Pages have no title of their own, no "skip to content" link, and a route change does not move focus.
- On the home page, a failed story open or a failed deletion is only logged to the console.
- Landing images have no `srcset`.
- The sidebar has no New button, quick search or credit balance.
- Guests cannot chat before they register. That needs anonymous sessions in the API.
