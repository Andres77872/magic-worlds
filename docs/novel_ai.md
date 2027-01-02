# AI writing in Story Studio

Story Studio can draft prose, rework a passage, and discuss your novel with you. Everything the AI writes is a suggestion: your manuscript changes only when you accept it.

| | |
|---|---|
| **Open it** | Sidebar → **Create** → **Novels**, then open a novel. AI writing is in the **Write** view. **Codex** and **Assistant** are in the top bar |
| **Who can use it** | Accounts with the **Story Studio** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Story Studio](novel.md), [Planning and review](novel_planning.md), [Import and export](novel_import_export.md), [Offline writing](novel_offline.md), [AI settings](ai_settings.md), [Credits and limits](credits.md) |

There are three tools:

- **AI Beat and the inline commands** write inside the open scene.
- **The Codex** holds the characters, places and lore that the AI can use.
- **The writing assistant** is a conversation about your novel, from one passage to the whole book.

AI requests and changes to the Codex need a connection. In an archived novel you can read the Codex, earlier results and conversations, but not generate or change anything. On a Mac, use Cmd in place of Ctrl.

## Write a passage with AI Beat

An AI Beat is an instruction placed in the scene, such as "she opens the letter". It is not part of your prose: it does not count as words, and exports leave it out.

Add one in any of these ways:

- Choose **AI Beat** in the toolbar, or press Ctrl+Enter.
- Type `/` and choose **Beat**. If you type words that match no command, the menu offers a beat with those words in it.
- Select text, open **AI** in the selection menu and choose **Beat**.

It goes at the cursor, or after the selected text, and never replaces what you wrote.

1. Write what happens next in the field. An instruction holds up to 20,000 characters.
2. Optional: open **Beat options**. Choose the **Length**: **One paragraph**, **2–3 paragraphs** (the initial choice) or **Full scene**. If the scene has [planned beats](novel_planning.md#plan-the-beats-of-a-scene), choose one under **Add from scene plan** to add it to the instruction.
3. Choose **Generate**. With an empty instruction the button is **Continue**, and the AI goes on from that point.
4. Read the suggestion as it arrives. **Stop** ends it early and keeps the text that arrived as a **Partial draft**.
5. Choose **Insert** to add the text just below the beat, **Try again** for another version, or **Dismiss suggestion**.

After an insertion the button says **Regenerate**. Each insertion adds text and leaves the earlier text alone, and one undo takes it out. If the scene changed after the suggestion was made, or you stopped it, the button is **Insert a copy**. If you leave a finished suggestion without deciding, you find it in the [generation history](#go-back-to-earlier-results).

**Beat options** also has **Write below**, which puts the cursor under the beat, and **Remove beat**, which keeps the prose. You can collapse a beat, or hide all of them with **Book options** → **Hide beat instructions**.

In the instruction field, Ctrl+Enter generates, or inserts the suggestion on screen. Escape stops, dismisses, removes an empty beat you never used, or collapses the beat, in that order.

## Use an inline command

| Command | Where | What it does |
|---|---|---|
| **Continue** | `/` menu | Writes on from the cursor |
| **Describe** | `/` menu, or **AI** on a selection | Adds sensory detail. With a selection, it goes after the selected text |
| **Critique** | `/` menu | Opens notes about your text in a side panel. Nothing goes into the manuscript |
| **Rewrite** | **AI** on a selection | Replaces the passage with another wording |
| **Expand** | **AI** on a selection | Replaces the passage with a longer one |
| **Condense** | **AI** on a selection | Replaces the passage with a shorter one |

The studio saves the scene before each request. If it cannot save, nothing is generated.

**Completions** are a shortcut for Continue. They are off until you turn on **Completion shortcut** in **Book options** → **Typing preferences**. Then Ctrl+Shift+Enter asks for **A sentence or two** or **About a paragraph**, whichever you chose in **Completion length**. The choice belongs to this novel on this device. While completions are off, the same keys add an AI Beat.

## Review an inline suggestion

The suggestion appears below the text it belongs to, with the number of words added or replaced. A passage that would be replaced stays highlighted until you decide. Only one inline suggestion can be open at a time.

| Action | Key | Result |
|---|---|---|
| **Accept** | None, use the button | The text enters the scene |
| **Regenerate** | Ctrl+Enter | Asks again with the same request |
| **Decline** | Escape or Ctrl+Z | Removes the suggestion and keeps your text |
| **Cancel**, while it is writing | Escape or Ctrl+Z | Stops the request |

**Regenerate** is not offered for a suggestion that came from the assistant or from a saved version.

You can keep typing in the rest of the scene. The passage to be replaced is locked, and the scene is not saved to your account until you accept or decline. Moving to another scene declines an open suggestion. Declined suggestions stay in the history as **Dismissed**.

Accepting is one undo step, separate from what you type afterwards.

If the saved scene changed after the suggestion was made, **Accept** explains it and changes nothing. If your account refuses a suggestion after you accept it, a notice gives the reason. Your writing stays on the device and automatic saving pauses. **Review the rejected application** compares your writing with the text in your account, and **Keep account writing** goes back to that text after it stores a separate copy of yours on the device.

## Go back to earlier results

**Book options** → **Generations** opens **Generation history**: the results of the whole novel, critiques included, newest first. Each one is a **Candidate**, **Inserted** or **Dismissed**. Open a result to read it with its instruction, then:

- **Copy text**, or **Insert a copy** at the cursor or after the selected text.
- **Refine suggestion** starts a message to the assistant that builds on it.
- **Edit a version**, for a candidate, opens a private editor with the complete scene. Name your version, choose **Review this version**, then **Save reviewed version**.
- **Authored versions** lists the versions you saved from that result. Each one can be reviewed in the manuscript, refined, rejected or saved to the [stash](novel_planning.md#set-text-aside), which keeps text for later. Accepting a version replaces the whole scene.

The history button of an AI Beat opens the same list with **This scene** and **Whole book** filters. From there, **Preview here** shows a result in the beat and **Use this instruction** copies its instruction.

Versions you started and did not save stay on the device, under **Book options** → **Private versions**.

For a record of every suggestion you accepted, export the [AI changes](novel_import_export.md#export-the-book) file.

## Choose the model

The model that writes in the scene is in **Book options** → **Writing model**, and at the bottom of the studio when there is room. Your choice applies to novel writing in your account.

The assistant has its own model control above the conversation. A choice there applies to the open conversation, and a new conversation starts with your usual model. See [AI settings](ai_settings.md).

## Choose what the AI knows with the Codex

The Codex is the novel's private collection of reference entries. Each entry is a copy: editing it changes nothing in your library or in other novels. It is the right panel, and **Codex** in the top bar shows or hides it. Entries are grouped as **Characters**, **Worlds**, **Items**, **Adventures**, **Lore entries** and **Snapshots**. A snapshot is a reference that exists only in this novel.

Choose **Add** to bring entries in:

- **Add cards** lets you search the library of the novel's workspace by type and collection, and pick several cards. Adventures need the **Adventures** permission.
- **Add lorebook** lets you choose a lorebook and then its entries. Each one becomes its own Codex entry. It needs the **Lorebooks** permission.

You can also select a name in the scene and choose **Add to codex**, which searches your cards for it. A card starts on. A lore entry starts on or off as it is in the lorebook.

| To | Do this |
|---|---|
| Use entries in one place only | Set **Scope** to **Novel**, **Chapter** or **Scene** before you add them. The panel then lists only the entries of that scope. For the same card, the scene's copy wins over the chapter's, and the chapter's over the novel's |
| Find an entry | Type in **Filter codex…**. It looks in names and descriptions |
| Turn an entry on or off | Use its switch. Entries that are off are never sent to the AI |
| Edit an entry | Choose its name, change the name or the text, and save |
| Limit a lore entry | Open it and turn on **Limit by scene and point of view**. You can set the scenes where it applies, the scene that reveals it, the point of view it is for, and the scene from which that character knows it |
| Remove an entry | Use the bin and confirm. It moves to **Removed Codex entries**, where you can restore it. A restored entry stays off until you turn it on |

### Mention an entry in the text

Type `@` and choose an entry. The list searches names, aliases and descriptions. A mention links the name to that exact entry. It does not add the entry to a request: the entry's switch decides that.

The names and aliases of your characters, worlds, items and adventures are also marked when they appear in ordinary text. So are the names of lore entries that are on. Point at a mention or a marked name to see its card. From the card you can switch **AI context** on or off, choose **View** for a preview, or choose **Codex** to open the entry in the panel. Alt+Enter shows the references at the cursor or in the selection.

A mention pasted from another novel becomes plain text, and the studio tells you.

### Set the writing budget

**Writing budget** at the top of the Codex is the most text that a writing request of this novel can carry, counted in tokens (pieces of words). It covers the manuscript, the instructions and the sources. A higher budget can cost more, and the model's own input limit still applies. It accepts 1 to 2,000,000 tokens. The assistant has [settings of its own](#decide-what-it-reads).

**Enabled entries** at the bottom shows how many entries are on. After a generation in the open scene, it also shows the approximate tokens and the number of scenes that were sent.

### Take changes from your library

When the original card gets a newer saved version, its Codex entry shows **Library v** and the version number. An adventure or lore entry that changed shows **Library changed**. Choose the badge to compare this novel's wording with the library's, detail by detail.

For each detail choose **Keep this novel's** or **Use library**. Only details you never changed in the novel start on the library's wording. The review also lists approved story [facts](novel_planning.md#track-facts) that taking the library's description would leave out. The button at the bottom says how many details you take. If everything already matches, choose **Mark as reviewed**.

The library and your other novels do not change, and saved prose stays as written.

## Talk to the writing assistant

Choose **Assistant** in the top bar. On a wide screen it stays beside the manuscript; on a smaller one it opens over it. It answers questions with quotes from your saved text. If you ask for an edit, it prepares one for you to review.

An empty conversation offers five starting points, among them **Find continuity problems** and **Line edit this scene**. Each one fills in the message for you to send. If you change that text, it goes as an ordinary message. Enter sends and Shift+Enter adds a line.

You can ask in your own words. If the message starts with a request such as "Summarize", "Write a blurb", "Write a synopsis", "Suggest titles" or "Draft a chapter plan", the reply takes that form.

### Decide what it reads

The button above the conversation names what the next message reads. It starts with the selected text if there is a selection, otherwise with the open scene. Saying "this chapter" in the message widens it to the chapter. Choose the button, or **What it reads and other settings**, to change it:

| Setting | Choices |
|---|---|
| **Anchor scene** | The scene the question is about |
| **Source scope** | **Selected passage**, **This scene**, **This chapter**, **This novel** or **Selected scenes** (up to 20) |
| **Reading-order boundary** | **Through the anchor scene** leaves out the scenes after it, and lore entries without a verified scene that reveals them. **Author analysis · allow later scenes** includes both |
| **Include archived sources** | Adds archived chapters and scenes. It starts off |
| **Include enabled Codex context** | Adds the Codex entries that are on. It starts on |
| **Preview budget** | The context window, the space kept for the reply, and how many scenes and passages are sent. It starts at 6 scenes and 24 passages |

Only saved text is read. For scenes in the scope whose text is not sent, the assistant reads their saved [summaries](novel_planning.md#keep-summaries-current), if those match the current text. It also receives your approved facts, the novel's style sheet and your reply style. It leaves out a chapter or scene whose **Include in AI context** is set to **Exclude**.

**See what is sent** shows the passages, Codex entries, summaries, exclusions with their reasons, and the full request before you send it. This step is optional.

### Save a reply style and prompt presets

Both are in the same settings and work in every novel of your account.

**Reply style** sets the length, format, tone and language of the answers, plus a note of up to 500 characters. It never changes how the manuscript is written.

**Prompt presets** are instructions you reuse. Choose **New preset**, give it a name and write the **Instruction**. A preset can have inputs to fill in each time, either text or a choice, and its own task, scope, reading boundary and model. Choose **Use…**, fill in the inputs and choose **Fill the message**; you still send it. Each saved change makes another version. You can keep up to 50 in use, and restore presets from their Trash.

The **Task** of a preset can be your own question or instruction, or one of these:

| Task | What you choose | What comes back |
|---|---|---|
| **Point of view or tense** | First, second or third person; past or present | A suggestion that keeps the events, the dialogue and the order |
| **Line edit** | Grammar, clarity, repetition, rhythm or word choice | A suggestion for the same passage, with the main changes listed |
| **Dialogue** | The speaker | A suggestion with lines in that character's voice |
| **Bridge passages** | Nothing | A suggestion that joins the text before and after the selection. Without a selection, it leads into the next scene |
| **Translation** | The language | A suggestion that keeps the formatting and the `@` mentions |
| **Brainstorm** | Premise, conflict, stakes, names or what if | Options, in the conversation |
| **Outline or synopsis** | Synopsis, beats or chapter plan | An outline that cites your text, in the conversation |
| **Summary** | Nothing | Summaries you can save |
| **Book copy** | Blurb, submission synopsis, title ideas or editorial handoff | The text, in the conversation |

### Review what it proposes

Under each finished reply, **Inspect saved evidence** opens the quoted passages and Codex entries behind it. When the reply suggests text, the button is **Review suggestion**. Labels beside the button count what else the reply brings, such as facts, notes or outline changes. Choose the button to use them.

| The reply brings | What you can do |
|---|---|
| A text suggestion | Compare it with the original and see whether it keeps your `@` mentions. **Review suggestion** opens it in the scene with **Accept** and **Decline**. You can also refine it, edit a version or save it to the stash |
| **Suggestions in several scenes** | Below the conversation, accept the latest one of each scene together, for 2 to 12 scenes. One **Undo** restores them all, except scenes you wrote in afterwards |
| **Proposed facts** | Send them to **Plan** → **Facts**, where you approve or reject them |
| **Continuity issues** and **Developmental notes** | Send them to **Review** as tasks. Continuity issues say how certain they are and can point to an approved fact |
| **Plan** | **Draft this step** writes the instruction for one scene into the message box. You can track the steps as tasks |
| **Outline changes** | Move, split or merge scenes and chapters, or add a chapter or part. Apply one change, or all the ready ones together. Either way, one **Undo** reverses it |
| Summaries | Save them for the scene, chapter, part or book, one by one or all the ready ones. A chapter, part or book summary must cover every scene in it |
| A chapter plan | **Add to outline…** opens it in the [outline import](novel_import_export.md#add-an-outline-to-the-open-novel) |
| A blurb or synopsis | Edit it and save it as the novel's description or synopsis |

A text suggestion opens in the scene only while the saved novel is the one the reply read. If you saved other changes, choose **Refine suggestion** to ask again from the current text. Summaries, and outline changes that split or merge scenes, are marked as changed when those scenes were edited after the reply, and you cannot apply them. Ask again to get current ones.

If one line of a reply gives the same code (letters, a hyphen and a number) to several cited entries, **Check codes on one line** shows which of them contain it.

### Manage conversations

**New conversation** starts another thread, named after its first message. **Conversations** lists the earlier ones of this novel and lets you reopen or delete them.

When you open another scene, the assistant starts a new conversation about that scene. The earlier one stays in **Conversations**. A message you had not sent stays on the device: the settings list it under **Retained assistant drafts**, and **Recover a copy** brings it back.

### Stop or recover a reply

**Stop response** ends the reply that is arriving and keeps your message. If the connection drops and the result is uncertain, the assistant offers **Check saved result**, **Resume original request** and **Stop request**. If the stop is not confirmed, choose **Retry stop**. Your next question can wait in the message box.

---

[Wiki home](README.md) · Source: [`src/features/novel/editor`](../src/features/novel/editor/), [`src/features/novel/components`](../src/features/novel/components/)
