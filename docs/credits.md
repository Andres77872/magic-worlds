# Credits and limits

Credits measure the AI work that the app pays for. Limits say how much of each activity you can do in a day.

| | |
|---|---|
| **Open it** | Account menu → **Your profile** → **Usage** or **Promotions**, or `#/profile?tab=usage` and `#/profile?tab=promotions` |
| **Who can use it** | Every signed-in account. |
| **Related** | [AI settings](ai_settings.md), [Account and profile](account.md), [Voices and narration](voices.md), [Voice calls](calls.md) |

## Where credits come from

| Source | How you get it | When it is used |
|---|---|---|
| Included credits | Every account has the same amount. It renews by itself. | First, without asking which source to use. |
| Promotional credits | You redeem a code or claim a promotion sent by email. | Only after you agree, for one request or one call. |
| Test credits | An administrator grants them. | Only after you agree, for one request or one call. |

Included credits have two limits: one for each day and one for each 30-day cycle. What you can use is the smaller of the two amounts that are left. The day starts at midnight UTC. The cycle has its own renewal date.

Credits, limits and activity belong to your account, not to a workspace. A model that runs on your own provider key uses no credits. Your provider can bill you for it.

## See your limits and activity

The **Usage** tab shows your activity this month, with one row for each measured activity: **Creation and assistants**, **Chat**, **Scenes**, **Card portraits**, **Resource extraction**, **Theme songs**, **Narration**, **Voice previews** and **Calls**.

Each row shows:

- What you used today and your daily limit. Narration also counts characters. Calls count seconds of audio instead of requests.
- How many requests are in progress and how many can run at the same time.
- Your total for the month.

A chat reply, its scene image and its narration count in separate rows.

**Your provider key (BYOK)**, below the list, counts the requests made on your own key, today and this month. BYOK means "bring your own key".

You see your use as limits and activity. The app does not show a credit balance or the price of an action.

Other screens also show what is left or what you used:

| Screen | What it shows |
|---|---|
| Voice Studio, in **Saved voices** | **Today**: previews, narration characters and call time left. |
| A chat where you use narration | Narration characters left today. |
| The setup of a call | Audio time available for this call and left today. |
| [AI settings](ai_settings.md), in **Keys and usage** | Model requests today and this month, by who provides the key. |

## What the app tells you before an action

| Situation | What the app does |
|---|---|
| The action fits your included credits | It starts. Some requests first open **Confirm request**, where you select **Continue**. |
| The action needs more than your included credits | If you have other credits, the app opens **Confirm additional access**. Select **Use promotion** or **Use test access** to continue, or **Cancel** to stop. Your answer applies only to that request. |
| An image or a song needs more than your included credits | A line says it before you start: **You'll need to confirm this request before generation.** |
| An image runs on your own key | A line says that the request uses your key and counts toward your daily limit. |
| The option is unavailable | The app says so before you start. Choose another model or option. |
| Something changed while you decided | The app asks you to check the selected model and try again. |

Three features have their own rule:

| Feature | Rule |
|---|---|
| Voice calls | If you have additional credits, **When this call reaches its time limit** lets you choose **End the call** or an extension. The choice applies only to that call. |
| Automatic narration | It uses only included credits. Turn it on in the chat and fill in **Automatic narration · limit per turn**. Without that limit, or without included credits left, the app skips the narration and tells you. You can still play the reply yourself. Set the limit again each time you open the chat or turn the switch on, and when another day starts. |
| Automatic scene images | They use only included credits. If those do not cover the image, the reply arrives without it. See [Scene images](chat_images.md). |

## What uses no credits

- Opening a chat. Nothing is sent until you send a message.
- Voice samples marked **Free: voice sample**.
- Requests on your own provider key.
- Playing audio that already exists. When the app asks you to confirm a narration, it counts only the new characters.

Some generated voice previews are free each day. Before the first one that is not free, the app asks **Generate a new preview?** Your answer holds for the rest of the browser session, unless a preview that was shown as free is not. All generated previews count toward your daily preview limit.

## When you reach a limit

Each activity has its own daily limit. Reaching it stops only that activity. All activities share the included credits.

| What happened | What you see and do |
|---|---|
| You reached the daily limit of an activity | **You reached the daily limit for this activity.** Wait for the next day. |
| The request is larger than what is left today | The app asks you to try again after midnight UTC. |
| The request is larger than what is left in the 30-day cycle | The app asks you to try again in the next cycle. |
| You reached the daily limit of requests on your own key | The request is not sent. The limit resets at midnight UTC. |
| Too many requests of the same type are running | **Wait for another task of this type to finish.** |
| Voice previews reached their daily limit | **Daily preview limit reached. Previews reset tomorrow.** |
| Narration reached its daily limit | **Daily voice limit reached. Narration resumes tomorrow.** |
| A narration is longer than what you have left | **Choose what to narrate** lets you pick complete parts that fit. |
| A call reached its time limit | The call ends, unless you chose an extension in its setup. |
| Requests are paused | **New requests are paused. You can still review previous activity.** |

Your own key does not remove the daily limits. Additional credits let a request continue when the included credits are not enough. They do not raise the daily limit of an activity.

## Redeem a code

1. Open your profile and select **Promotions**.
2. Select **Redeem a code**.
3. Paste the code exactly as you received it.
4. Select **Redeem**.

The app confirms with **Code redeemed**. If the code cannot be used, it says **Could not redeem that code.** Each code works once.

## Claim a promotion sent by email

An email promotion belongs to an email address. To claim it, that address must be verified in your account. See [Account and profile](account.md).

- **Email promotions** appears at the top of **Promotions** when one is waiting. Select **Claim promotions** to claim all of them.
- If you open the link in the email, the app claims them for you. If you are signed out, it asks you to sign in first.
- The [Notifications](tasks_and_notifications.md) page also tells you when a promotion is available or active.

---

[Wiki home](README.md) · Source: [`src/features/credits`](../src/features/credits/), [`src/features/profile`](../src/features/profile/)
