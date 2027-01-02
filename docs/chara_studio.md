# Chara Studio

Chara Studio keeps the images of one character or persona together: cover, full body, expressions, poses and any other view you add. Character chats can use them as references: images that the model looks at to draw the same character in a scene.

| | |
|---|---|
| **Open it** | Sidebar → **Create** → **Chara Studio**, or `#/chara-studio` |
| **Who can use it** | Every signed-in account. |
| **Related** | [Cards](cards.md), [Scene images](chat_images.md), [Images, theme songs and music](media.md), [Assistants](assistants.md), [Connected apps](mcp.md), [Credits and limits](credits.md) |

World, item and adventure cards do not use the studio. They keep the image controls of their own editors. In an archived workspace the studio is read only: you can look at the images but not change them.

## Ways to open it

| Where you are | What to choose | What opens |
|---|---|---|
| Anywhere | Sidebar → **Chara Studio** | The characters and personas of the workspace, with **Search characters**. A card whose draft has another name shows both names. |
| That list | **New character** or **Start from scratch** | An empty visual sheet, at `#/chara-studio?new=1` |
| That list, or the top of the studio | **Create by chat** | The visual sheet with a conversation. For a new character the address is `#/chara-studio?new=1&view=chat`. |
| The editor of a character or persona | **Chara Studio** at the top, or **Portrait and theme** → **Open Chara Studio** | The visual sheet of that card. Unsaved text stays in the editor, and **Character card** takes you back to it. |
| The General assistant, or the copilot of a character | **Chara Studio**, above the conversation | The preparation of an image. See [Prepare an image from an assistant](#prepare-an-image-from-an-assistant). |

## Create a new character here

1. Choose **New character**, or **Create by chat** to talk the idea through first. For a persona, open the studio from the editor of a new persona.
2. Select the pencil, **Edit character details**, to write who the character is. A name is enough to create images.
3. Create, upload or choose the images you want.
4. Choose **Save character**. A new character needs a name, a species and a description.

Until you save, your image choices exist only on that page. If the character is saved but its images are not, **Retry saving** saves them without creating a second character.

On a saved character, each image choice is saved as soon as you make it. **Save character** saves the text to the draft of the card. It needs a name and a species.

In **Create by chat**, **Start with a portrait**, **Three poses** and **Eight expressions** fill in a first message. The chat can write a new character, which is saved at once, or change the draft of a saved one. To delete a new character that the chat has just written, choose **Character card** and then **Discard it**, and confirm. While you write, a button such as **Prepare Cover** turns your message into an image request, which you review before it runs.

## Templates

The visual sheet is the main page of the studio. It has one tile for each template, and every template is optional. An image with several figures is called a sheet.

| Template | Format | Columns × rows | What it is for |
|---|---|---|---|
| **Cover** | 3:4 | 1 × 1 | Main portrait |
| **Full body** | 3:4 | 1 × 1 | The character from head to toe |
| **Expressions** | 16:9 | 4 × 2 | Eight close-ups of the same face |
| **Poses** | 16:9 | 3 × 1 | Three full-body poses |
| **Angles** | 16:9 | 4 × 1 | Front, three-quarter view, profile and back |
| **Outfits** | 16:9 | 3 × 1 | Everyday, travelling and formal clothes |
| **Test scene** | 16:9 | 1 × 1 | The character in a setting |
| **Custom idea** | 3:4 | 1 × 1 | A composition of your own |

The first four are always there. **Add template** adds one of the other four to this character, with your own **Template name**, **Reusable instruction**, **Columns** and **Rows**. A grid holds up to 1,024 figures. A **Custom idea** with more columns than rows starts in 16:9.

**Image settings** sets the format of the next image: 3:4, 16:9 or 1:1.

## Start from a description or an image

| Start from | How |
|---|---|
| A description | Open a template, write the **Art direction** and choose **Create image**. Every template except **Custom idea** starts with a text that you can change. |
| Your gallery or a file | **Gallery** and **Choose an original or upload** open the images of the workspace, and **Upload image** adds a file. Double-click an image, press Enter or choose **Open in studio**. From the visual sheet, an image that is not on the sheet opens under **Cover**. |
| Another image of the character | Outside **Cover**, a new image starts from the portrait you are working on, the chat reference, the cover or a saved portrait, in that order. **Identity reference** lets you choose another image, or **None** to use only text. |
| The style of another image | **Style reference**, in **Image settings** |
| A finished sheet | In **Expressions**, choose **Open an existing sheet**. In the other templates, use **Choose an original or upload**. |
| A dropped image | Drag a file, or a thumbnail from **Saved versions**, onto a template |

Uploads accept PNG, JPEG and WebP files of up to 15 MiB. When a single image is open, **Start from text** begins again without it.

### What a drop does

While you drag, each tile that can take the image says how it will use it. A drop never creates an image and never adds one to the sheet.

| You drop | On | Result |
|---|---|---|
| A new file | A template with one figure | Opens as the original |
| A new file | A template with several figures | Becomes the reference for a new sheet |
| A new file that already shows eight faces on white | **Expressions** | Opens as a finished sheet |
| A saved image or sheet | Its own template | Opens as the original |
| A saved single image | **Cover** | Opens as the original |
| A saved single image | Any other template | Becomes the reference |

A saved sheet opens only in its own template. After you drop a new file, the editor offers its other use: **Use it as the reference instead**, **Open it as the original instead** or **It's already a finished sheet**.

Drop one image at a time. If the template holds work that is not saved, the studio asks before it replaces it.

## Create an image and compare it

1. Choose the image model at the top of the studio. Your default model stays the same.
2. Write what you want. Short buttons such as **Smile**, **Outfit** or **Profile** fill in an example.
3. Choose **Create image**, or **Try edit** to change the image that is open.
4. With one of the **App models**, **Review image** shows the model, the card details, your text and the input images. Nothing is created until you choose **Generate**. With one of **Your models**, the request starts at once. If this tab does not hold your provider key, the app asks for it first.
5. Look at the result. If it comes from an original, **Original**, **Compare** and **Edit** switch the view. On a sheet, the third one is **Proposal**. In **Compare**, drag the divider or move it with the arrow keys.

The result is a proposal: it changes nothing on the card until you save it. **Adjust** closes the proposal and keeps your instruction, so that you can try again. **Discard** also resets the instruction. The original is always kept.

You can move between templates without losing your work. A tile marked **In this session** shows the image you have open instead of the saved one. If you go back to the visual sheet and would lose an instruction, a note or a grid change, the studio asks you first.

Creating an image uses [credits](credits.md) or your own provider key. Comparing, saving, organizing and confirming positions do not create images.

## Save, cover and chat reference

These are three separate choices. You can use a different image for each one.

| Choice | What it does |
|---|---|
| **Save to sheet** | Keeps the image on the visual sheet as a version, with the **Version name** you give it |
| **Use as cover** | Makes it the picture of the card, without adding a version to the sheet. **Remove cover** takes it away. |
| **Use in chats** | Fixes it as the identity: the image that tells new chats what the character looks like. It also stays on the sheet. |

**Use as cover** and **Use in chats** are for images of one figure. They are not offered for sheets. In the card editor, **Choose reference** or **Change reference**, under **Portrait and theme**, also sets the image for chats.

- **Saved versions** shows every image on the sheet. Choose one to open it.
- **Undo** reverts the last change saved to the visual sheet or the cover, and **Redo** brings it back. Only one change can be undone.
- **Unlink from sheet** removes a version. The file stays in your gallery.
- If the images changed in another tab, the studio asks you to **Reload reference** before you save again.

Shared copies of a card leave out your private versions and notes.

## Image history and lost requests

**Image history** shows the saved drafts from connected apps, the saved versions and the images that the studio created for this character, with the status of each request. Open a finished image to continue with it.

If the connection drops during a request, the button changes to **Recover request**. It looks for that result instead of ordering another image. An image that is still being made also appears in [Tasks](tasks_and_notifications.md).

If the visual sheet changed after you asked for an image, the studio does not apply the result. For a whole image it can offer **Open this image separately**, so that you can still save it.

## Work with a sheet

### Confirm the positions

The studio must know where each figure is before you can change one of them. After you create a sheet, choose **Review positions**. A sheet that you upload opens on this step.

1. Check that each face or figure fits inside its frame. For eight faces on a white background, the studio suggests the frames and warns about faces that are close together.
2. Correct the selected frame with **Left (%)**, **Top (%)**, **Width (%)** and **Height (%)**. **Use suggested frames** and **Reset grid** start again. Frames cannot overlap.
3. Choose **Confirm positions and save**.

**Save without positions** keeps the sheet whole. **Adjust boundaries** changes the frames later. **Zoom in**, **Hide guides** and **Expand image** help you look at the details.

### Change one figure

1. Choose **Edit one expression**, **Edit one pose** or **Edit one figure**.
2. Select the figure with the pointer, with **Previous figure** and **Next figure**, or with the keys 1 to 9.
3. Describe the change and choose **Try change**. On a face, the button says **Change expression 5**, with the number of your figure. If you leave the text empty, it says **Regenerate expression 5** and draws the same expression again.
4. Compare the result, check its edges and choose **Apply only to expression 5**, **Apply only to pose 3** or **Apply only to figure 2**.

Only that figure changes, and the sheet is saved as another version. If your text names another number, the studio asks which one you mean.

Two fields are optional. **Additional reference (optional)**, in **Image settings**, gives the model another image to look at. **Expression 5 for the next sheet (optional)**, next to the result of a face, gives the expression a name for the next time you regenerate the sheet.

### Markers and notes

A marker points at a spot of the selected figure and carries a note. Choose **Add marker** or press M, place it with a tap or the arrow keys, select **Keep** or **Change**, and write the note. Enter saves it.

Markers tell the model where to look. They do not guarantee that only that spot changes. The notes of a figure go to the image model with that request, and chats never use them. When you apply a change, the notes of that figure stay with the previous version.

### Scene labels

After you confirm the positions of an expression or pose sheet, you can name each one in **Scene labels**, for example "Surprise" or "Reading a map". Chats use these names to match a figure to the story. A standard sheet already has labels. If yours has another order, change them and choose **Save labels**.

### Regenerate or switch sheets

- **Regenerate all 8**, with the number of figures of your sheet, draws the whole sheet again. You can change the reference, the name of each expression, the directions for the set, the model and the format. Then choose **Review positions** to accept it, or **Back to the previous sheet**.
- **Switch sheet** lists the versions of the sheet. Opening an older one only shows it. **Make this the current sheet** makes it the one that opens first.
- **Sheet options** → **New sheet** starts over.

## Images from a connected app

An app that you connect can send images to a saved character or persona. They wait in **Image drafts** and do not change the sheet, the cover or the chat reference.

- **Save as draft** or **Reject image** decides on an image that waits for your approval. If you let the app accept its own changes, its images arrive as saved drafts.
- **Add to visual sheet** moves a saved draft to the sheet. For a portrait, **Use as cover** does the same and also makes it the cover.
- **Remove draft** takes it off the list and leaves the file in your gallery.

Saved drafts stay on the character when you leave, and appear on the tile of their template. See [Connected apps](mcp.md) for permissions and for the files an app can send.

## Prepare an image from an assistant

Write the request in the [General assistant](assistants.md) or in the copilot of a character and choose **Chara Studio**. You do not need to send the message. If you send it, the conversation can offer a button such as **Prepare Expressions**, or **Use reply as art direction**.

**Prepare an image** lets you check the action (**Create**, **Edit**, **Regenerate** or **Organize**), the template, the position and the original before the editor opens. **Back to the assistant** returns to the same conversation.

The General assistant needs the **App assistant** permission. Its **Context** must have **Library cards**, **Read and search cards** and **Create and edit cards** on. If it asks for a character, choose one, or start with **New character** or **New persona**.

## How chats use the images

One-to-one and group character chats can use references. Adventures do not. For each character, the chat takes the first image it finds in this order:

1. The image fixed with **Use in chats**
2. The cover of the card
3. A saved portrait
4. A saved full-body image

A sheet with positions or a pending draft never identifies a character.

- **Chat reference**, at the bottom of the studio, shows the image in use. Select it to fix another saved image. **Use automatic identity** goes back to the order above.
- **Scene references** shows what a scene can match: the identity, and each confirmed position of your expression and pose sheets. Other sheets are not matched.
- Each chat keeps its own copy of the references, so changes to the card reach new chats only. **Update images in this chat** brings them into a chat you already have. It is in the details panel of the chat, in the details of its images and in **Try in chat**. Earlier illustrations stay as they are.
- References can come from the characters, from your persona and from the character cards turned on in the [Codex of the chat](chats.md).

### Automatic images

With images turned on in the chat and a model that accepts references, you only continue the story. The chat works out who is visible, gives each one their identity image first, and adds expressions and poses while the model has room for more images.

The reply continues without an automatic image if the chat cannot tell who is visible, if the identity image of a visible character is missing, or if the model does not accept references. If a chat cannot match references at all, it says so, and its illustrations with references are paused.

[Scene images](chat_images.md) explains how to turn images on, how to illustrate one reply by hand and where to see **References used**.

### Try in chat

**Try in chat** shows what the next scene will use. Choose a saved **Conversation** or **New chat** to see the previous illustration, the references and the image model. **Open chat** takes that choice to the chat for the next scene. In a new chat, you choose your persona first.

The character must be saved first. A persona needs a chat that already uses it. If images are off in the chat, turn them on there.

## Models that accept references

Every model in the list can create an image from text. Using a reference, or changing an existing image, depends on the model. The in-app guide points to GPT Image 2.5 and 2.6 on fal, in their Flare and Sunburst versions.

| Situation | What the app says |
|---|---|
| The model does not use references in scenes | This model won't use character references. |
| You create from a reference and the model cannot use it | This model can't generate from a reference. Choose a compatible model or remove the reference to use text only. |
| You change an existing image and the model cannot edit | This model can't edit an existing image. Choose an image model that supports editing. |
| The request has more images than the model accepts | Too many images for this model. Remove a reference or a view. |

Changing the model keeps the sheet, its versions and the history. The image provider receives the prompt and the images or crops used for that request. To add models or your own key, see [AI settings](ai_settings.md).

## Examples and skill to download

**Docs** → **Chara Studio**, at `#/docs?view=chara-studio`, has a worked example with Mara, a fox cartographer. You can download her nine images one by one or together, and copy a prompt for each template. The same page offers a skill: instructions that teach a connected app to write a character card, create its images and send each one to the studio. Connect the app first, as [Connected apps](mcp.md) explains.

---

[Wiki home](README.md) · Source: [`src/features/charaStudio`](../src/features/charaStudio/), [`src/features/docs/components/charaStudio`](../src/features/docs/components/charaStudio/)
