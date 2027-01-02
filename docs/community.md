# Sharing and Community

You can keep a card private, give it to chosen people through a link, or publish it in Community, the gallery of public cards. Others can import a copy into their own Library.

| | |
|---|---|
| **Open it** | Sidebar → **Community**, or `#/community`. To share, use the share button of a card in the [Library](library.md) |
| **Who can use it** | Accounts with the **Community card sharing** permission. See [Feature availability](FEATURE_STATUS.md). Every signed-in account can download a card as PNG. |
| **Related** | [Cards](cards.md), [Library and collections](library.md), [Account and profile](account.md) |

## Share a card

A new card is private. You can share every type of card: characters, personas, worlds, items and adventures. Adventures also need the **Adventures** permission.

1. Open the [Library](library.md) and find the card.
2. In a grid, click the share button of the card. With a mouse, it appears when you point at the card. In the **List** layout, open the card's menu. A right click on the card, or holding a finger on it, also shows these options.
3. Choose an option.

| Option | What it does | Who can see the card |
|---|---|---|
| **Copy unlisted link** | Copies a link to a page with the card. The link alone does not list the card in Community | People who have the link and [can open it](#who-can-open-a-shared-card) |
| **Share as public** | Lists the card in Community | Every account that [can open Community](#who-can-open-a-shared-card) |
| **Remove from public** | Takes the card out of Community. It replaces **Share as public** on a public card | Only people who have its unlisted link, if it has one |
| **Download PNG** | Saves a picture of the card on your device | Only you, until you send the file |

The PNG is a picture to keep or show. It can't be imported as a card.

Without the Community card sharing permission, or in an archived workspace, the share button only offers **Download PNG**.

## Who can open a shared card

An unlisted link and a public listing are separate. A card can have one, both or neither.

| Viewer | Unlisted link | Community |
|---|---|---|
| Not signed in | Sees an invitation to sign in, not the card | Sees an invitation to sign in, not the gallery |
| Signed in, without the Community card sharing permission | Sees **This feature is not available for your account.** | Sees the same message |
| Signed in, with the permission | Opens the card and can import a copy | Browses the public cards and can import copies |

To open an adventure card, the viewer also needs the Adventures permission. A visitor who signs in with a password from the invitation continues to the same address. After signing in with Google, Home opens.

Anyone who receives an unlisted link can pass it on. Share a card only when you are happy for those people to see it and copy it.

### What other people see

- The published card. Changes that you keep in a [draft](cards.md) stay private until you publish them.
- Its name, type, image, description and theme song, its trigger words and some of its details.
- The name of its creator. On a card you made, that is your display name, or your username if you have not set one. Change it in [your profile](account.md). A card you imported shows its original creator.

The private versions and notes of [Chara Studio](chara_studio.md) are not shared.

A person who imports the card gets their own copy, which they can open and edit in their Library.

## Browse Community

The page opens with a shelf for each type: **Characters**, **Personas**, **Worlds**, **Items** and, with the Adventures permission, **Adventures**. A shelf shows up to 10 cards. Choose a type at the top, or **View all** on a shelf, to see every public card of that type.

Inside a type you can:

- search by name or trigger word. Adventures are searched by scene, world or trigger word
- click a trigger word on a card to search for it
- change the layout: **Large grid**, **Compact grid** or **List**
- load more by scrolling or with **Load more cards**. Each step brings 24

**All types** goes back to the shelves.

Click a card to see its preview without importing it. If it has a theme song, you can play it or download it from the card. A right click on the card also lets you add the song to the playlist.

If nobody has published a card of a type, or the search finds nothing, the page says so.

## Import a copy

Importing makes a separate copy in your Library. Edits to your copy do not change the original card.

1. Open the workspace where you want the copy. It can't be an archived one.
2. Choose **Import** on the card, in its preview or on its shared page.

| Where you import | Where the copy goes |
|---|---|
| Community or a shared card page | The Library of the open workspace, in no collection |
| Library → **New** → **Import card** | The open workspace, and the open collection if there is one |

A card you imported before is marked **Already in your library**. You can then:

- choose **Open existing** in the preview or on the shared page to go to your copy. If it is in another of your workspaces, Reverie switches to it
- choose **Import a copy** to make another one. Reverie asks you to confirm

## The shared card page

An unlisted link opens a page for that one card. It shows the card, its type, its creator and the **Unlisted link** badge. If the card is also in Community, it shows **Public** too.

The page has **Copy link** and **Import**. Click the card to see its preview.

If the card can't be opened, the page says **Shared card unavailable** and offers **Retry** or **Community**.

## Stop sharing

Go to the account menu → **Your profile** → **Shared cards**, or `#/profile?tab=sharing`. The page lists the cards shared from the open workspace. Switch workspace to see the others.

| List | Actions |
|---|---|
| **Public** | **Remove public** takes the card out of Community |
| **Unlisted links** | **Copy link** copies the link again. **Revoke** turns it off |

- **Remove public** and **Revoke** act at once, without asking you to confirm.
- Each list shows up to 24 cards. **Refresh** reads them again.
- You can also take a card out of Community with **Remove from public** on its share button.
- The two are independent. To stop sharing a card that is public and has a link, do both: remove it from public and revoke the link.
- Copies that other people imported are separate cards in their own Libraries.

---

[Wiki home](README.md) · Source: [`src/features/gallery`](../src/features/gallery/), [`src/features/profile`](../src/features/profile/)
