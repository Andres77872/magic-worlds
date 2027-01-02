# Voices and narration

Give a voice to your characters and to the narrator, and have replies read aloud. Voice Studio is where you listen to voices and save the ones you like with their own settings.

| | |
|---|---|
| **Open it** | Sidebar → **Create** → **Voices**, or `#/voices`. Your saved voices are at `#/voices?view=saved`. Narration is inside each chat and adventure. |
| **Who can use it** | Accounts with the **Voices** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Voice calls](calls.md), [Cards](cards.md), [Character chats](chats.md), [Adventures](adventures.md), [AI settings](ai_settings.md), [Credits and limits](credits.md) |

AI generates the speech, and narrated replies carry the **AI voice** label. To create the audio, the app sends the text to the provider of the voice, ElevenLabs or Fish Audio. The Privacy Policy explains how they handle it. See [Safety and legal](safety.md).

## Words used on this page

| Word | Meaning |
|---|---|
| Voice | One speaker from the catalog, provided by ElevenLabs or Fish Audio. |
| Sample | A recording of a voice that is already made. Listening to it is free. |
| Saved voice | A voice plus the name and settings you gave it. |
| Recommended voice | A saved voice that the app offers to everyone. You cannot edit it, but you can copy it. |
| Preview | A test line generated with your settings. Previews have a daily limit. |
| Narration | Reading a chat or adventure reply aloud. |

## Explore voices

The **Explore voices** tab of Voice Studio lists the catalog. Each voice shows its provider, description, gender, age and languages. One line says whether it has a free sample and whether it works for narration and for calls.

- The play button plays the sample in the player at the bottom of the list.
- **Use this voice** opens the editor, where you save the voice with your settings.
- **Load more** shows further results.

| Filter | What it does |
|---|---|
| **Search voices** | Finds voices by text. |
| **Provider** | **All providers**, **ElevenLabs** or **Fish Audio**. |
| **Language** | English, Spanish or **Any**. |
| **Gender** | **Male**, **Female** or **Neutral**. Under **More filters**. |
| **Age** | **Young**, **Middle-aged** or **Old**. Under **More filters**. |
| **Tags** | Up to 20 tags, taken from the voices loaded so far. Under **More filters**. |
| **Show locked voices** | Includes voices that are restricted. On by default. Under **More filters**. |

**Clear filters** resets everything except the language. Voices are tuned for English and Spanish. Other languages may sound less natural.

## What the badges mean

| Badge | Meaning |
|---|---|
| **House voice** | One of the app's own voices. |
| **Locked**, or the name of a group | Access to this voice is restricted. |
| **Not tested in** a language | The voice has not been tested in that language. |
| **Leaving on** a date, or **Leaving soon** | The voice you use is being withdrawn. **Switch to** and a name changes it for its replacement. |
| **Voice needs re-selection** | Pick a voice again with **Choose a voice**, or close the prompt with **Keep for now**. |
| **Retired: pick another anytime** | The voice left the catalog. **Pick another** opens the list. |
| **Voice replaced** | The chosen voice is not available, so another one is heard. Point at the badge for details. |

A voice that you cannot pick is shown with the reason, for example **Not for calls**, **No longer available**, **Temporarily unavailable** or **Restricted access**. A line that starts with **Plays as** names the voice heard in its place.

## Create a saved voice

1. Choose **Use this voice** in **Explore voices**, or **New saved voice** in the **Saved voices** tab.
2. Check the **Base voice**. **Change voice** opens the list again, and **Keep current voice** closes it.
3. Adjust the **Delivery**.
4. In **Listen**, choose **Preview voice** to hear the result.
5. Check the **Name for this voice**, which starts as the name of the base voice. You can add a **Description**.
6. Choose **Save voice**. It appears in **Saved voices**.

The name has up to 255 characters and the description up to 2,000. If you close with unsaved changes, the app asks before it discards them.

The delivery settings depend on the provider.

| Setting | Provider | What it changes |
|---|---|---|
| **Stability** | ElevenLabs | From **More expressive** to **More consistent**. |
| **Similarity** | ElevenLabs | From **Looser** to **Closer to the voice**. |
| **Speech model** | Fish Audio | The model that speaks. The choices depend on the voice. |
| **Emotion** | Both, where the voice supports it | **None**, **Calm**, **Happy**, **Sad**, **Angry**, **Fearful**, **Disgusted** or **Surprised**. |

**Use voice defaults** removes your stability and similarity changes.

Some Fish Audio models also have **Advanced performance**, in the **Listen** section:

- **Voice direction** describes in plain words how to speak, such as "warm and quietly reassuring".
- **Pronunciation dictionaries** tell the voice how to say a name or phrase. Write each one with its reading, choose **Save new version**, then **Use** with the name of the dictionary. A saved voice uses up to 3 dictionaries in the preview language. It keeps the version you chose until you select a newer one.
- **Comparison text** is a line that you hear with **Preview neutral** and **Preview directed**. Each one counts as a preview. Where the model supports it, you can add a delivery such as **Whisper** or a **Short pause**. These marks apply only to the comparison.

## Listen to a preview

- In the editor, **Preview voice** reads a fixed line: **Narration**, **Dialogue** or **Thought**. If the voice speaks several languages, pick one in **Preview language**.
- In the saved list, **Preview** reads the narration line. The text is shown under the player.
- A voice without changed settings, emotion or direction plays its own sample if it has one. The app marks it **Free: voice sample**.
- Any other preview counts toward your daily limit, and the app shows how many are left. Replaying a saved preview does not count.
- Some previews are free each day. Before the first one that is not, the app asks **Generate a new preview?** Your answer holds for the rest of the browser session.
- At the limit, the app says **Daily preview limit reached. Previews reset tomorrow.** Samples keep working.
- If you change something after a preview, the clip stays and the app tells you to play it again.

## Manage saved voices

The **Saved voices** tab has two lists: **My saved voices** and **Recommended**. Your saved voices belong to your account, so every workspace shows the same list. The **Today** box shows the previews, narration characters and call time you have left.

| Action | My saved voices | Recommended |
|---|---|---|
| **Preview** | Yes | Yes |
| Duplicate | No | Yes. The copy is yours and you can edit it. |
| Edit | Yes | No |
| Delete | Yes, after you confirm. It cannot be undone. | No |

A character keeps a copy of the voice you gave it, and its editor shows **Applied from** with the name of the saved voice. If you edit or delete a saved voice, the characters, narrators and chats that already use it do not change. Choose the voice again on the card to apply the new settings. Calls are different: a saved voice that you picked for calls uses its latest settings in the next call. See [Voice calls](calls.md).

## Choose a voice for a character

1. Open the character in the editor and go to **Voice & Direction**.
2. Under **Narration voice**, select **Choose voice**, or **Change** if it has one.
3. Select **Use** on a voice, then save the card.

On a saved card, **Play sample** plays the voice that is heard for the character. A character without a voice uses the default narration voice. Personas have no narration voice.

The same picker appears for a character, a narrator and a call:

- **Saved** lists your saved voices and the recommended ones. **All voices** lists the catalog.
- **Currently using** shows the voice in use, with its badges and a sample.
- **All voices** can open with a language already selected. Choose **Any** to see every voice.
- **Recommended for this character** is a switch in **All voices** → **More filters**. It appears for a character card that is already saved.
- **Clear voice** goes back to the default voice. In a call setup, **Use the character's voice** removes your choice instead.
- **Manage voices** opens Voice Studio in a new tab, so your draft stays open.
- While the app is open, the picker remembers the list, search and filters you left.

## Set the narrator of an adventure

In an adventure, open the details panel on the left (**Adventure details** on small screens) and find **Narration**.

- **Narrator voice** is the voice for everything that no character says. Without a choice, it uses the default voice.
- **Narrate inner thoughts** also reads the visible thoughts of characters. They use the character's voice, a little quieter.

These settings belong to that adventure.

## Have a reply read aloud

1. Select **Play narration** under a finished reply. The app prepares the audio.
2. Select **Play narration** again to listen. Playback never starts by itself.

- Each line is read in the voice of its speaker, in the language of your story when it is known. When the reply is split into parts, a caption shows who is speaking and the position, such as "Narrator · 2/5".
- **Pause narration** stops, and you can continue from the same point. Starting other audio in the app pauses the narration too.
- The volume and mute of the [music player](media.md) also apply to narration.
- A part that fails is skipped and the rest plays. If it can be tried again, a button such as **Retry 2 skipped clips** asks for it.
- Audio that is already made stays with the reply and can be played again, also in an archived workspace.

If a reply is longer than your limit allows, **Choose what to narrate** opens. Select complete parts, each with its number of characters, and choose **Review selection**. The app can also show **Confirm request** before it creates the audio. See [Credits and limits](credits.md).

After you use narration in a chat, a line under the message box shows the narration characters you have left for the day. When they run out, narration resumes the next day.

## Narrate every reply

1. Turn on the speaker button in the message box. It reads **Auto-narrate on**. On narrow screens it is inside **Chat settings**.
2. Before you send your message, fill in **Automatic narration · limit per turn**. This is how much of your daily limit one reply can use.

The app then prepares the audio of each reply. Select **Play narration** to hear it. Without a limit, or without included credits left, the app skips the narration and tells you. Replies that need more than the limit are not narrated automatically. You can still play any reply by hand.

The switch is remembered for each chat in this browser. The limit is not: set it again each time you open the chat or turn the switch on, and when a new day starts.

## Record a whole scene

**Scene narration** makes one recording of the latest finished reply with all its voices. Where it is offered, it is in the details panel of a saved chat or adventure. When another reply finishes, the panel moves on to that one.

- **Create scene** starts the recording. **Recorded voices** lists each speaker with its voice.
- If you change a voice later, the panel says that the recording uses earlier voices and offers **Create with current voices**.
- If a recording does not finish, **Refresh status** checks it and **Try scene again** starts another one.
- All the voices must be from Fish Audio. Replies with voiced thoughts, or that are too long, cannot be one scene. The panel gives the reason.
- The audio of each part stays available.
- In an archived workspace you can only play a recording that already exists.

## When a chat uses a different voice than the card

A chat or adventure keeps the voices it started with.

- In a one-to-one chat, **Card voice changed** or **Voice replaced** appears in the details panel or under the top bar. If the card's voice can be used, **Use the card's current voice** updates the chat.
- In an adventure, the app says how many characters sound different from their cards. **Use the cards' current voices** lets you select which ones to update.
- On a narrated reply, **Voice replaced** opens the same action. For the narrator of an adventure it offers **Change narrator voice**.
- New replies use the updated voice. You cannot update during a reply or a call.

## When voice is not available

- Narration can be unavailable or paused for a while. A notice under the message box says so, the button is disabled, and text chat keeps working. Saved narration still plays.
- Automatic narration can be paused on its own. You can still play replies by hand.
- The app also says so when voice is not available in your region, or when your account is less than 24 hours old.
- Voice asks for the age and terms confirmation if your account does not have it. See [Safety and legal](safety.md).

---

[Wiki home](README.md) · Source: [`src/features/voices`](../src/features/voices/), [`src/features/interaction`](../src/features/interaction/), [`src/shared/voice`](../src/shared/voice/)
