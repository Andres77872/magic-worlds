# Voice calls

Talk to a character out loud and hear it answer. A call belongs to a one-to-one chat: it continues that conversation, and its transcript stays there.

| | |
|---|---|
| **Open it** | Sidebar → **Play** → **Calls**, or `#/calls`. You can also call from a character card or a chat. |
| **Who can use it** | Accounts with the **Voice calls** permission, which also needs **Voices**. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Voices and narration](voices.md), [Character chats](chats.md), [Credits and limits](credits.md), [Safety and legal](safety.md) |

You need a microphone and a browser that lets the app use it. The voice you hear is made by AI, and the call screen always says so with the **AI voice** label.

## Who you can call

You can call any of your characters, with or without a voice of its own. Personas cannot be called: a persona is who you speak as. Calls are one-to-one, so group chats and adventures have no call button. In an archived workspace you can read past calls but not start one.

## Start a call

| Where | Button | What it opens |
|---|---|---|
| [Calls page](#the-calls-page) | **Call** on a character | A new chat |
| [Home](home.md) | **Call** on a character in **Your cast** or in the search results | A new chat |
| [Library](library.md) | **Call** on a character card or in its menu | A new chat |
| **Chats** page | **Start voice call** in the menu of a chat | That chat |
| Details panel of a one-to-one chat | **Call** with the character's name | That chat |
| A past call | **Call again** | The chat of that call. If it is not in your chats, a new one. |

A new chat uses the **Default 1:1 chat persona** of the character. If the card has none, it uses your default persona. Without either, the app asks which persona you want to speak as. The chat is created only after you accept the consent and allow the microphone.

## Set up the call

The **Start a voice call** window opens first. It holds the setup and the consent.

| Setting | What it does |
|---|---|
| **Voice** | The voice you will hear. It starts with your last choice for calls with that character, or else with the voice of the chat. |
| **Change voice** | Opens the voice list. **All voices** shows only voices that work in calls. A saved voice that cannot take calls is shown with the reason. |
| **Use the character's voice** | Removes your choice for calls. |
| **Conversation model** | The model that writes the answers. Your change applies only to this call. Set the model for all calls in [AI settings](ai_settings.md). |
| Time available | How many seconds of audio this call can use, and how many you have left for the day. |
| **When this call reaches its time limit** | **End the call**, or continue with an extension. It appears only if you have additional credits that can extend the call, and applies only to this call. |

- A voice that you pick here is marked **Calls only**. This browser remembers it for your calls with that character. The card and the chat keep their own voice.
- If you picked one of your own saved voices, each call uses its latest settings.
- **Plays as** means that the chosen voice cannot take this call, and names the one you will hear. During the call, **Call voice** or **Voice replaced** with a name says the same.
- If no voice or no model can take the call, the start button stays disabled until you choose another one.

## Consent: what is stored and what is not

The same window explains how the call works. The microphone starts only after you choose **I consent and start call** and the browser gives access to it. **Not now** takes you to the text chat.

| Item | What the consent says |
|---|---|
| The character | This is an AI character voice interaction, not a real person. |
| Your microphone | The call needs it to hear what you say. |
| Who processes the audio | The consent window names the transcription service. Fish Audio receives live microphone audio, including pauses and background sounds, and the names of the character and persona. In calls that send separate recordings, Groq transcribes each one. ElevenLabs or Fish Audio generates the selected voice. |
| Saved with the chat | Final transcripts, call details and the character's audio, so you can read or replay them. |
| Not stored | Raw microphone audio. |
| Providers | They may retain request data under their own policies. |
| Ending | You can end the call at any time. |

If the consent text changes, the app asks you to review it before you continue.

## During the call

You speak first. There is no button to hold: when you stop talking, the character answers. A line under the name shows what is happening.

| Status | Meaning |
|---|---|
| **Requesting microphone**, **Connecting** | The app is opening the microphone and connecting. The meter reacts to sound as soon as microphone samples arrive. |
| **Listening** | The character is waiting for you, or you are speaking. |
| **Sending audio**, **Transcribing** | Your words are being turned into text. |
| **Thinking** | The character is preparing the answer. |
| **Speaking** | The character is talking. |
| **Interrupting** | The character stops so that you can speak. |
| **Reconnecting** | The connection dropped and the app is recovering the call. |

On a live transcription call, Silero checks for speech on your device. While the call connects, the browser can hold the first two seconds of audio in memory. It sends them only after the server confirms the agreed service. If setup takes too long, the screen asks you to try again. Once connected, Fish Audio listens for a 700 ms pause to end your turn. You may see your words change as you speak. Only the final transcription is saved.

The screen also shows the voice and its provider, the seconds of audio used and the call time. In the last minute before the maximum length it shows the time left. The device screen stays on during the call where the browser allows it.

## Controls and keyboard

| Control | What it does |
|---|---|
| **Mute microphone** / **Unmute microphone** | Stops or resumes your audio. The **M** key does the same, except while you type in a field. |
| **Interrupt** | Cuts the current answer. It appears while the character speaks. |
| **End call** | Hangs up and returns to the text chat. |
| **Switch to text** | Does the same as **End call**. |
| **Show transcript** / **Hide transcript** | Opens or closes the full text of the call. |

You can also interrupt by talking over the character. This needs the echo cancellation of your browser. When that is off, the app suggests headphones or the **Interrupt** button.

## Captions and transcript

The captions show the latest exchange: your words and the answer. The transcript panel shows the whole call. If text arrives while you are scrolled up, **Jump to latest** takes you to it. An answer that was cut short ends with **(interrupted)**.

## If something goes wrong

| Situation | What happens |
|---|---|
| The connection drops | The app tries to recover the same call for about 15 seconds. The text is kept. Audio that was lost is not played again. After that, the call ends. |
| The microphone is denied | The call does not start and the window stays open. Allow the microphone in the browser and start again. |
| The browser cannot capture audio | The app suggests a recent Chrome, Edge, Firefox or Safari. |
| The microphone is unplugged or silent | A notice appears and the call continues. |
| The app cannot confirm a phrase | Repeat the phrase when prompted. A provisional caption alone cannot start a reply. |
| The browser blocks the sound | **Tap to hear** with the character's name starts the playback. |
| An answer fails or its audio cannot play | A notice appears, or the answer shows as text. You can keep talking. |
| The voice is replaced during the call | **Voice replaced** appears under the name. |

## Limits

- Calls share a daily amount of time. The call setup and Voice Studio show what is left. The **Usage** tab of your [profile](account.md) shows what you used. See [Credits and limits](credits.md).
- A call has a maximum length, and it ends after a long silence.
- You have one call at a time. If you start one in another tab or device, the first one ends.
- Opening another page of the app, reloading it or closing the tab ends the call.
- Switching workspace ends the call. A workspace with an active call cannot be archived or deleted.
- Voice needs an account that is at least 24 hours old, with the age and terms confirmation. The app tells you if voice is not available in your region.
- Voice can be unavailable or paused for a while. The call buttons are then disabled or hidden. You can still read past calls and use text chat. See [Safety and legal](safety.md).

## When the call ends

**End call** takes you straight to the chat. If the call ends for another reason, a panel explains it: for example, a long silence, the maximum length, no voice time left, a lost connection, or a call that continued in another tab or device.

| Option | What it does |
|---|---|
| **Call again** | Starts another call in the same chat at once, without the consent window. |
| **Call settings** | Opens the setup, to change the voice or the model. If one of them caused the problem, this replaces **Call again**. **Not now** brings you back to this panel. |
| **Show transcript** | Shows the text, with a player for each saved answer. |
| **Use the card's current voice** | Appears if the voice was replaced. It applies from the next call. |
| **Back to chat** | Returns to the text chat. |

**Call again** and **Call settings** are not offered when a call cannot start, for example in an archived workspace. If the character's own voice cannot take calls, the panel suggests picking a call-ready voice on the card.

## Replay and delete a call

In the text chat, each call starts with a **Voice call** divider. **View call transcript** opens its saved transcript. The **Voice call** mark on each message of the call opens it too.

- **Play call audio** replays a completed answer with the recording of the call.
- You cannot edit call messages or narrate them again.
- Deleting a call message also removes its line and its audio from the transcript.
- **Clear messages** in the chat deletes the saved transcripts and audio of all its calls.

## The Calls page

**Call a character** shows your characters. The ones with a voice come first, marked **Voice set**. You can search by name, race or trigger words.

**Recent calls** lists the calls of the current workspace, 30 at a time, with **Load more calls** for older ones. Each row shows the character, when it was, how long it lasted and the number of lines.

| Action | What it does |
|---|---|
| **Transcript** | Opens the saved call: your words as text, and the character's lines with a player. Interrupted lines have no player. |
| **Open chat** | Opens the chat of that call. |
| **Call again** | Calls the same character, in the same chat if it is in your chats. |

The transcript also shows why the call ended. It has the same **Open chat** and **Call again** actions, and **Back to calls**.

---

[Wiki home](README.md) · Source: [`src/features/call`](../src/features/call/), [`src/features/interaction`](../src/features/interaction/)
