# Scene images

A scene image illustrates one reply of a chat or an adventure. The app can make one after each reply, and you can also ask for one yourself.

| | |
|---|---|
| **Open it** | Inside any chat or adventure: **Generated images on** or **Generated images off** in the message box, and **Generate image** under a reply |
| **Who can use it** | Every signed-in account. Group chats and adventures need their own permission. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Character chats](chats.md), [Adventures](adventures.md), [Chara Studio](chara_studio.md), [AI settings](ai_settings.md), [Credits and limits](credits.md) |

## Turn images on or off

The images button in the message box applies to your next replies. Its label says **Generated images on** or **Generated images off**. When the message box is narrow, the button is behind **Chat settings**. It is hidden while the app cannot make images.

- Images start on.
- Each chat remembers its own setting in this browser.
- A chat without a setting of its own takes the last one you chose in a chat of its kind. Adventures are one kind. One-to-one and group chats are the other.

With images off, you can still illustrate a reply yourself.

## Choose the image model of the chat

While images are on, the button next to the switch shows the model in use and opens **Scene image model**. Your choice belongs to this chat and goes with it to your other devices. Other chats keep theirs.

- The first row follows your default image model if it is an app model that can draw scenes. Otherwise it follows the app's choice.
- **App models** are offered by the app.
- **Your models** run on your own provider key, which you enter in the same panel. A chat uses one only when you pick it.

A model that cannot draw scenes cannot be picked. To set the default for every chat, see [AI settings](ai_settings.md).

When you come from **Try in chat** in [Chara Studio](chara_studio.md), the model you chose there is used for the next scene only.

## The automatic image

The text of the reply always comes first. The image follows below it, and you can keep chatting meanwhile. If the image fails, the reply stays as it is.

In a one-to-one or group chat, the automatic image is drawn from character references. These are the images saved for the characters, for your persona and for the characters that are on in the Codex. They keep each person recognisable. Only the people who appear in the scene are used. Their expressions and poses follow the story when their card has them.

Adventures do not use references. The image is drawn from the written scene.

No automatic image is made in these cases:

| Case | What you can do |
|---|---|
| Images are off in this chat | Turn them on |
| No image model is available, or the chosen one cannot run | Choose another |
| The image does not fit in your included credits | Illustrate the reply by hand and review the request |
| In a character chat, the model does not accept references | Choose a model that does |
| In a character chat, there are no references | Add a portrait or cover in [Chara Studio](chara_studio.md), then update the chat |
| The chat cannot match references. A line above the message box says so | Illustrate the reply by hand with **Text only** |
| The scene cannot be matched to the references | Illustrate the reply by hand |

A line above the message box also says when the next reply will come without an image.

## The character references of a chat

The **For chats** section of the chat's details panel lists the references of the characters and of your persona. A character card in the Codex shows its own reference below it.

Each chat keeps its own copy, so a later change on a card does not reach it. Choose **Update images in this chat** to bring in the changes. Earlier illustrations stay the same. The same button is in the **Scene image** dialog.

## Illustrate a reply by hand

1. Choose **Generate image** under a reply that has no image. In an adventure, the button appears when the reply comes with a scene description.
2. Write or edit the **Scene prompt**. It describes what to draw, in plain words and without links.
3. Change the **Model** if you want. This change applies to this image only.
4. In a character chat with a model that accepts references, choose who appears under **Who appears in this scene?** You can select several people, or **Text only**.
5. For each person, you can pick another identity image, an expression or a pose, if their card has them.
6. Choose **Create scene image**.

In a one-to-one chat, the character is already selected when it has a reference. In a group, you select the people.

Before you confirm, the dialog says which service receives the character images. It also says when the request needs an extra confirmation or uses your own key. If you selected more images than the model accepts, it shows the maximum.

## What you see while an image is made

| Message | Meaning |
|---|---|
| **Starting image generation…** | The request is being sent |
| **Image queued…** | It waits for its turn |
| **Generating image…** | The model is drawing |
| **Saving image…** | The image exists and is being stored |
| **Loading image…** | Your browser is loading it |

If something goes wrong, a line under the reply explains it:

| What the line says | What to do |
|---|---|
| The image didn't start, or it failed | Choose **Retry** or **Scene image**, the one the line offers. When the request needs a review, the **Scene image** dialog opens first |
| The request is still unconfirmed | **Check request** looks for it before you start another |
| The model runs on your own key | Choose **Add key & generate** |
| You reached your image limit | See [Credits and limits](credits.md) |
| The image is not available any more | **Regenerate image** makes another |
| The image could not be loaded | Refresh the page |
| Scene images are unavailable right now | Ask for the image later |

## Use an image

Select the image to see it full size. Three buttons appear over it: **Image details**, **Regenerate image** and **Full size**. On a touch screen they are always visible.

If references were used, the line **References used** below the image names the people in them. Select it to see them.

## Make another image of the same reply

**Regenerate image** repeats the scene with the same model and references. If something is different from the first time, for example the model, the references or the terms of the request, it opens **Scene image** so that you can review it first.

A reply can have several images. The newest one is shown, and the arrows below it go through the others. A new image never replaces an earlier one. You can look at earlier images while another is being made.

Images belong to one version of a reply. Editing its text keeps them. Regenerating the reply creates a new version, with its own images.

## Image details

**Image details** opens the **Scene image** dialog. It shows:

- The image. In a character chat, also the references used.
- The **Scene prompt**. You can edit it, copy it with **Copy prompt** and go back with **Reset to original**.
- The model, its name in the model lists, the provider, the size, the seed, the date, the status and how the image was made. The seed is a number that the model works from to draw the image.
- **Prompt sent to the model**, when it was saved.

Change the prompt or the model and choose **Regenerate** to draw another image. In a character chat, if the image was made without references, you can also choose who appears. The current image stays.

In an archived workspace you can look at images and their details, but you cannot make new ones.

---

[Wiki home](README.md) · Source: [`src/features/interaction`](../src/features/interaction/), [`src/features/imageProfiles`](../src/features/imageProfiles/)
