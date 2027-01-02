# Chara Studio

Chara Studio keeps the images of one character or persona together: cover, full body, expressions, poses and other views, with their saved versions.
Character chats can use those images as references when they illustrate a reply.

World, item and adventure cards do not use it. They keep the image controls of their own editors.

The user guide is inside the app, in English and Spanish: **Docs → Chara Studio**, `#/docs?view=chara-studio`.
It covers each button, the step-by-step workflows, Mara's example images and the MCP skill.
This document covers the rules behind the screens and the files that the repository ships.

## Opening it

| Entry | Route |
|---|---|
| **Create → Chara Studio** lists the characters and personas of the workspace | `#/chara-studio` |
| **New character** opens an empty visual sheet | `#/chara-studio?new=1` |
| **Create by chat** designs the character in conversation | `#/chara-studio?new=1&view=chat` |
| An existing card | `#/chara-studio?card=<id>` |

**Edit Character → Chara Studio** opens the same studio over the open draft. Unsaved text stays in the editor.
The General assistant and the character card assistant can also prepare an image request and open the studio with it.

A new character keeps its image choices in the draft until the card is saved.
Saving from the studio needs a name, a species and a description.
If the card is created but its images fail to link, only the link is retried.

## Code

| Part | Files |
|---|---|
| List, studio and image editor | [CharaStudioHome](../src/features/charaStudio/CharaStudioHome.tsx), [CharaStudio](../src/features/charaStudio/CharaStudio.tsx), [ImageEditor](../src/features/charaStudio/ImageEditor.tsx) |
| Templates and grids | [studioModel](../src/features/charaStudio/studioModel.ts) |
| Drag and drop, facial sheet detection | [imageDrop](../src/features/charaStudio/imageDrop.ts), [faceLayout](../src/features/charaStudio/faceLayout.ts) |
| Private library, revision and undo | [useCharacterVisual](../src/features/creation/character/useCharacterVisual.ts) |
| Identity used in chats | [visualReferences](../src/shared/visualReferences.ts) |
| **Try in chat** | [ScenePreview](../src/features/charaStudio/ScenePreview.tsx) |
| Images sent by connected apps | [StudioImports](../src/features/charaStudio/StudioImports.tsx) |

The server contracts are in the API repository, under `docs/api_usage/`: `image_generation.md` (studio requests, room references, the automatic image), `characters.md` (private visual library), `assistant.md` (image suggestions), `mcp.md` (images from connected apps) and `credits.md` (quotes).

## Templates

Every template is optional. The ratio and grid below are the defaults for a whole image.

| Template | Ratio | Columns × rows |
|---|---|---|
| Cover | 3:4 | 1 × 1 |
| Full body | 3:4 | 1 × 1 |
| Expressions | 16:9 | 4 × 2 |
| Poses | 16:9 | 3 × 1 |
| Angles | 16:9 | 4 × 1 |
| Outfits | 16:9 | 3 × 1 |
| Test scene | 16:9 | 1 × 1 |
| Custom idea | 3:4 | 1 × 1 until the author sets columns and rows |

**Add template** saves a template with its own name, instruction and grid on the card.
A grid can have up to 1,024 positions. The limit protects the browser's memory.

## Choices that stay separate

Generating an image changes nothing on the card. The result waits as a proposal until the author decides.

- **Save to sheet** links a version to the private library.
- **Use as cover** changes the image that identifies the card.
- **Use in chats** pins the identity that new chats use.

None of these replaces another.
**Unlink from sheet** removes the link and leaves the file in the gallery.
**Image history** lists work in progress and finished proposals. **Recover request** looks for a request whose answer was lost before another one is ordered.

The library has its own revision, separate from the card's text.
If another tab changed it, the studio asks the author to reload and review before writing.
Saving or publishing the text leaves the library as it is.
Shared copies of a card leave out private versions and notes.

An image sent by a connected app waits in **Image drafts**. See [MCP](mcp.md).
Saving it as a draft changes neither the sheet, the cover nor the chat reference.

## Dropping an image on a template

A template accepts one file from the computer or one thumbnail from **Saved versions**.
While the author drags, each template says what it will do with the image.
A new file is uploaded and stays in the gallery. The drop itself generates nothing and adds nothing to the sheet.

| Dropped image | Target | Result |
|---|---|---|
| New file | Template with a single image | Opens as the original |
| New file | Template with a grid | Becomes the identity reference for a new sheet |
| New file that already shows eight faces on white | Expressions | Opens as a finished sheet, so its positions can be reviewed |
| Saved version | Its own template | Opens as the original |
| Saved single image | Cover | Opens as the original |
| Saved single image | Any other template | Becomes the identity reference |
| Saved sheet | Any other template | Not accepted. A sheet keeps its positions and opens only in its own template |

For a new file, the editor says how it opened and offers the other use: reference or original. On a template with a grid, the original is the finished sheet.

The file must be a PNG, JPEG or WebP of up to 15 MiB, the same limit as **Upload image**.
Another type, a larger file or several files at once show a notice and are not uploaded.
If the template has unfinished work, the studio asks before it uploads the file.
There are no drop targets in read-only mode, during a save or while a dialog is open.

## Sheets and positions

The author confirms the positions of a sheet before editing one of them. **Save without positions** keeps the sheet whole.
On a 4 × 2 facial sheet, the studio suggests boundaries from the white gaps and names the pairs of faces that are close together.
Boundaries must stay inside the image and cannot overlap.

Editing one position changes only that rectangle. The rest of the sheet stays identical.
Inside the rectangle, markers and notes guide the model. They do not guarantee that only the marked spot changes.
Every accepted edit is a new version, and the previous one is kept.
**Scene labels** describe each position for the chat agent. Editing notes are never sent to it.

## Chat references

A chat uses one identity image for each character. The first match wins:

1. The image pinned with **Use in chats**.
2. The card's own cover.
3. A saved portrait.
4. A saved full-body image.

A sheet with positions or a pending image draft is never used as an identity.

Each chat keeps the references it started with.
**Update images in this chat** brings in later changes from the card. Earlier illustrations stay as they were.
References can come from the characters of the chat, the persona and the character cards enabled in the chat's Codex.

**Try in chat** opens a saved conversation with this card, or a new chat for a character. A persona needs an existing chat.

## Automatic scene references

This applies to one-on-one and group character chats with images turned on.

- The agent reports who is visible in the reply. The app matches those people by their place in the cast and never by name.
- Each visible character gets an identity image first. Expressions and poses use the inputs that remain in the model's limit.
- The automatic image is skipped when the cast is empty or ambiguous, when a visible character has no identity image, or when the model cannot take one reference for each visible character. The reply completes, and no image is charged.
- A character chat never replaces a missing reference with a text-only automatic image.
- Some chats run on an agent that cannot match references. The studio says so, and that chat has no automatic illustrations.

Adventure scenes do not use character references. They are illustrated from text.

**Image details → References used** shows the identities and crops behind an illustration.
See [Chat images](chat_images.md) for how the image reaches the chat.

## Models

The studio opens with any image model.
References and edits from an image work with GPT Image 2.5 and GPT Image 2.6, Flare and Sunburst, on fal.
With another model the app shows "This model won't use character references." and can generate from text.
Changing the model keeps the sheet, the versions and the history.

The image provider receives the prompt and the images or crops chosen for that request.
See [Models and voices](models_and_voices.md) for how a model is chosen and [Credits](credits.md) for prices.

## Downloads

### Mara's images

The in-app guide serves nine original images from `public/chara-studio/mara/`, their previews from `public/chara-studio/mara/previews/` and all nine originals in `public/chara-studio/mara.zip`.
The file names are defined in [maraArtwork.ts](../src/features/charaStudio/maraArtwork.ts).
Portrait images are 1200 × 1600 px and landscape images are 1920 × 1080 px. Previews are 288 px high.

After changing an image, update its preview and rebuild the pack from the repository root:

```sh
(cd public/chara-studio/mara && zip -0 -X -FS ../mara.zip mara-*.webp)
```

### MCP skill

The guide offers a skill that teaches a connected app to write a card and send its art to Chara Studio.
It lives in `src/features/docs/assets/magic-worlds-chara-studio/`: [SKILL.md](../src/features/docs/assets/magic-worlds-chara-studio/SKILL.md) and [agents/openai.yaml](../src/features/docs/assets/magic-worlds-chara-studio/agents/openai.yaml).
The skill is in English and tells the assistant to work in the author's language.

The ZIP is built by hand, and no test compares it with the folder.
Rebuild it after every change to either file:

```sh
cd src/features/docs/assets
zip -X -FS magic-worlds-chara-studio.zip magic-worlds-chara-studio/SKILL.md magic-worlds-chara-studio/agents/openai.yaml
```

After a change to the guide's text, run `pnpm assistant:guide` so the assistant searches the same text. It writes to the API repository.

## Live browser check

[chara-studio-live.py](../tests/browser/chara-studio-live.py) drives Chromium against a running local app and its real services.
It needs Python with Playwright, Chromium and Pillow, the app in English and the saved browser state of a test account.
`CHARA_CHROMIUM` sets the path of another Chromium.

```sh
python tests/browser/chara-studio-live.py --session "$CHARA_QA_SESSION"
python tests/browser/chara-studio-live.py --session "$CHARA_QA_SESSION" --verify-gesture 5
```

| Mode | What it does | Spends credits |
|---|---|---|
| Default | Reopens the saved sheet, its receipt and the current quote | No |
| `--verify-gesture 1..8` | Also checks that a saved edit of that position changed nothing outside its rectangle | No |
| `--generate-for-credits N` | Uploads the portrait and orders one sheet, only if the quote is exactly `N` credits | Yes, one generation |

The last two modes cannot be combined.

The script protects the account in these ways:

- It refuses an account whose username does not start with `chara_e2e_`, and any address that is not the local machine.
- Before a paid order it writes a `.chara-submitted` file next to the session file. It then refuses a second order for that session.
- It rewrites the session file, because the login renews during the run. That file contains credentials. Keep it private and outside the repository.

The test account needs a saved character named Mara with a pinned portrait and a generated expression sheet in its history.
`--verify-gesture` also needs that sheet saved with positions and a saved edit of the chosen position.

## Not built

- Painted masks. The author points with markers and notes.
- Character references in adventure scenes.
- A keyboard equivalent for dragging. **Gallery** and **Choose an original or upload** do the same job.
- A studio for worlds or objects, described below.

## Proposal: world and object art

This is a proposal. Nothing in this section is built, and no decision has been made.
Today the API accepts studio requests and private image libraries for characters and personas only. Image suggestions from the assistants and images from connected apps have the same scope.

### Decision to make

Extend the one studio instead of building one for each card type.
It would open from a character, world or object card, and the card type would set the templates.
Writing would stay in the current editors. Cover, private library and chat reference would stay separate.

- **Places.** Several views of one place, such as facade, courtyard, interior and lighting variants. The author picks the view that matches the scene.
- **Objects and effects.** A detail of the picture, so that other items in it are not sent. If the original changes, the crop is checked again and is never replaced by the whole image. A spell can use its visible effect as a reference. A concept with no visible form can have none.
- **Try in chat.** The previous illustration stays as the main picture. The references for the next one appear beside it, and each can be replaced on its own. An enlarged view helps to check small or similar inputs.

### Scope, in order

1. Keep the editor draft when the studio opens from a world or object. Separate the quick cover from a private candidate. Give each card type its private library.
2. Extend prices, prompt wording, inputs and crops by purpose: identity, setting or effect. Places and objects need their own composition text, because the current one describes faces, bodies and clothing.
3. Allow manual references to places and objects in character and group chats.
4. Add automatic visibility, assistant suggestions and images from connected apps, each on its own.

Adventures are out of scope. Their sessions have a different contract.

### Open questions

- Is the entry route a set of templates in the studio, the card assistant, or both?
- Do places start from a sheet of views or from a side-by-side comparison of one original and its edit?
- Do objects start from prepared details or from a free crop of the original?
- Is a crop stored as coordinates on the original or as a separate file?
- Which card fields does a world or object image request send, and how does the author leave some out?
- How are two unsaved cards told apart before they have an id?
