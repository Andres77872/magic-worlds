# Feature availability

Which features an account can use, and what a person sees when a feature is not available.

Some features are open to every signed-in account. The others need one of nine permissions. Permissions belong to an access group. A root account, which is an administrator of the app, assigns each account to a group in [Administration](administration.md). Root accounts can use every feature.

## Features that need a permission

| Feature | Permission | Also needs | What it opens |
|---|---|---|---|
| [Sharing and Community](community.md) | Community card sharing | | The Community page, shared card pages, unlisted links, public cards and importing a card |
| [Lorebooks](lorebooks.md) | Lorebooks | | The Lorebooks page and its studio, session memory, the lore of a reply, and lorebook entries in chats, adventures and novels |
| [Lorebook resources](resources.md) | Lorebook resources | Lorebooks | The Resources page and the resources of a lorebook |
| [Voices and narration](voices.md) | Voices | | Voice Studio, narration of replies, and the voice of a character or a narrator |
| [Voice calls](calls.md) | Voice calls | Voices | The Calls page, every call button and the call history |
| [Story Studio](novel.md) | Story Studio | | The Novels page, the editor, its assistant, and import and export |
| [Group chats](chats.md) | Group chats | | Starting a chat with several characters and opening the ones that exist |
| [Adventures](adventures.md) | Adventures | | Adventure cards and their creator, the Adventures page and play |
| [General assistant](assistants.md) and [connected apps](mcp.md) | App assistant | | The General assistant, **Ask the assistant**, and the access of connected apps |

A permission that also needs another one works only when the account has both.

## Features open to every signed-in account

| Area | Features |
|---|---|
| Library | [Workspaces](workspaces.md), [Library and collections](library.md), and [cards](cards.md) for characters, personas, worlds and items |
| Play | [One-to-one chats](chats.md) and [scene images](chat_images.md) |
| Create | [Chara Studio](chara_studio.md), and [images and theme songs](media.md) |
| AI | The copilot of the [card editors](assistants.md), and [AI settings](ai_settings.md). Each activity appears when the account can use its feature |
| Account | [Profile](account.md), [credits and limits](credits.md), and [tasks and notifications](tasks_and_notifications.md) |

[Administration](administration.md) is for root accounts only.

## When a feature is not available

- Its entry does not appear in the sidebar, and its buttons and filters do not appear in other pages.
- Its address shows a message instead of the page.

| Message | Meaning |
|---|---|
| **Sign in to use this feature.** | Nobody is signed in |
| **Checking feature access…** | The app is reading the permissions of the account |
| **This feature is not available for your account.** | The group of the account does not include the permission |
| **Feature access is temporarily unavailable. Please try again.** | The permissions could not be read. Features that need no permission keep working |
| **Update the app to continue with this feature.** | The open page is out of date. Choose **Reload app** |

Signed-out visitors can read the public home, the in-app Docs and the legal pages. They can also open the editors of characters, worlds and items, and must sign in to save. The other pages ask them to sign in.

---

[Wiki home](README.md) · Source: [`src/shared`](../src/shared/)
