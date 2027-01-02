# Adventures

An adventure is a story you play by writing. The AI is the Game Master: it narrates the world and plays the cast. You write what your persona does, and the story continues from there.

| | |
|---|---|
| **Open it** | Sidebar → **Play** → **Adventures**, or `#/active-adventures` |
| **Who can use it** | Accounts with the **Adventures** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Cards](cards.md), [Character chats](chats.md), [Scene images](chat_images.md), [Voices and narration](voices.md), [Lorebooks](lorebooks.md) |

## Template and session

An adventure template is a card in your library. It holds the premise, the cast, the worlds and the directions for a story. You create and edit it in [Cards](cards.md).

When you begin a template you get a session. A session is one playthrough, with its own messages and its own copies of the cards. Begin the same template again to get a separate session. Later changes to the template do not reach the sessions you already have.

| From the template | In the session |
|---|---|
| Name | The title of the session |
| Premise | The **Scenario**, which you can edit |
| Worlds and cast | Copies that you can edit, add to or remove |
| Opening, stakes, opposition, objectives and direction | Part of the session's copy of the template. The panels do not list them |
| Persona | Replaced by the persona you choose when you begin |

## Begin an adventure

1. Choose the template.
   - In [Library](library.md), select the adventure card, or choose **Begin adventure** in its menu.
   - In [Home](home.md), choose a card under **Start a new adventure**, the featured adventure or a search result.
2. Under **Begin as**, choose your persona. Your default persona is preselected. Only persona cards are listed, and **Create persona** appears when you have none.
3. Choose **Begin adventure**.
4. Write what your persona does first.

The session is saved, and appears in Adventures, when you send the first message. You can change its scenario and cards before that.

## The play screen

| Area | What it has |
|---|---|
| Left panel | Scenario, lorebooks, persona, world, characters and narration |
| Centre | The story and the message box |
| Right panel | **Adventure log**: every turn in order, with its time, who wrote it (**You** or **GM**) and its first two lines |

On a small screen, the buttons of the top bar open the two panels: **Adventure details** and **Adventure log**.

Progress saves automatically.

## Play a turn

1. Write what your persona does or says, and send it.
2. The Game Master answers. A reply can mix narration, speech and thoughts of the cast, and each speaker is named. While it arrives, a line says who is speaking or thinking.
3. Go on with your own words, or choose one of the **Suggested Actions** when they appear under the reply. It fills the message box, in place of what you had written, and you can edit it before you send it.

**Stop response** ends a reply. A stopped or failed reply is not part of the story, and **Try again** replaces it.

You can also:

- Copy, edit or delete messages.
- **Regenerate** the latest reply. Every version is kept, and you can switch between them until you send the next message.
- Ask for an answer with **Generate Response** when the last message is yours.
- Turn automatic narration and scene images on or off in the message box.
- Choose the text model, for **This chat** or for **All adventure chats**.

These controls work as in [Character chats](chats.md).

**Clear messages** starts the adventure over, after you confirm. It clears every turn and keeps the cast, the world and the persona.

## Change the session's cards

The persona, the worlds and the characters in the left panel are copies that belong to this session. Editing or removing them does not change your library cards. A card with a theme song has a play button.

Select a card to preview it. Choose **Edit** in the preview to open its details, then **Edit card** to change it and **Save changes** to keep the result.

| Card | What you can edit |
|---|---|
| Persona or character | Name, race, description, attributes, triggers, picture and theme song |
| World | Name, place type, genre, description, world details, triggers, picture and theme song |

A theme song that you generate there is made for the library card that the copy came from. See [Images, theme songs and music](media.md).

The details also show:

- **New version**, when your library has a later version of the card. The session keeps its own copy.
- **Remove from adventure**, or **Remove persona**.

To add cards, use **Add world** and **Add character**. You can pick several at once. The list leaves out the cards that are already in the session. To change your persona, remove the current one and use **Choose persona**.

To change the premise, choose **Edit scenario**.

Changes cannot be saved while a reply is being written.

A card can have triggers: words that bring it into the scene when they appear in the story.

## Attach lorebooks

With the **Lorebooks** permission, the left panel has a **Lorebooks** section once the session is saved. Words that match an attached lorebook are underlined in the story and in the message box, and **Lore for this reply** shows what each reply used. See [Lorebooks](lorebooks.md).

## Voices of the narrator and the cast

With the **Voices** permission, the **Narration** section has these options:

- **Narrator voice**. The voice that reads the narration. Without a choice, the default voice is used.
- **Narrate inner thoughts**. Also reads the thoughts of the characters, a little quieter.
- **Scene narration**. One recording of the latest finished reply, where it is offered.

Characters speak with the voice saved in the session's copy of their card. If it sounds different from the library card, the panel says so. **Use the cards' current voices** updates the characters you select.

Playing replies, automatic narration and its limits are in [Voices and narration](voices.md).

## Find an adventure again

The Adventures page lists the sessions of the current workspace, most recent first. Each card shows the picture, the title and how long ago the session changed. **Load more** shows older sessions.

- The search covers every session of the workspace. It looks at the title, the name of the world and the name of the persona.
- Select a card, or choose **Continue the tale** in its menu, to keep playing.
- **Delete**, in the same menu, removes the session after you confirm. It cannot be undone.

Home also shows recent sessions, under **Continue your adventures**.

Templates are not listed on this page. They are in Library. While you have no sessions, **Browse adventures** opens them.

In an archived [workspace](workspaces.md) you can open and read a session. You cannot write in it or delete it.

---

[Wiki home](README.md) · Source: [`src/features/interaction`](../src/features/interaction/), [`src/features/creation/adventure`](../src/features/creation/adventure/)
