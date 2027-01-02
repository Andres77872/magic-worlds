# Cards

A card describes one reusable piece of your stories: a character, who you play, a place, an object or the start of an adventure. You write a card once and use it in chats, adventures and novels.

| | |
|---|---|
| **Open it** | Sidebar → **Library** → **New**, or `#/character`, `#/world`, `#/item` and `#/adventure`. To edit a card, select it in the Library. For an adventure card, use **Edit** in its menu, because selecting it begins the adventure. |
| **Who can use it** | Every signed-in account. Adventure cards need the **Adventures** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Library and collections](library.md), [Images, theme songs and music](media.md), [Assistants](assistants.md), [Chara Studio](chara_studio.md), [Sharing and Community](community.md) |

## Card types and what they hold

Every card can hold a name, a description, triggers, an image, a theme song and any categories you add. An adventure calls its description **Premise**.

| Type | What it is | Own fields | Recommended categories |
|---|---|---|---|
| Character | Someone the AI plays. In the editor: **AI character** | **First message**, **Roleplay direction**, **Race / Species**, **Narration voice**, **Default 1:1 chat persona** | **Drives & Fears**, **Voice & Direction**, **Ties**, **Traits & Stats** |
| Persona | Who you play. In the editor: **User persona** | **How the AI should treat you**, **Race / Species**, **Use as default persona**, and a **First message** if you add it | **What Drives You**, **Your Table Rules**, **Ties**, **Voice & Direction**, **Traits & Stats** |
| World | A place, from a landmark to a whole plane | **Place type**, **Genre / vibe** | **Atmosphere**, **Powers**, **Pressure**, **Secrets**, **On the ground** |
| Item | An object that matters in a scene | **Type**, **Rarity**, **Alias**, **Effects**, **Requirements**, **Limitations**, **Origin**, **Value** | **Effects**, **Use & limits**, **Whereabouts**, **Story** |
| Adventure | The template that adventures start from | **Cast**, **Persona**, **World**, objectives | **Who takes part**, **Opening**, **Stakes**, **Opposition**, **Objectives**, **Direction** |

Characters and personas share one editor. The switch at the top of the form turns one into the other and keeps what you wrote.

Every type also has a category for its image and song, **Portrait and theme** (**Cover and theme** in an adventure), and one for its triggers, **When it enters a scene**. Characters and personas also have **Chat settings**, and their **Race / Species** is in **Portrait and theme**.

**Narration voice** is in **Voice & Direction** and needs the **Voices** permission. See [Voices and narration](voices.md).

### Fields in each category

| Category | Fields |
|---|---|
| **Drives & Fears**, **What Drives You** | Archetype, motivation, fear, secret, quirks, values, pressure. A persona calls two of them **What you're after** (motivation) and **Under pressure** |
| **Voice & Direction** | Roleplay direction (or how the AI should treat you) and speech style. Characters also have narration voice, catchphrase, example dialogue and what they won't discuss |
| **Ties** | Allies, rivals, debts and bonds. A persona calls the last one **Ties to the cast** |
| **Your Table Rules** | Player agency (what the AI may not decide for you), address and pronouns, lines and veils (what to keep out of the story or off-screen), skills and limits, known secrets |
| **Traits & Stats** | Any trait or number you add, such as Strength or Charisma |
| **Atmosphere** | Sights, sounds, smells and air, weather and light |
| **Powers** | Ruling power, rival power, wildcard |
| **Pressure** | Active conflict, scarcity, what's changing |
| **Secrets** | Hidden truth, who knows, reveal condition |
| **On the ground** | Things to do, landmarks, dangers |
| **Effects** | What the item does, one effect per line |
| **Use & limits** | Requirements, limitations, how it's used, activation, cost |
| **Whereabouts** | Owner, location, condition |
| **Story** | Origin, value, hidden truth, reveal condition, who wants it, complication |
| **Who takes part** | Cast, persona and world. See [Set up an adventure card](#set-up-an-adventure-card) |
| **Opening** | Opening scene, inciting incident, first choice |
| **Stakes** | What's at stake, ticking clock, what happens if they fail |
| **Opposition** | Antagonist, their goal, their next move |
| **Objectives** | Your list of objectives, possible beats (scenes the story can pass through), likely places |
| **Direction** | Tone, pacing, narration style, player agency |

## Start a card

The first screen asks one question, such as **Who are they?**, and offers three ways in:

- **Write the card.** Describe your idea in 5 to 4,000 characters. You can choose the text model first. The editor opens and the AI fills in the empty fields while you watch. **Cancel** stops it before the editor opens. **Stop** ends it later, and what is already written stays. In an adventure, you choose the cast, the persona and the world yourself.
- **Start blank.** You get the essential fields and the recommended categories, all empty.
- **Start from a template.** Each template opens the fields that suit it and shows a faint example in each one. You write the text.

| Card | Templates |
|---|---|
| Character | **Loyal Companion**, **The Adversary**, **The Mentor**, **The Storykeeper** |
| Persona | **The Adventurer**, **Everyday You** |
| World | **Fantasy Realm**, **City of Intrigue**, **The Haunted Place**, **Frontier Colony** |
| Item | **The Artifact**, **The Key**, **The Clue**, **Trusty Equipment**, **The Consumable** |
| Adventure | **Heroic Quest**, **The Investigation**, **The Long Night**, **Quiet Days** |

Nothing goes to your library until you create the card. A character, world or item needs a name and a description. An adventure needs a premise, and its name follows the premise until you write your own. Nothing else is required.

The top bar says **Not saved** and where the card will go. The button under the essential fields creates it: **Create Character**, **Create World**, **Create Item** or **Create Adventure**. Composing a [theme song](media.md#compose-a-theme-song) also creates it.

If you started from the Library, you go back there and the card is highlighted. Otherwise, a character, world or item stays open in the editor, and an adventure takes you back to the page you came from.

## Fill in the categories

Categories are rows under **Add depth**. They are closed, except **Who takes part** in a new adventure. A row says what it holds, for example "2 of 7". Open it to write.

- Every guided field is optional and holds free text. Some suggest values, and you can always type your own.
- **Use example** copies the faint example into an empty field.
- **Add a field** lists the fields of that category that are not on screen. The cross beside a field removes it. The app asks first if the field has text.
- **I do not need this: hide it** hides an empty category. This browser remembers the choice for your account and that card type. A category with content is never hidden.
- **Add category**, the last row, brings a hidden category back or starts one of your own. It also suggests names, such as **Occupation** for a character or **History** for a world.
- A category of your own has the mark **yours** and the fields you give it. Its name must be different from the others. Only a field with both a name and a value is saved. **Remove category** asks first if it holds something.

**Live preview** shows the card as you write. On a narrow screen it is a bar that you open. While **Copilot** is open beside the form, the preview is one tab away, in **Preview**.

**Copilot**, in the top bar, can write, complete or review the card with you. See [Assistants](assistants.md). For a character or persona, **Chara Studio** in the same bar opens its images. See [Chara Studio](chara_studio.md).

## Triggers

Triggers are words or phrases that bring the card into the scene when they appear in a chat. Use names, nicknames, titles or places. Press Enter or comma to add one. Upper and lower case count as the same word.

The editor gives advice when a trigger has three characters or fewer or is a very common word, such as "king" or "city", because it would bring the card into almost every scene. A card without triggers only enters a scene when you choose it by hand.

## Level and Review

The level says how ready the card is for a scene. It is a guide: it never stops you from saving. **Next step** names the one thing that helps most and takes you to it.

| Level | Name | The card has |
|---|---|---|
| 0 | **Empty shell** | No description |
| 1 | **Displayable** | A description of fewer than 60 characters |
| 2 | **Promptable** | A description of 60 characters or more |
| 3 | **Playable** | Level 2 and what the next table asks for |
| 4 | **Scene-ready** | Level 3 and what the next table asks for |

| Type | Playable | Scene-ready |
|---|---|---|
| Character | A motivation, and a first message or a trigger | A first message, a fear or a secret, and a tie |
| Persona | A motivation | A fear or a secret, and a tie |
| World | An active conflict, and something to do or a landmark | A ruling or rival power, and a hidden truth |
| Item | An effect, and how it is used or a trigger | A cost or a limitation, and an owner or a location |
| Adventure | What is at stake, and a cast member or an opening scene | An opening scene, an antagonist and a cast member |

A tie is any field of **Ties**.

**Review**, in the copilot, lists what is missing or risky and what is already good. Most points have a button to fix them. The check uses fixed rules and no AI. It looks for:

- No name, no description or a short one.
- Triggers that are too short or too common.
- Your own categories with no fields or with empty ones.
- The gaps of each type: first message and motivation for a character, motivation for a persona, conflict and something to do for a world, effects and limits for an item, stakes, opening scene and cast for an adventure.

The form also gives advice when a world or item has a hidden truth but no reveal condition, and when an item has effects but no requirement, limitation or cost.

## Drafts, publishing and versions

Creating a card makes it usable at once. Later edits go to a draft: a private copy that only changes the card when you publish it. This works the same for characters, personas, worlds, items and adventures.

1. Edit the card and select **Save draft**. The top bar shows that there are unpublished changes.
2. Select **Publish** and confirm. You can add a label to the version.
3. The draft becomes the published card and the app adds a numbered version.

**Publish** takes the draft as you last saved it, so save your edits first. The button appears only when there is a draft.

**Version history** is in the **More actions** menu of the editor. It lists each version with its label and date, and says how many sessions (chats and adventures) and novels use the card. You can also publish from there. The list is empty until you publish for the first time.

| Action | What it does |
|---|---|
| **Discard draft** | Deletes the draft and goes back to the published card. The app asks first. It cannot be undone |
| **View** | Shows a version in the editor, read-only. **Restore this version to edit** loads it into the draft |
| **Restore** | Loads a version into the draft, in place of what the draft had. Publish it to make it the card |

**Version history** in a card's Library menu shows the same list without these actions. **Edit to publish changes** opens the editor. The Library marks a card that has a draft with **Draft** and shows its version number.

If something else changed the draft while you had the card open, for example a novel that added a fact, your save is not applied. Choose **Load the newer draft**, which replaces the unsaved edits in the editor, or **Save mine over it**. If you were publishing, the app only offers the newer draft.

### Draft or published card

A chat or an adventure that you start uses the published card.

| What you do | Where it lands |
|---|---|
| **Save draft**, **Restore** | The draft |
| Text that the copilot writes | The form. It is saved when you save |
| A change from a [connected app](mcp.md), once approved | The draft |
| Generate, upload, choose or remove the image, or set the theme song | The card at once, without **Publish** |
| **Set as default persona** in the Library | The card at once, without **Publish** |
| **Use as default persona** and **Default 1:1 chat persona** in the editor | The draft, with the rest of the form |

## Choose who you play by default

One persona can be your default. In the Library, open its menu and select **Set as default persona**. It gets the **Default** mark. If the persona has a draft, the app warns you that its changes will be discarded, and asks you to confirm with **Publish and set default**.

A character can have its own preference: **Chat settings** → **Default 1:1 chat persona**. A one-to-one chat started from that card uses this persona. Without one it uses your default persona. Without either, the app asks you to choose.

## Set up an adventure card

**Who takes part** has three choices, and all of them are optional:

- **Cast**: the AI characters of the story. You can choose several.
- **Persona**: the protagonist you have in mind. Personas come first in the list, then the other characters. Whoever begins the adventure chooses their own persona, which takes this place.
- **World**: the setting. Without one, the setting stays open.

The adventure keeps its own copy of each card you choose. To bring in later changes of a card, take it out and choose it again. To play the adventure, see [Adventures](adventures.md).

## Use, duplicate or delete a card

Open the menu of a card in the Library.

- **Edit** opens the editor.
- **New chat** and **Call** start with that character. **Begin adventure** starts from that adventure. **Write** starts a novel with the card. **Call** needs the **Voice calls** permission, and **Write** needs **Story Studio**.
- **Duplicate** saves a second card in the same workspace. Inside a collection, the copy goes to that collection.
- **Delete** asks first and cannot be undone.

The same menu puts the card in collections and copies it to another workspace. See [Library and collections](library.md). To share a card or download it as a picture, see [Sharing and Community](community.md).

In an archived workspace you can open cards and see their versions, but not change them. See [Workspaces](workspaces.md).

## Preview a card

The **Card** window shows a card without opening its editor: image, theme song, type, description, the narration voice of a character, version and dates, how much the card is used, the first triggers and some of its details.

It opens when you select the card in the [music player](media.md#listen-with-the-music-player) or in a reply of the [General assistant](assistants.md), and before you import a shared card. Chats, adventures and novels open similar previews in [floating windows](home.md#floating-previews).

## Leave with unsaved work

- If you leave the editor with unsaved changes, the app asks **Leave without saving?** Select **Keep editing** to stay or **Leave** to drop them. The browser also warns you before you close or reload the tab.
- A card that you have not created survives a reload of the same tab. The editor tells you that it put your text back. **Start over** clears it, after asking.
- **Back** in the form of a card that you have not created returns to the first screen and keeps what you wrote.

---

[Wiki home](README.md) · Source: [`src/features/creation`](../src/features/creation/), [`src/features/cards`](../src/features/cards/), [`src/features/gallery`](../src/features/gallery/)
