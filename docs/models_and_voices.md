# Models, voices and keys

This document describes how a person chooses the model or voice behind each activity, what the client sends, and how it keeps a provider key.

Related documents:

- [Pickers](../src/ui/docs/patterns/Pickers.mdx): the panel, its rows and its copy.
- [Voice](voice.md): narration, calls and Voice Studio.
- [Chat images](chat_images.md): scene images in a chat.
- [Credits](credits.md): what an app model costs.
- The HTTP contract is in the API repository, `docs/api_usage/profiles.md`.

## What a person sees

A person sees three things: a model, whether it is *Recommended* or their own choice, and, for some models, a key. The word *profile* is used only in the API and in the administration pages.

There are four pickers. All of them read shared state and none of them makes its own request.

| Picker | Chooses |
|---|---|
| `ModelPicker` | The text model of an activity, or of one chat |
| `ImageModelPicker` | The image model |
| `MusicModelPicker` | The model for theme songs |
| `VoicePicker` | A voice |

The AI settings page (`#/ai-settings`) has four tabs.

| Tab | Contents |
|---|---|
| Text | The model of each activity, the default, and the person's own models |
| Images | The image model and the person's own image models |
| Voice | A count of saved voices, a link to Voice Studio, and the music model |
| Keys and usage | The provider keys their own models need, and the request usage table |

A model that cannot run an activity is listed under *Not available here* with the reason the server gives. If a saved choice stops working, the picker says so. It never switches to another model by itself.

## Text models

### One read per tab

`GET /llm/context` answers what every text model control needs: the activities, the models the person can choose, what each activity uses now, and which model cannot run which activity. `src/shared/ai/modelContext.ts` holds the answer once per tab.

- The client treats a read as fresh for 30 seconds.
- After that, the next control that appears sends `If-None-Match`. An unchanged document answers `304` without a body.
- Regaining focus or the network also triggers a check when the document is no longer fresh.
- Saving a model, publishing one, or a refusal that shows the document is old makes the client read it again at once.
- An account change discards the document.

### Saving a choice

Each choice is one write. The server answers with the whole new document. The control shows the choice immediately and puts the earlier one back if the write fails.

| Choice | Write |
|---|---|
| A model for one activity | `PUT /user/llm/preferences/features/{feature}` with `profile_id` |
| Follow the app in one activity | The same route with `"choice": "recommended"` |
| Remove the choice of one activity | `DELETE` on the same route |
| Several activities at once | `PUT /user/llm/preferences/features` |
| The default | `PUT /user/llm/preferences/default` |

*Recommended* and *no choice* differ when the person has a default. *Recommended* follows the app and ignores the default. An activity without a choice follows the default.

### A chat's own models

An adventure, a character chat and a group chat can each keep a text model and a scene image model of their own. The server stores both, so they follow the chat to every device. They arrive with the chat's messages as `model_choices`. `src/shared/ai/chatModels.ts` holds them.

- When `model_choices` is null, the client does not know what the chat keeps. It does not treat the chat as empty.
- A choice made in a draft chat is held in memory and saved when the chat is created.
- A new chat and a copied chat start without models of their own.
- A voice call in the same chat does not use the chat's own text model. It has its own choice.

### Which model runs

The server picks the first of these that exists:

1. The model the request names.
2. The chat's own model, for a turn of that chat.
3. The person's choice for the activity.
4. The person's default.
5. The app's choice for the activity.
6. The app's default.

- An activity set to *Recommended* skips step 4.
- A voice call never uses step 4, because a default can be a model on the person's own key.
- The app alone chooses the writers of image prompts and of theme songs.
- A choice that cannot run is refused with a code. The server does not continue to the next step or to another payer.

The client names a chat's own model in every turn it sends. Step 2 applies to requests that name no model.

### Sending a request

- For an app model, the client builds the request from the document it holds, without another request. It includes the published revision it knows.
- For a model on the person's own key, the client asks the server to resolve it once per activity, model and revision. The answer says where the key goes.
- If no document could be read, the request is still sent and the server decides.
- `PROFILE_REVISION_CHANGED` means the model was published again. The client reads the document again and the person retries. It does not resend by itself.

Every failure code of a model request has its own message in `llmProfiles.recovery`. `src/features/llmProfiles/llmRecovery.ts` lists the codes and its test checks that each message exists.

## Image and music models

Image models come from `GET /images/profiles` and music models from `GET /theme-songs/models`. Each list is held once per tab with the same 30-second window. A change in one tab tells the other tabs to read again. The message carries no choice, account or key.

An image request uses the model it names, then the person's default, then the app's default. A chat names its own scene model when it keeps one.

- For a card image, the editor stops when the person's default was skipped because it cannot run. The person accepts a replacement before generating.
- For a chat scene, a default on the person's own key is skipped. The scene uses the app's default.

## Voices

`src/shared/voice/voiceStore.ts` holds two kinds of data, each with the same 30-second window:

- `GET /voices/context`: capabilities, saved voices, whether each can be used, preview lines and previews left.
- `GET /voices/catalog`: one list per set of filters.

Each voice says separately whether it can narrate and whether it can speak on a call. A call setup reads the voices for its own chat, because the chat's language decides which voices can take the call.

A saved voice is copied to the place where it is applied. Editing it later does not change the characters that already use it.

## Keys

A person's own model runs on their own provider key. `src/infrastructure/api/providerKeyVault.ts` keeps the key in the memory of the tab.

- The key is never written to browser storage.
- It travels in the body of the request that needs it, or in the chat message sent over the WebSocket. It is never part of a URL or of the WebSocket subprotocol.
- It belongs to a provider address, not to an activity. Two activities on the same provider share it.
- If the provider rejects a key, the client forgets that key.
- A retry or a recovery of a request on the person's own key asks for the key again.
- The app's text about keys describes only this browser behavior. `src/features/llmProfiles/llmCustodyCopy.test.ts` checks it.

For each unfinished request the client also remembers the model and revision it was sent with, without the key. A retry reuses them.

| Event | Key | Model of an unfinished request |
|---|---|---|
| The tab reloads | Lost | Lost |
| The access token is renewed in the same login | Kept | Kept |
| The session expires | Dropped | Kept |
| Sign-out, another account, or another tab ends the session | Dropped | Dropped |
| The server reports another project | Text keys are dropped | Kept |

### Testing a key locally

A text key may travel over HTTP only in a development build, and only when both the page and the API use `localhost`, `127.0.0.1` or `[::1]`. Any other HTTP address is refused with `LLM_CREDENTIAL_HTTPS_REQUIRED`. An image key always needs HTTPS, also in development.

Never put a secret in a `VITE_` variable. Vite writes those values into the published bundle.

## Where the code is

| Part | Location |
|---|---|
| Text model state | `src/shared/ai/modelContext.ts`, `src/shared/ai/useModelChoice.ts` |
| A chat's own models | `src/shared/ai/chatModels.ts` |
| A model resolved for an activity | `src/shared/ai/resolvedProfile.ts` |
| Image and music model state | `src/shared/ai/imageModels.ts`, `src/shared/ai/musicModels.ts` |
| Voice state | `src/shared/voice/voiceStore.ts` |
| Connected pickers | `src/features/llmProfiles/`, `src/features/imageProfiles/`, `src/features/musicModels/`, `src/features/voices/components/` |
| Picker and key views | `src/ui/components/ai/` |
| Building a request | `src/features/llmProfiles/LlmSessionProvider.tsx`, `src/infrastructure/api/llmPreparation.ts` |
| Waiting for a missing key | `src/shared/ai/keyGate.ts`, `src/shared/ai/keyRequests.ts`, `src/features/llmProfiles/KeyBar.tsx` |
| Keys and unfinished requests | `src/infrastructure/api/providerKeyVault.ts`, `src/infrastructure/api/llmIntent.ts` |
| AI settings page | `src/features/aiSettings/` |

## Not built

Neither of these has been decided.

**Image default that cannot run.** When a request names no image model and the person's default cannot run, the server uses the app's default. The payer can then change from the person's key to app credits.

- Decision: whether the server may continue only to a default with the same payer.
- Scope: image requests that name no model. Card images in the app already ask first.
- Open question: what the server answers when no default with the same payer can run.

**Default narrator voice.** A person cannot save a narrator voice for all their adventures. An adventure uses the narrator chosen for it, then the app's narrator.

- Decision: whether an account keeps a default narrator.
- Scope: one more stored choice, and a picker in the Voice tab.
- Open question: whether it applies to adventures that already exist.
