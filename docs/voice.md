# Voice

Voices read chat replies aloud and speak in one-to-one calls. This page describes the client. The server contracts are in the API repository: `docs/api_usage/voice.md` for calls, `tts.md` for narration, and `voices_context.md`, `voices_catalog.md` and `voice_presets.md` for voices.

| Part | What it does | Code |
|---|---|---|
| Narration | Reads a finished reply, each line in its speaker's voice. A segment that failed is skipped and the next one plays. | [TurnNarration.tsx](../src/features/interaction/components/TurnNarration.tsx), [narrationQueue.ts](../src/features/interaction/utils/narrationQueue.ts) |
| Scene narration | Reads a whole reply as one recording, when the server offers it. | [SceneNarrationPanel.tsx](../src/features/interaction/components/SceneNarrationPanel.tsx) |
| Calls | A hands-free call with one character, with captions and a saved transcript. | [CallScreen.tsx](../src/features/call/components/CallScreen.tsx), [useVoiceCallController.ts](../src/features/interaction/hooks/useVoiceCallController.ts), [voiceSocket.ts](../src/infrastructure/api/voiceSocket.ts) |
| Voice Studio | The voice catalog and the account's saved voices, at `#/voices`. | [VoiceStudio.tsx](../src/features/voices/components/VoiceStudio.tsx) |
| Voice picker | The one control that chooses a voice. See [models and voices](models_and_voices.md). | [VoicePicker.tsx](../src/features/voices/components/VoicePicker.tsx), [voiceStore.ts](../src/shared/voice/voiceStore.ts) |
| Root voice console | Catalog, creation, acceptance, defaults, global presets, Library, lab, metrics and reports, at `#/admin/voices`. | [AdminVoicesPage.tsx](../src/features/admin/voices/components/AdminVoicesPage.tsx) |

## Availability

- Narration, the catalog and Voice Studio need the `voices` grant. Calls need `calls` and `voices`. There is no build variable for either. See [feature flags](feature_flags.md).
- The server also reports whether narration and calls are available now. If that read fails, the client treats them as available and the server decides. A Fish Audio voice is the exception: it cannot start a call until the server confirms that Fish calls are healthy.
- The providers are ElevenLabs and Fish Audio. [speechAdapters.ts](../src/shared/voice/speechAdapters.ts) lists their models. A new Fish voice uses the model the server offers, which is S3 Pro when the voice accepts it. A stored Fish voice without a model plays Drama 3.

## Behavior

- The catalog, saved voices, consent, usage limits and the limit of one live call belong to the account. Chats, calls and narration jobs belong to a workspace. Switching workspace ends the live call first.
- A card or chat keeps a copy of the voice it was given. Later edits to a saved voice do not change that copy.
- The voice picked for a call is remembered in this browser, per account and character. It never changes the card or the chat.
- If that pick is one of the account's own saved voices, the call uses its current settings, including edits made in another tab. A recommended voice, a catalog voice and the chat's own voice keep the settings they were picked with.
- A call needs the consent version the server asks for. `voice-v2` names ElevenLabs. `voice-v3` names ElevenLabs and Fish Audio.
- Speech is detected in the browser by sound level. After 550 ms of silence the turn ends and the recording is uploaded.
- Speaking over the character interrupts it after 500 ms of speech. This needs echo cancellation, and it does not act in the first 3 seconds of audio of a call. The Interrupt button always works.
- After a dropped connection the client tries to resume the call for 15 seconds. The text of the reply is kept. Audio that was lost is not replayed.
- The transcript and the character's audio are saved with the chat. Microphone recordings are not. Prices and limits are in [credits](credits.md).

## Known defects

These were read in the code. None has been reproduced in a real call.

| Defect | Where |
|---|---|
| With echo cancellation off, the screen says that interrupting by voice is disabled. The client still uploads speech captured while the character talks, and that can cut the reply. | `useVoiceCallController.ts` |
| A short answer such as "no" or "stop", said entirely while the character talks, is dropped. The 500 ms minimum for interrupting also decides what is recorded. | `useVoiceCallController.ts`, [voiceVadProcessor.worklet.js](../src/features/interaction/audio/voiceVadProcessor.worklet.js) |
| A dead connection is noticed after 50 to 75 seconds. By then the server has ended the call, because it waits 20 seconds. | `voiceSocket.ts` |
| An upload that never gets an answer has no time limit, and a `429` is not retried. That utterance is lost. | [voiceSegmentQueue.ts](../src/features/interaction/audio/voiceSegmentQueue.ts) |
| On iPhone, if streamed playback does not start, the fallback waits 2 seconds. | [voicePlaybackBuffer.ts](../src/features/interaction/audio/voicePlaybackBuffer.ts) |
| A change of microphone or a suspended audio context during a call is not noticed. Only the end of the microphone track is. | [useMicrophoneCapture.ts](../src/features/interaction/hooks/useMicrophoneCapture.ts) |
| A voice preview refused because the account is new shows a generic error. Calls and narration explain the wait. | [useVoicePreview.ts](../src/features/voices/useVoicePreview.ts) |
| In the voice editor, the sample line for directions stays in the first language when the voice's language changes. | [VoicePerformancePanel.tsx](../src/features/voices/components/VoicePerformancePanel.tsx) |

## Not built

- Call setup runs in sequence: microphone, consent, model, then connection. There is no ringing tone or greeting while it connects.
- The access token is refreshed only after a request is refused, so an upload can wait for the refresh.
- When a reply is interrupted, its saved text is cut to what was heard. Its saved recording is not trimmed.
- Group calls.
- Streaming the microphone during speech, and a learned end of turn. This is a proposal with no decision. It is in the API repository, `docs/voice_roadmap.md`.

## Device checks with no record

- iPhone Safari: permission, playback fallback, interruption, reconnection, and sound quality while the microphone is open. WebKit bugs 326286 and 311451 describe crackling and a drop to mono.
- Firefox: the same checks.
- Edge: whether it removes the character's voice from the microphone.
- A slow connection. Each block of audio waits up to 5 seconds for the browser's confirmation before the next one is sent, which can leave gaps.

## Identifiers in comments

Source comments and some texts of the root console cite ids such as `L-2`, `S-22`, `D26` or `05 §8.7`. They come from a design record that is no longer kept. The code is the authority. The ids still in use are in the API repository, `docs/voice_roadmap.md`.
