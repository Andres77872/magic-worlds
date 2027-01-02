# Assistants

Reverie has five chat assistants. The General assistant answers questions about the app and your workspace, and can create or change cards and lorebooks. The other four work inside an editor, on the card, lorebook, images or novel that you have open.

| | |
|---|---|
| **Open it** | General assistant: sidebar → **General assistant**, or `#/assistant`. Copilots: **Copilot** in the top bar of a card editor or of Lorebook Studio |
| **Who can use it** | General assistant: accounts with the **App assistant** permission. Lorebook copilot: the **Lorebooks** permission. Writing assistant of Story Studio: the **Story Studio** permission. Card copilot and the chat of Chara Studio: every signed-in account. The copilot of adventure cards needs the **Adventures** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Cards](cards.md), [Lorebooks](lorebooks.md), [Chara Studio](chara_studio.md), [AI writing in Story Studio](novel_ai.md), [Connected apps (MCP)](mcp.md), [AI settings](ai_settings.md), [Credits and limits](credits.md) |

## Which assistant does what

| Assistant | Where it is | What happens with what it writes |
|---|---|---|
| General assistant | Its own page | A card is saved at once. A lorebook change waits as a proposal until you apply it |
| Card copilot | The editors of characters, personas, worlds, items and adventures | It goes into the form, marked and not saved. With **Improve**, the new version waits until you accept it |
| Lorebook copilot | Lorebook Studio | A change goes into the draft on screen, not saved. A suggested entry, a removal or a shorter text waits until you accept it |
| Chat of Chara Studio | **Create by chat** in [Chara Studio](chara_studio.md) | It saves the card at once. A new character goes to your library, and a change to a saved one goes to its private draft |
| Writing assistant | **Assistant** in the top bar of Story Studio | Writing waits as a proposal. See [AI writing in Story Studio](novel_ai.md) |

Each assistant has its own model picker in its chat. See [AI settings](ai_settings.md).

If you have unsaved edits when the chat of Chara Studio saves a card, your edits stay in the form. **Load in editor** replaces them with the saved version.

## Ask the General assistant

1. Open **General assistant**, or select **Ask the assistant** in Library, Lorebooks, Resources or Novels.
2. Write your question or request. In an empty conversation you can also select a starter, such as **Give me a tour** or **Summarize my library**. A starter only fills the message box.
3. Press Enter to send. Shift+Enter adds a line.

You can name a card or a lorebook in your message. You do not have to select it first. While a reply arrives you can write the next message. Unsent text stays with its conversation until you reload the page.

## Choose what it can read

Select **Context** to open the panel **What the assistant knows**. It holds the pinned records, the sources, the permissions and **MCP connections**, which is for [connected apps](mcp.md).

**Sources** are five switches: **App guide**, **Library cards**, **Lorebooks**, **Resources** and **Novels**. All start on, and this browser remembers your choice. Each one shows how many records it holds. A source is absent when your account does not have its feature.

The permissions below the sources say what the assistant may do. They are saved for each workspace.

| Permission | At the start |
|---|---|
| **App guide** | On |
| **Read and search cards** | On |
| **Create and edit cards** | Off |
| **Read and search lorebooks** | On |
| **Create and edit lorebooks** | Off |
| **Read saved resources** | Off |
| **Read and search novels** | On |
| **Read and search conversations** | Off |

- The assistant reads a source only when its switch and its permission are both on. Conversations have a permission and no switch.
- An edit permission needs the read permission of the same content. Turning reading off also turns editing off.
- The counter beside a permission opens the list of its tools.
- Connected apps follow these permissions until you save a separate choice for them.

**Optional focus** holds up to 6 records that the assistant reads first. It can still search the other enabled sources. Select **Add to focus**, choose cards, lorebooks, resources or novels, and select **Use selection**. The pinned records also appear above the conversation, where you can remove them. This browser keeps them for each workspace.

**Novel reading scope** stops the assistant at a scene of one novel. Choose the **Novel** and the **Last scene to include**. Your other novels stay searchable. The limit ends when you leave or reload the page.

## What it can create or change

Editing needs **Create and edit cards** or **Create and edit lorebooks**. One request changes one card or one lorebook. The assistant changes only what you ask for and suggests the rest. Say "use your judgment" to let it complete the card.

| You ask for | What happens |
|---|---|
| A new card | It is saved in your library as a private card |
| A change to a saved card | It is saved in the private draft of the card. You publish it when you want |
| A new lorebook, or a change to one | It waits as a proposal. A button above the message box opens the review |
| An image | It opens in Chara Studio. You choose the character and check the request before the image is made |

In the review of a lorebook, turn off **Include** on what you do not want, and select **Review selection** to check the rest. If the proposal deletes entries, turn on **Confirm the listed entry deletions**. Then select **Apply reviewed changes**. Before that, **Test proposal with my examples** can run the private tests of the lorebook on the proposal.

For an image, select **Chara Studio** above the conversation, or the **Prepare** button under a message. It needs **Library cards**, **Read and search cards** and **Create and edit cards**. See [Chara Studio](chara_studio.md).

The General assistant does not edit novels, resources or conversations, publish or delete a card or a lorebook, or start an image by itself.

## Follow a reply

- While it works, one line says what it is doing, for example **Searching your library**. Open it to see every step. The steps stay under the reply as **Tool activity**.
- A card it saved appears under the reply with the mark **Saved** and a link.
- **Sources** lists the passages it read, each with a link. **Content map** shows how records are connected. **Partial coverage** means that it did not read everything.
- **Earlier exchanges omitted** says how many old exchanges of a long conversation this reply did not receive.
- **Stop response** ends the reply. If a card was already saved, its receipt still appears.
- After a failure, **Retry** sends the same message again. **Check conversation** shows the conversation as it was saved.

A link to a card or a lorebook shows a small preview when you point at it. Names inside the preview open more previews, and dragging a preview keeps it open. **Focus** pins the record. **View** shows it over the chat, as selecting the link does. **Open** opens its editor in another tab. Links to app pages, novels and websites also open in another tab.

## Find earlier conversations

The list shows the conversations of the open workspace, from every assistant you can use. Each one has a label with its kind, and **Guide** marks those of the General assistant. If there are several kinds, a filter that starts on **All assistants** shows one of them.

- **New chat** starts an empty conversation.
- To remove a conversation, select its bin and then **Delete**.
- A conversation of a card, a lorebook or a novel can be read here. **Continue in editor** opens its editor, where the assistant can apply its changes.

Questions, replies and copies of the sources are kept with the conversation. Deleting it removes the copies. The records of each run may also keep data from your request. Turning a source off affects later requests only.

## Work with the card copilot

On a wide screen the copilot sits beside the form, and the tabs **Copilot** and **Preview** share that place. It starts open on a new card until you close it, and then as you last left it. On a smaller screen it opens at the side, and on a phone it takes the whole screen.

It reads the form as it is on screen, saved or not. A new card starts its own chat, which continues after you save the card. **New chat** and **Conversations** are at the top of the panel.

Ask for a change in your own words, or use a shortcut. On an empty card, your first message is the idea for the whole card.

| Shortcut | What it does |
|---|---|
| **Write the whole card** | On an empty card. Describe the idea in 5 to 4,000 characters. The copilot fills the form while you watch, and what you type meanwhile stays. In an adventure, you choose the cast, the persona and the world |
| **Interview me** | Asks up to three questions about empty fields and puts your answers in the card as you wrote them. **Give me ideas** suggests answers, **Something else…** takes you to the field and **Skip** moves to the next question |
| **Fill in what is missing** | Writes the main fields that are still empty |
| **Review** | Checks the card with fixed rules, without AI, and offers a button for most points. **Review in depth** asks the copilot for its own notes |
| **Suggest categories** | Offers categories. **Add** puts one in the form and **Remove** takes it out |
| **Read other cards…** | Adds up to 6 cards and lorebooks of the workspace. The copilot reads them with each request and never changes them |

**Fill in what is missing**, **Review** and **Suggest categories** appear when the card is not empty.

In the form, **Suggest** writes an empty field and **Improve** rewrites a written one. For the description, **Improve** offers **Improve the wording**, **Shorter** and **More specific**. Lists, such as the triggers, only have **Suggest**.

In the editor of a character or persona, the panel also has a **Chara Studio** button, which prepares an image from your message.

## Keep, change or undo what a copilot wrote

This works the same in card editors and in Lorebook Studio.

- What you ask for in your own words goes straight into the form or the draft. A text it wrote has the mark **Written with AI** until you edit it. **Undo** beside the field puts back the earlier text.
- A version from **Improve** or **Shorten** waits in the field and shows the differences. Your text stays until you select **Accept**. **Discard** drops it. In a card, **Another version** asks for a different one.
- If you write in a field while it replies, your text stays and its version waits below.
- Under each reply, **See changes** compares before and after. **Undo** takes back the whole reply, except the fields you edited later.
- If you use a button and the reply also changes other fields, those changes stay out. **See changes** lists them, and **Put it in** takes one.
- **Stop** ends the writing of a whole card. What is already written stays in the form and can be undone.
- In an older conversation, **Take to the form** or **Take to the draft** brings in what a reply suggested.

Nothing is saved until you save the card or lorebook.

## Work with the lorebook copilot

It opens like the card copilot. It reads the whole lorebook, including what you have not saved, but not its resource files.

| Action | What it does |
|---|---|
| **Suggest entries** | Shows each suggested entry with its text, keywords and size. Select **Add** or **Discard**. A discarded entry can be brought back. If the lorebook is empty, the copilot first asks what it is about |
| **Complete this entry** | Writes the empty text and keywords of the open entry. The entry needs a title |
| **Review the book** | Checks the lorebook with fixed rules and offers a button for each notice. **Review in depth** asks the copilot |
| **Read other cards…** | Works as in the card copilot |
| **Write** or **Shorten**, beside the text of an entry | Writes an empty text, if the entry has a title, or asks for a shorter version |
| **Ask the copilot…** or **From a card…**, in the menu that adds entries | Suggests entries. **From a card…** takes them from up to 6 cards that you choose |

When it would take an entry out, you decide with **Remove** or **Discard**.

## When an assistant is read-only

- In an archived workspace you can read the conversations of the General assistant and the copilots. You cannot send messages, change permissions or delete conversations.
- On an older version of a card, you can read past chats. Return to the current version to send messages.

---

[Wiki home](README.md) · Source: [`src/features/appAssistant`](../src/features/appAssistant/), [`src/features/creation/common`](../src/features/creation/common/), [`src/features/lorebook/copilot`](../src/features/lorebook/copilot/)
