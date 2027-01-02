# AI settings

One page for the AI models that the app uses for you: text, images and music. You can follow the app's recommendations, choose other models, or add models that run on your own provider account.

| | |
|---|---|
| **Open it** | Account menu → **AI settings**, or `#/ai-settings`. The links **Manage models** and **Image models**, at the end of a model picker, also open it. |
| **Who can use it** | Every signed-in account. Each activity appears only if your account can use that feature. |
| **Related** | [Credits and limits](credits.md), [Character chats](chats.md), [Scene images](chat_images.md), [Voices and narration](voices.md), [Images, theme songs and music](media.md) |

## The four tabs

| Tab | What you do there |
|---|---|
| **Text** | Choose the model for each activity, set your default, and manage **Your custom models**. |
| **Images** | Choose your default image model and manage **Your custom image models**. |
| **Voice** | See how many saved voices you have, open Voice Studio, and choose the music model for theme songs. |
| **Keys and usage** | Enter, replace or forget your provider keys, and see how many requests you made. |

Each tab has its own address, for example `#/ai-settings?tab=images`.

A voice is not chosen here. You choose it where it is used: on a character, for a narrator, or before a call. If your account does not have the **Voices** permission, the **Voice** tab says so and still offers the music model.

## Read a model picker

The same kind of picker appears in settings, in chats and in the creators. It shows the model in use. Open it to see the other choices.

| Group or label | Meaning |
|---|---|
| **Recommended** | As a group, the app's choice for this activity. It follows the app when the app changes its choice. Next to a model, it marks the one that the app recommends. |
| **Your default** | The model you set for everything. |
| **App models** | Models that the app offers to everyone. |
| **Your models** | Your custom models. They run on your own key. |
| **Always use this model** | Keeps this exact model, even if the recommendation or your default changes later. |
| **Not available here** | Models that cannot do this activity, each with the reason, such as **Context too small for this activity**. |

A text model also shows its provider, how much context it accepts, and who provides the key: **app key** or **your key**. Context is the amount of text that the model can read in one request.

A long list has a search box. While a reply is being written, you can open the picker but not change the model. If the server cannot be reached, the picker shows the last known models and does not save changes. If it has no list to show, select **Retry**.

## Choose text models

On the **Text** tab, **What each activity uses** has one line per activity or group of activities. Changes save as you make them, and a notice offers **Undo** for 4 seconds. If a change is refused, your previous choice stays and the app gives the reason.

1. Use **Everything** to set your default. Lines without their own choice follow it. Under an app model, **Unavailable for** names the activities that it cannot do. Choose another model for those.
2. Use a group line to change all its activities at once: **Roleplay chats** (adventures, character chats and group chats), **Writing** (Story Studio and its assistant) or **Creating cards and lore** (cards, lorebooks and their assistants). It offers only models that can do all of them. A group with one activity shows the name of that activity.
3. Open a group with the button that counts its activities to choose a model for only one of them. A group line says **Mixed** when its activities do not share one choice.

To give up a choice, select the **Your default** row. If you have no default, that row is **Recommended**. If you have one, **Recommended** is a separate row: it makes the activity follow the app and ignore your default. To give up the default itself, select **Recommended** in the **Everything** line.

A line marked **App models only** does not accept your custom models and does not follow your default. The app always chooses the models that write image prompts and music lyrics.

You can also change a model where you work. The pickers of the card generator, the card and lorebook copilots, lorebook resources, the General assistant and the Story Studio editor change your choice for that activity everywhere.

## Choose a model for one chat

The model picker in a chat or an adventure has a **Use for** switch. It starts on **This chat** each time you open the picker.

- **This chat** saves the model with that conversation only.
- **All character chats**, **All group chats** or **All adventure chats** changes your choice for every chat of that kind. A chat that keeps its own model does not change.

To give up a chat's own model, select the row that follows the others, such as **Same as all character chats**. Scene images have a separate picker in the same chat. See [Scene images](chat_images.md).

## Which model runs

For a text activity, the app uses the first choice that it finds:

1. The chat's own model.
2. Your choice for the activity.
3. Your default.
4. The app's choice for the activity.
5. The app's general default.

An activity set to **Recommended** skips your default. So does a line marked **App models only**.

A voice call does not follow the model of its chat. It uses the line **Voice conversation**, unless you choose a model in the setup of that call. See [Voice calls](calls.md).

## Choose image and music models

- **Image model** on the **Images** tab is used when you do not pick another one. Select **The app's choice** to follow the app.
- In a card editor or in Chara Studio, you can use another image model for the images you make there. A chat can keep its own image model. Your default stays the same.
- The **Images** tab says which model a chat uses when it has none of its own. It is never a model on your own key. To use one of those, select it in the chat or for a single scene.
- Some image models work only for card images. You cannot use them in a chat.
- **Music model** on the **Voice** tab makes your theme songs. The picker in a card editor changes the same choice.
- Each music model shows its song length. **Vocals required** means that the model cannot make an instrumental. Select **Follow the app recommendation** to give up your choice.
- Changes on these two tabs also save at once and offer **Undo**.

## Add a custom text model

A custom model runs on a provider where you have your own account.

1. On the **Text** tab, select **Add a custom model**.
2. Choose the **Provider**. For a provider that is not in the list, choose **Custom (OpenAI-compatible)** and enter its address in **API base URL**. The address must be public and use HTTPS.
3. Enter your **Key**, or leave it for later: the app asks for it when you use the model. For a custom address, the key field appears after you save.
4. Choose the **Model**. For a custom address, type the **Model ID** that the provider accepts.
5. Check the **Name**. It is the name shown in every model list. Choosing a model fills it in.
6. Read the **Works for** and **Not for** lines. They say which activities can use the model. **Show each activity** gives the detail.
7. Select **Save**. The model appears in every model list.

After you save the model and enter its key, **Test** runs it once and shows its answer.

**Advanced** has optional settings: a description, the limits of the model, how varied its replies are, helper models and custom provider fields. A helper model runs before or after the reply in roleplay chats. Without one, the main model does that work.

Each custom model has a card that shows what it is used for and whether its key is ready. Select **Edit** to change it. In the editor, **Delete this model** sends its activities back to your default. Chats already written do not change.

## Add a custom image model

1. On the **Images** tab, select **Add a custom image model**.
2. Enter a **Name**, and choose the **Provider** and the **Model**. A description is optional.
3. Adjust the **Model settings** if you want. A setting left on its default is decided by the app or the provider.
4. Add **Custom provider fields** only for an option that the screen does not list.
5. Select **Save**. The app asks for your key when you generate an image.

On the card of a custom image model you can select **Edit**, **Use by default** or **Archive**. An archived model leaves every picker and stays on the page as **Archived**. The images made with it remain. An account can have up to 50 custom image models.

## Provider keys

A key belongs to a provider, so your models of the same kind on that provider share it. A model with a custom address has its own key. Text and image keys are separate.

| Question | Answer |
|---|---|
| Where is it kept? | In the memory of the browser tab, and each tab has its own. It is not saved with the model or in browser storage. |
| When does it leave the tab? | Over HTTPS, with each request that needs it. |
| When is it forgotten? | When you reload or close the tab, sign out, your session ends, or the provider rejects it. |
| When does the app ask for it? | When a request needs a key that the tab does not have, and each time you retry a text request that failed. |
| Who pays? | Your provider bills you directly. These requests use no app credits, but they count toward your daily limits. |

You can enter a key in a model picker, in the editor of a text model, in **Keys and usage**, or when the app asks for it. If you send a message without the key, your text stays in place and the app shows a key field. Select **Use key and send** to continue or **Don't send** to stop.

In **Keys and usage**, each line says **Ready** or **Not entered** and lists the models that use the key. Use **Enter key**, **Replace**, **Forget** or **Forget all keys**. The app never shows a key again after you enter it.

**Request usage**, below the keys, counts your requests for each group of activities, today and this month. It separates the **App key** from **Your key**.

## When a saved choice stops working

A model can be withdrawn or stop supporting an activity. What happens depends on the kind of model:

| Kind of model | What happens |
|---|---|
| Text | The picker names the model and gives the reason. The app does not switch to another model for you. Choose another one, or select **Use recommended here** in AI settings. Other pickers offer a button with the name of a model that works. |
| Card images | You choose again before you generate. Your saved choice stays. |
| Scene images | A chat that follows your default uses the app's image model instead. |
| Music | You choose another model, or follow the app's recommendation, before you create a song. |

If an activity has no model at all, its picker says **No model yet**. An administrator has to set one.

---

[Wiki home](README.md) · Source: [`src/features/aiSettings`](../src/features/aiSettings/), [`src/features/llmProfiles`](../src/features/llmProfiles/), [`src/shared/ai`](../src/shared/ai/)
