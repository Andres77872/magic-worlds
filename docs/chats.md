# Character chats

A chat is a written conversation with characters that the AI plays. You talk as a persona, which is the card of the character you play. A chat has one character, or a group of 2 to 6.

| | |
|---|---|
| **Open it** | Sidebar → **Play** → **Chats**, or `#/chatroom` |
| **Who can use it** | Every signed-in account. Group chats need the **Group chats** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Cards](cards.md), [Adventures](adventures.md), [Scene images](chat_images.md), [Voices and narration](voices.md), [Voice calls](calls.md), [Lorebooks](lorebooks.md) |

## Start a one-to-one chat

| From | What to do |
|---|---|
| **Chats** | Choose **New chat**. |
| [Library](library.md) | Choose **New chat** on a character card, or in its menu. |
| [Home](home.md) | Choose **Start chat** on a card of **Your cast** or in the search results. |
| Home, while the workspace has no chats | Choose **Set up my first chat** or **Set up a chat**. The guide also lets you create the persona or the character if you have none. |
| [Chara Studio](chara_studio.md) | Choose **Try in chat**, select **New chat**, then **Open chat**. |

The **New chat** dialog of the Chats page has two steps.

1. **Choose who to chat with.** Search your characters by name, race, class or description. The selected card shows its opening line. Then select **Choose persona**.
2. **Choose who you play.** Pick a persona and select **Start chat**.

The chat opens empty and you write first. The opening line of the character is in the details panel.

Opening a chat does not save it. It is saved, and appears in Chats, when you send the first message or start a [voice call](calls.md) from it. Each new chat is a separate conversation, even with the same character.

A chat keeps its own copy of the character and the persona. If you edit a card later, the change reaches the chats you start after that, not the ones you already have.

## Which persona you play

Only persona cards can be chosen. The app suggests one in this order:

1. The **Default 1:1 chat persona** of the character card.
2. Your default persona.
3. In the **New chat** dialog, the first persona in the list.

From a card in Library or Home, the chat opens at once with the first or the second. If you have neither, the app asks you to choose. To play as somebody else, use **New chat** in Chats. To set these defaults, see [Cards](cards.md).

If you have no persona, the dialog offers **Create persona**.

## Start a group chat

1. Choose **New group chat** in Chats, or **Group chat** in Library.
2. Choose **Select** on 2 to 6 characters. You can search, and the characters already chosen stay selected.
3. Choose **Start group chat**.
4. Choose the persona who speaks for you, and confirm. Your default persona is preselected.

Each character answers for themselves. The characters and the persona are chosen when the chat starts.

## Find a chat again

The Chats page lists the chats of the current workspace, most recent first. Each card shows the picture, the title and how long ago the chat changed. Groups carry a **Group chat** badge. **Load more** shows older chats.

The search covers every chat of the workspace, not only the ones on the page. It looks at the title and the name of your persona. In a group it also looks at the names of the characters, and in a one-to-one chat at the race of the character.

Select a card to open the chat. Its menu, also available with a right click or a long press, has these actions:

| Action | Result |
|---|---|
| **Resume chat** | Opens the conversation |
| **Start voice call** | Opens a [voice call](calls.md). One-to-one chats only, with the **Voice calls** permission |
| **Delete** | Deletes the chat after you confirm. It cannot be undone |

Home also shows recent chats, under **Pick up a conversation**. A saved chat has its own address, so you can reload the page or bookmark it.

## The conversation screen

The messages and the message box are in the centre. The details panel is on the left. On a small screen, the bar at the top with the chat's title opens the panel.

| In the panel | What it is for |
|---|---|
| Character or group | Name, picture, race, opening line and description. A group lists every member |
| **You are** | The persona you play |
| **Codex** | Extra cards for this chat |
| **Lorebooks** | Lorebooks attached to this chat, and its [**Session memory**](lorebooks.md#guide-what-a-session-remembers). Appears once the chat is saved, with the **Lorebooks** permission |
| **For chats** | The character images used in [scene images](chat_images.md). Appears once the chat is saved |
| **Scene narration** | One recording of the latest finished reply, where it is offered. Needs the **Voices** permission. See [Voices and narration](voices.md) |
| **Call** and the character's name | Starts a voice call. One-to-one chats only, with the **Voice calls** permission |
| **Edit character** | Opens the card in its editor. In a group, each member has **Edit** |

In a saved one-to-one chat, with the **Voices** permission, the panel says when the voice of the chat differs from the voice on the character card. **Use the card's current voice** updates it.

## Write a message

Write what you say or what you do. Press Enter to send, or Shift + Enter for a new line. On a touch keyboard, Return adds a line and you tap **Send message**.

The message box also has:

- **Auto-narrate on** or **Auto-narrate off**. Prepares the narration of each new reply when it finishes. It needs a limit per turn and the **Voices** permission. See [Voices and narration](voices.md).
- **Generated images on** or **Generated images off**, and the image model. See [Scene images](chat_images.md).
- **Clear messages**. See [Clear or delete](#clear-or-delete).
- The model that writes the replies.

When there is little width, the first three are behind **Chat settings**.

Before the first message, a one-to-one chat offers **Insert a sample greeting**. It fills the message box and sends nothing.

While a reply arrives you can keep writing your next message. **Stop response** ends the reply.

## Read the reply

A reply can mix narration, speech and thoughts. While it arrives, a line says who is speaking or thinking. Thoughts are marked "… thinks". In a group, each speaker has a name and a picture.

- **Suggested Actions** can appear under a reply. Choosing one puts its text in the message box, in place of what you had written. You can edit it before you send it.
- With the **Lorebooks** permission, words that match a lorebook attached to the chat are underlined, in the messages and in the message box. Ctrl-click or Cmd-click one to open its entry. On a touch screen, tap it in a message.
- With the same permission, **Lore for this reply**, under each reply, shows which lore was used. See [Lorebooks](lorebooks.md).
- If you scroll up, a button takes you back: **Jump to latest message**, or **New messages** when something arrived.
- Turns from a call carry a **Voice call** mark. **View call transcript** opens the transcript.

## Actions on a message

| Action | On | Result |
|---|---|---|
| **Copy message** | Any message with text | Copies the text |
| **Edit message** | Your messages and finished replies, except turns from a call | Changes the saved text. Ctrl+Enter saves, Escape cancels |
| **Regenerate** | The latest reply | Writes another version and keeps the earlier ones |
| **Previous version**, **Next version** | The latest reply, when it has several versions | Changes the version shown. The chat continues from that one |
| **Delete message** | Any message | Deletes only that message, after you confirm |
| **Play narration** | Finished replies, with the **Voices** permission | Reads the reply aloud. See [Voices and narration](voices.md) |

While a reply is being written, you can copy messages but not change them.

Editing your own message does not rewrite the answer. To answer your latest message again, use **Regenerate**. After you send another message, the earlier reply keeps the version that was shown.

If the last message is yours, for example after you delete a reply, choose **Generate Response** to get an answer.

Each reply can also carry [scene images](chat_images.md).

### When a reply does not finish

A reply that you stop, or that fails, is not part of the conversation. When the text you already saw was kept, it stays on screen, marked **Incomplete**, and you can copy it or delete it. Otherwise a short notice says what happened. **Try again** writes a new reply in its place.

If the connection drops, the app says so and reconnects.

## Add cards with the Codex

The Codex holds extra cards whose context stays available in the following replies. It accepts characters, worlds, items and, with the **Adventures** permission, adventure templates. You can add them before or after the first message.

1. Choose **Add cards** in the **Codex** section.
2. Choose a type. Search, or filter by collection.
3. Select one or more cards and add them.

Each card is copied into this chat. Select its name to preview it. The switch turns it off without removing it. Removing it asks for confirmation and leaves the library card alone.

The line under each card compares the copy with your library:

| Text | Meaning |
|---|---|
| **Using v2**, for example | The saved version this chat has |
| **Latest saved version** | The copy is up to date |
| **Older version** | The library has a later version |
| **Unpublished changes** | The library card has a draft |
| **Source unavailable** | The library card cannot be found. The chat keeps its copy |
| **Version not tracked** | The card is an adventure template. Its versions are not compared |

The characters of the chat and your persona are already in its context, so they cannot be added again.

A card can have triggers: words that bring it into the scene when they appear in the chat. See [Cards](cards.md).

## Choose the model for this chat

The model button in the message box names the model that writes the replies. Under **Use for**, choose what your pick applies to:

- **This chat** keeps a model for this conversation only. To give it up, choose the row marked **Same as all character chats** or **Same as all group chats**.
- **All character chats**, or **All group chats**, changes it for the chats that do not keep their own model.

The model cannot be changed while a reply is being written. If it runs on your own provider key and the key is missing, the app asks for it when you send. Your message stays in the message box. See [AI settings](ai_settings.md).

For the limits of your account, see [Credits and limits](credits.md).

## Clear or delete

**Clear messages** empties the conversation and keeps the chat. It also deletes the saved transcripts and audio of its calls. The app asks you to confirm.

**Delete**, on the Chats page or in Home, removes the whole chat.

In an archived [workspace](workspaces.md) you can read chats, copy messages and play saved narration. You cannot write, edit, start, call or delete.

---

[Wiki home](README.md) · Source: [`src/features/characterChat`](../src/features/characterChat/), [`src/features/interaction`](../src/features/interaction/), [`src/features/codex`](../src/features/codex/)
