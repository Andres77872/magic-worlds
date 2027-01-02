# Images, theme songs and music

Give a card an image and a song of its own. Reverie keeps what you make in the Media gallery and plays the songs in a music player that follows you through the app.

| | |
|---|---|
| **Open it** | In a card editor, open **Portrait and theme** (**Cover and theme** in an adventure). For the gallery: Sidebar → **Assets** → **Media**, or `#/gallery/media` |
| **Who can use it** | Every signed-in account. Adventure cards need the **Adventures** permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Cards](cards.md), [Chara Studio](chara_studio.md), [Scene images](chat_images.md), [AI settings](ai_settings.md), [Credits and limits](credits.md), [Tasks and notifications](tasks_and_notifications.md) |

## Give a card an image

The same controls work for characters, personas, worlds, items and adventures. A generated image has a fixed shape for each type.

| Card | Name in the editor | Shape of a generated image |
|---|---|---|
| Character, persona | **Profile image** | 3:4, portrait |
| World | **Setting image** | 16:9, wide |
| Item | **Item image** | 1:1, square |
| Adventure | **Cover image** | 3:4, portrait |

There are three ways to set it:

- **Generate.** The AI draws it from the card. See [Generate an image](#generate-an-image).
- **Upload.** Choose a JPEG, PNG or WebP file of up to 15 MB. The button is there while the card has no image.
- **Gallery.** Use an image that you generated before.

When the card has an image, point at it to see **View image**, **Replace image** and **Remove image**. On a touch screen they are always visible. **View image** opens it full size. **Replace image** uploads another file.

On a saved card, every change to the image applies at once. You do not need to save or publish. On a card that you have not created, the image is saved when you create it.

To work on full-body images, expressions, poses and the image that chats use as a reference, open [Chara Studio](chara_studio.md). It is for characters and personas.

### Generate an image

1. Give the card a name. Its description, its categories and its race, genre or type also guide the image.
2. Choose the **Image model**.
3. If you want, write in **Add art direction (optional)**: mood, palette or setting.
4. Select **Generate portrait**, **Generate setting image**, **Generate item image** or **Generate cover image**. If the card already has an image, the button says **Regenerate portrait**, **Regenerate setting image** and so on.
5. With one of the **App models**, **Review image** shows the model, its provider, the shape and the card details that will be used. Select **Generate** to send it. With one of **Your models**, the app asks for your provider key if this tab does not have it.

The editor shows the progress: queued, generating and saving. **Stop waiting** only stops the wait. The image can still finish and appear in your gallery.

After you stop waiting, or when the app stops following a request, the button of an app model says **Check image status**. It looks for the same image without ordering another.

### Image models and what they use

The model list has three parts: the recommended model or your default, **App models**, and **Your models**, which run on your own key from an AI provider. A choice here is for this editor. To change your default, see [AI settings](ai_settings.md).

Under the model, a short line appears when you need to know something before you generate:

- The request uses your provider key and counts toward your daily limit.
- You will need to confirm the request.
- You reached a limit, or the model is not available.
- The request has changed. Check the model and select **Try again**.

The music model shows the same line. [Credits and limits](credits.md) explains what counts and what happens at a limit.

## Reuse what you made for a card

**Gallery** and **History** in the editor open the **Media history** panel. It has two tabs.

| Tab | What it lists | What you can do |
|---|---|---|
| **Your gallery** | The images you generated in this workspace, not only for this card | **View full size**, **Set as default**, **Remove from card**, **Delete image** |
| **This card's themes** | The songs composed for this card. The card must be saved | Play, **Set**, **Remove from card**, **Download theme**, **Delete theme** |

- **Current** marks what the card uses. **Set as default** and **Set** apply at once.
- **Remove from card** takes an image off the card at once. For a song, it clears it in the open form. Neither deletes the file.
- Images that you uploaded are not in this list. Find them in **Media**.
- For a character or persona, each image also has **Use in chats**. It makes the image the reference for chats and does not change the card's image. See [Chara Studio](chara_studio.md).
- Deleting in this panel does not ask first. If something still uses the file, the app says so and keeps it.

## Compose a theme song

A theme song belongs to one card. Any card type can have one.

1. If you want, write in **Song direction (optional)**: tempo, instruments or emotion. The card's details are added for you.
2. Choose the **Music model**. The list shows the length of the songs each model makes. "Up to" marks a maximum, so a song can be shorter.
3. Turn on **Instrumental** for a song without vocals. A model marked **Vocals required** does not offer it.
4. Select **Generate theme**, or **Regenerate theme** if the card has a song.

The music model is a choice for your whole account: it applies to the songs you make later for any card. **Follow the app recommendation** goes with the model that the app recommends.

A song needs a saved card. If you have not created the card, **Generate theme** creates it first, so it needs its name and description, or its premise in an adventure.

The song is composed in the background. You can leave the editor and follow it in [Tasks](tasks_and_notifications.md). One card composes one song at a time. When the song is ready, it appears in the editor as the card's theme and stays in **This card's themes** with the earlier ones.

The copies of characters, personas and worlds inside an adventure have the same controls. A song made there is composed for the library card that the copy comes from, so a copy without one cannot get a song. See [Adventures](adventures.md).

### Where a theme plays

| Place | What you can do |
|---|---|
| A card in the Library, Home or Community | Play and download it with the buttons on the picture. With a right click or a long press, or in the menu of the **List** layout: **Play music**, **Add to playlist**, **Download theme** |
| The [preview of a card](cards.md#preview-a-card) | Play and download |
| The editor, **Media history**, **Media** and **Tasks** | Play, move through the song, add it to the playlist and download it |
| The left panel of an adventure | Play and download |

## Browse the Media gallery

**Media** shows the images and songs of the open workspace. More load as you scroll.

| Filter | Options |
|---|---|
| **Media type** | **All**, **Images**, **Themes** |
| **Card type** | **All types**, **Characters**, **Worlds**, **Items**, and **Adventures** with the Adventures permission |
| **Filter by card** | Search for one card and see only its media |

With a card type or a card selected, each image and song names its card, and the most recent come first. Select the name to see only the media of that card. An image that is not linked to a card appears only without these filters. **Clear filters** appears when nothing matches.

- **Images.** Select one to see it full size. An uploaded or imported image shows its **Source**. With a card type or a card selected, a generated image shows its **Prompt**.
- **Themes.** Play a song, move through it, add it to the playlist or download it.
- **Delete.** Each file has a delete button. The app asks first, and it cannot be undone. If something still uses the file, the app says so and keeps it.

In an archived workspace you can view, play and download here, but not delete. The image and song controls of the editors are off.

## Listen with the music player

The player appears in the bottom right corner when you play a song or add one to the playlist. On a phone it is a bar at the bottom. It keeps playing while you move through the app and when you change workspace.

Playing a song puts it after the current one and starts it at once. The rest of the playlist stays. A song that is already in the playlist starts from its place there. The playlist button beside a song adds it at the end without interrupting. If the playlist was empty, the song waits until you press play.

| Control | What it does |
|---|---|
| **Previous track** | Goes back to the start of the song. In the first three seconds, goes to the previous song |
| **Play**, **Pause** | Starts and pauses |
| **Next track** | Goes to the next song. At the end of the playlist it works only with **Repeat playlist** |
| **Loop off**, **Repeat current track**, **Repeat playlist** | One button that changes the repeat mode |
| **Mute player** and the volume bar | Silences the player or sets its volume. Replies read aloud use the same volume |
| The download button | Saves the current song as an MP3 file |
| The waveform | Select or drag to move through the song. The arrow keys move five seconds |
| **Show playlist** | Opens the list. Select a song to play it, or remove it with its cross |
| **Stop**, in the playlist | Stops, goes back to the start of the song and keeps the playlist |
| **Clear**, in the playlist, and **Close player** | Empty the playlist and close the player |
| **Drag player** | Moves the player. With the button focused, the arrow keys move it too |

When the song belongs to a card of the open workspace, its image and card name open a [preview of the card](cards.md#preview-a-card). A song from another workspace shows the name of that workspace instead.

Only one sound plays at a time. When a reply is read aloud, the music pauses. If a song cannot be played, the player skips to the next one or offers to try again.

This browser remembers your playlist, the current song and the repeat mode, and brings them back paused. Logging out clears them. The volume and the position of the player on the screen stay as you left them.

---

[Wiki home](README.md) · Source: [`src/features/gallery/media`](../src/features/gallery/media/), [`src/features/creation/common`](../src/features/creation/common/), [`src/ui/components/audio`](../src/ui/components/audio/)
