# Cards

A card is a reusable piece of the author's library. There are four types: character, world, item and adventure template. A character card is either an AI character or a persona, which is who the author plays.

Access to each type is in [feature availability](FEATURE_STATUS.md). The request bodies and routes are in the API repository, `docs/api_usage/cards.md` and the guide of each type.

## What a card holds

| Type | Own fields | Guided categories |
|---|---|---|
| Character | Race, greeting, instructions, voice, preferred persona | Personality, Voice, Relationships |
| Persona | Race, instructions, default persona | Personality, Voice, Relationships, Boundaries |
| World | Genre and kind of place | Sensory, Factions, Conflict, Secrets, Scenes |
| Item | Alias, type, rarity, effects, requirements, limitations, origin, value | Use, Whereabouts, Story |
| Adventure template | Persona, cast and worlds | Opening, Stakes, Opposition, Scenes, Objectives, Direction |

Every type also has a name, a description, triggers, a cover, a theme song and categories of the author's own.

A guided category holds text. It does not run a game rule or change any state by itself. The list of guided fields is in the `fields.ts` of each type, for example [character](../src/features/creation/character/fields.ts). The API's prompts name the same fields, so a change needs both.

## Where a card is used

- **Chats.** The Codex of a one-to-one or group chat holds frozen copies of characters, worlds, items and adventure templates. Each copy can be turned on or off. See [CharacterChatCodexPanel](../src/features/characterChat/components/CharacterChatCodexPanel.tsx).
- **Adventures.** A session holds its own copies of the persona, cast, worlds and template, with the version each one came from. Editing a copy never changes the library card.
- **Triggers.** Every card that is on is part of what the model reads. A trigger match adds focus to that card. It does not decide whether the card is included.

An adventure template has no list of items.

## Creating and editing

- A new card needs a name and a description. Nothing else is required, and there is no mandatory wizard.
- The creator offers three ways in: write a sentence and have the card generated, start blank, or start from a template.
- A generated card goes into the open form. It reaches the library when the author creates it.
- The assistant in an editor proposes, and the form applies. Nothing it writes is saved until the author saves.
- The assistant in Chara Studio and the [General assistant](assistants.md) save a change to the draft of an existing card.
- A new card that is not created yet is kept in the tab, so it survives a reload.
- Creating a cast member from the adventure editor leaves that editor.
- Generating a theme song saves the card first.

### Level and review

The level says how far a card is from holding a scene. It only guides the author and never blocks a save. The rules are local and use no model.

| Level | Name | When |
|---|---|---|
| 0 | Empty shell | There is no description |
| 1 | Displayable | The description has fewer than 60 characters |
| 2 | Promptable | The description has 60 characters or more |
| 3 | Playable | See the next table |
| 4 | Scene-ready | See the next table |

| Type | Level 3 needs | Level 4 also needs |
|---|---|---|
| Character | A motivation, and a greeting or a trigger | A greeting, a fear or a secret, and a tie |
| Persona | A motivation | A fear or a secret, and a tie |
| World | An active conflict, and something to do or a landmark | A ruling or rival power, and a hidden truth |
| Item | An effect, and how it is used or a trigger | A cost or a limitation, and an owner or a location |
| Adventure template | What is at stake, and a cast member or an opening scene | An opening scene, an antagonist and a cast member |

The review lists what is missing or risky: no name, no description or a short one, a trigger that is too short or too common, an empty category of the author's own, and the gaps of each type. The form also warns about a world or item secret with no way to reveal it, and an item effect with no requirement, limitation or cost.

Code: [cardDepth.ts](../src/features/creation/common/engine/cardDepth.ts), [cardReview.ts](../src/features/creation/common/engine/cardReview.ts) and the `*Depth.ts` file of each type. The API applies the same rules for [connected apps](mcp.md). Both repositories run the cases in [cardReviewCases.json](../src/test/fixtures/cardReviewCases.json), so a rule changes in both.

## Drafts

A draft is a private working copy of something already saved. Cards and [lorebooks](lorebooks.md) have one. The images of [Chara Studio](chara_studio.md) do not: each change there is saved at once.

| | Cards | Lorebooks |
|---|---|---|
| Copies | The published card, one draft and the list of published versions | The published lorebook and one draft |
| New item | In use as soon as it is created, with no version yet | Published as soon as it is created |
| Publish | The draft becomes the card and adds a version | The draft becomes the lorebook |
| Restore | Loads an old version into the draft | Not available |
| The draft changed elsewhere | The save is refused. The author loads the newer draft or keeps their own | The save is refused and both copies are shown |
| The published copy changed elsewhere | Not detected | The draft must be brought up to date before it is published |

The first publish of a card creates version 1 from the draft. The text the card was created with is not kept as a version.

**Who reads what.** Chats, adventures, calls, novels, duplicates and copies to another workspace use the published copy. The editor, the assistants and connected apps read the draft when there is one. The Library and the galleries list and search the published name. The Chara Studio index shows and finds both names.

**Who writes where**

| Writer | Result |
|---|---|
| Save draft in an editor, an assistant that saves, or an approved change from a connected app | The draft |
| Cover and theme song | The published card and its draft, at once |
| Default persona | The published card |
| A fact reviewed in Story Studio | The draft of a card. For a lorebook entry, the published lorebook |
| Visual sheet and chat reference | Saved at once, outside the draft |

Code: [useCardDraft.ts](../src/features/creation/common/engine/useCardDraft.ts), [CardDraftControls.tsx](../src/features/creation/common/components/CardDraftControls.tsx), [LorebookStudio.tsx](../src/features/lorebook/components/LorebookStudio.tsx).

## Known defects

### Reproduced

- A card whose draft has another name cannot be found by the name the Library shows. Card search by the assistant or by a connected app matches only the draft's name.
- Leaving the lorebook editor with unsaved edits gives no warning. The edits survive a reload, but not closing the tab.

### Read in source, not reproduced

Card editors:

- Publish sends the saved draft and ignores unsaved edits in the form, with no warning. The lorebook editor blocks this case.
- Restore replaces the current draft without asking. View replaces the form without the unsaved-changes prompt.
- An old version has no way back to the draft except Restore. Its fields stay editable, and Publish stays active for a draft that is not on screen.
- If reading the draft fails, the editor shows no error. It then saves without the check against newer changes, so it can overwrite them.
- With no draft, the form starts from the copy in the tab's list, while the change check uses the card as it is on the server. Saving an old copy can undo newer published content.
- In Chara Studio, a change the assistant makes from a saved form can overwrite one that another writer left in the draft.
- A portrait that a background job finishes goes only to the published card. Publishing an older draft puts the previous cover back.
- "Set as default persona" on a card with a draft says it publishes the card and discards the draft. It does neither, and publishing that draft later can undo the default.
- A failed discard or restore reports "Could not publish".
- Escape inside a dialog also leaves the world, item and adventure editors.

Lorebook editor:

- The activation test uses the published lorebook when the draft has no unsaved edits, and the edited draft when it has. The screen does not say which.
- "Keep my draft" also drops published changes that did not conflict.
- Publish is one click, with no summary of what changes or is deleted.

## Not built

### One visible draft model

A proposal. Parts of it exist: one state badge, and Publish shown only when there is a draft.

**Decision to take.** Show the same draft state and the same actions in the card, lorebook and Chara Studio editors. The stored data does not need to be unified.

**Scope**

- Say who changed the draft last, and when.
- Compare a card's draft with the published card.
- After approving a change from a connected app, offer to open the item and to publish it.
- Show both names where they differ, and search by both.
- Mark a waiting change whose target changed after it was prepared.
- Use the same exit warning, publish confirmation and recovery after a reload in both editors.
- Use one word for each thing: unsaved changes, draft and published. Chara Studio's waiting images need a different word from draft.

**Open questions**

- Do lorebooks get a version history?
- Can "Approve and publish" be one step when the draft had no other change?

### Card enrichment

Proposals, with no decision or order.

| Topic | Scope |
|---|---|
| Quality rules | A rule for a sixth level, campaign-ready. Warnings for a description with appearance and no behaviour, a trigger that the description never mentions, and a character secret with no way to reveal it. A note when a session's copy differs from the library card |
| Context shown to the reader | Which cards a reply used, and whether a trigger brought them in, without showing prompts |
| Items in adventures | A list of items in the template and the session, with the version, owner, location and condition of each |
| Reusable director card | Tone, pacing, narration style and player agency live in one adventure's Direction category. A card would share them |
| Cards from play | Propose a new card from what happened in a session, with a preview, without changing the originals |
| Portable format | Import and export of Character Card V2, and a dialogue field for it |
| Session history and clocks | What changed during a session, kept apart from card versions |

**Open questions**

- Is an item's state a category, or fields of its own?
- What do giving, equipping and using up an item mean?
- Does an alias match without being a trigger, and can a card have several?
- Which rule wins when a director card, an adventure and a persona disagree?
