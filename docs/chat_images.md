# Scene images in chats

An AI reply in a chat, a group chat or an adventure can carry scene images. They follow a lifecycle of their own, beside the text. The text always arrives first, and a failed image never touches it.

This page covers the client. The wire contract, the limits and the references are in the API repository, `docs/api_usage/image_generation.md`. Prices are in [credits](credits.md). Reference images come from [Chara Studio](chara_studio.md), and only character and group chats send them.

| Piece | File |
| --- | --- |
| Socket protocol | [chatSocket.ts](../src/infrastructure/api/chatSocket.ts), [useAdventureChatSocket.ts](../src/features/interaction/hooks/useAdventureChatSocket.ts) |
| Store, pure functions | [chatImageStore.ts](../src/features/interaction/utils/chatImageStore.ts) |
| Polling, recovery and regeneration | [useChatImages.ts](../src/features/interaction/hooks/useChatImages.ts) |
| Images of one turn | [ChatTurnImages.tsx](../src/features/interaction/components/ChatTurnImages.tsx) |
| Composer control | [ChatImageControl.tsx](../src/features/interaction/components/ChatImageControl.tsx), [useChatImageSettings.ts](../src/features/interaction/hooks/useChatImageSettings.ts) |
| Details and regeneration | [ChatImageDetailsDialog.tsx](../src/features/interaction/components/ChatImageDetailsDialog.tsx) |

## From the reply to the image

1. The reply ends with `done`. When it says `image_scheduled`, the turn shows a "starting" placeholder.
2. Each image job then sends `image_job`, and finally `image_complete` or `image_failed`.
3. A reply can have several jobs: the automatic one and every regeneration. All of them are kept, and the turn pages through them.

An `image_failed` without a job id means that the image never started, for example because a limit was reached or a key is missing. It ends the placeholder.

A chat message that carries an image choice waits for the server's `ready` frame. That frame says whether the server offers scene images, and the composer hides its image control when it does not.

## Store rules

- Images are kept by assistant message and then by job. A frame is matched by its ids only. The client never attaches an image to the newest reply as a guess.
- A frame for a message that is not on screen yet waits until the message appears.
- A finished job never goes back to running. Repeated and out-of-order frames change nothing.
- Loading, editing, deleting or switching a version merges the server's list of images by job. A job that only the live socket knows is kept.

## Recovery

Socket delivery is best effort, so the client also reads.

| Situation | What the client does |
| --- | --- |
| A job is unfinished | Polls it after 2 s, then 4 s, then every 10 s. It polls while the page is visible, with or without focus |
| An image was announced and no job has arrived | After 10 s it reads the images of that message. After 30 s it says that the image did not start and offers a retry |
| A history read could not include the images of a message | Keeps what is on screen and reads that message again, at most every 10 s |
| The answer to a regeneration was lost | Looks up the receipt of the same request before it offers another attempt, so the same order is not placed twice |

## On screen

- Images sit below the text of the reply and above the suggested actions. They are never part of its Markdown.
- One box with a fixed aspect ratio carries every stage, so the layout does not jump.
- The pager shows the newest image first and moves to an image that has just started. Older images can be viewed while a new one is generated.
- A reply without an image offers a button to illustrate it. In an adventure the button needs a reply that carries a scene description.

**Composer control.** A switch turns images on or off for the next turns. It is saved for each chat in the browser under `mw:chat-image:<kind>:<sessionId>`. A new chat starts from the last setting used for that kind, and images start on. The image model is not kept there: the server stores it with the chat, so it is the same on every device.

**Details dialog.** It shows the image, the scene description, the model and how the image was made. The description can be edited, and a new image can use the edited text and another model. The new image is added and the previous one stays. The dialog is read-only when the chat cannot make new images. A description that contains a link or `data:` is refused before it is sent. The client sets no length limit. With character references, the server refuses a description that does not fit the image model's prompt (`VISUAL_SCENE_TOO_LONG`).

**Personal keys.** A provider key is read from the tab's memory when a request leaves and is sent with that request only. It is not stored with the turn or with a retry.

## What the client may show

- Job ids, images served by the API, normalized states and filtered error messages.
- The scene description and the prompt sent to the model, in the details dialog only and as plain text. They come from the HTTP list, never from socket frames.

The client never shows signed provider URLs, raw provider responses, keys, local paths or inline image data. The store drops asset URLs and error texts that contain them. The browser talks to the API only, never to an image provider.
