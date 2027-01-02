# Account and profile

An account keeps your cards, chats and writing so that you can return to them. The profile page is where you manage your name, email addresses, password and data.

| | |
|---|---|
| **Open it** | Account menu → **Your profile**, or `#/profile` |
| **Who can use it** | Anyone aged 18 or over can create an account. The profile page is for every signed-in account. |
| **Related** | [Credits and limits](credits.md), [Workspaces](workspaces.md), [Sharing and Community](community.md), [Safety and legal](safety.md) |

## Create an account

Select **Create account** at the end of the public home, in the sidebar or on a page that asks you to sign in. The same dialog has **Sign in** and **Create account** at the top, so you can change from one to the other. There are two ways:

- **Continue with Google**. When you return from Google, the app may ask you to confirm your age and accept the terms.
- A username and a password.

The form for the second way asks for:

1. **Username**. It identifies your account and never changes. If somebody already uses it, the form says so.
2. **Password** and **Confirm password**. The eye button shows what you typed.
3. Two boxes: **I am 18 or older** and **I agree to the Terms of Service**. Both are required.

Once the account is created, you are signed in.

The form does not ask for an email. It says that you can add and verify one later in your profile, and that you need it to reset your password by email. It also says that accounts and saved work may be deleted without notice during the preview, so keep a copy of anything important.

## Sign in

Select **Sign in** and use one of these:

- **Username or verified email**, with your password.
- **Continue with Google**.

If this browser has not confirmed your age, the dialog asks for **I am 18 or older** before either way, Google included.

| Situation | What you see |
|---|---|
| The browser blocks site storage | A message asks you to allow it. You cannot sign in or create an account without it |
| Google sign-in does not finish | A page explains why and offers **Back to sign in** |
| The email of the Google account already belongs to an account here | The page asks you to sign in with your existing method |
| The session ends by itself | The sign-in dialog opens with **Session expired, please log in again** |

## Reset a forgotten password

You need a verified email on the account.

1. In the sign-in dialog, select **Forgot your password?**
2. Enter your username or email and select **Send reset link**. The app answers that it received the request. If the account has a verified email, the message arrives there.
3. Open the link in the message. It works once and expires after one hour.
4. Write the new password twice and select **Reset password**.
5. Sign in with the new password.

If the link is invalid or has expired, the page says so and offers **Request a new link**. If the new password is too weak, the page asks for a longer, less common one.

## Your profile

The top of the page shows:

- Your avatar. If more than one emblem is available, small buttons under it switch between them.
- Your display name, with a pencil to edit it.
- Your username, the type of account and your user ID, with a button to copy the ID.
- How many characters, worlds and items you have, and how many adventures if your account has access to them.
- **Log out**.

### Change your display name

The display name appears in the app and publicly on the cards you share. Select the pencil, write up to 50 characters and select **Save**. Leave it empty to use your username.

### The tabs

Each tab has its own address.

| Tab | What it holds |
|---|---|
| **Promotions** | Promotions for your verified emails, and **Redeem a code**. See [Credits and limits](credits.md) |
| **Usage** | What you used today against your daily limits, and your activity this month. See [Credits and limits](credits.md) |
| **Shared cards** | The cards you share from the selected workspace. Needs the **Community card sharing** permission. See [Sharing and Community](community.md) |
| **Archived** | Your archived workspaces, to open, restore or delete. See [Workspaces](workspaces.md) |
| **Account** | Your email addresses |
| **Security** | Your password and the deletion of all your data |

**Shared cards** has two lists of up to 24 cards each. **Public** shows the cards in the Community gallery, with **Remove public**. **Unlisted links** shows the cards that have a link, with **Copy link** and **Revoke**. A public card with a link appears in both lists.

## Email addresses

An email is optional. You can create and chat without one. Once it is verified, you can:

- sign in with it in place of the username
- reset your password if you forget it
- claim promotions sent to that address

To add one, open the **Account** tab, write the address and select **Add email**. The app sends an activation link to it. Open the link, then check the address in this tab.

Each address in the list is **Pending** or **Verified**, and one can be **Primary**.

| Action | When it is available |
|---|---|
| **Resend link** | The address is pending |
| **Make primary** | The address is verified and is not the primary one |
| **Remove** | Always. It acts at once, without asking |

The page can ask you to sign in again before one of these changes. After too many requests in a short time, it asks you to wait.

## Change your password

Open the **Security** tab, write your current password and the new one twice, and select **Change password**. Your current session stays open. Your other sessions are signed out.

If the current password is wrong or the new one is not strong enough, the message appears under that field. After too many attempts, the app asks you to wait.

## Delete all your data

**Delete all my data**, in the **Danger zone** of the **Security** tab, empties your account. It does not close it.

| Removed | Kept |
|---|---|
| Saved creations | Your account |
| Conversations | Your usage ledger, the record of what you have used |
| Custom model settings | Legal records |
| Generated media | |

1. Select **Delete all data**.
2. Read the dialog and type your username, or copy it from there and paste it.
3. Select **Delete all**.

**This cannot be undone.** Saved content is removed first. Generated files are deleted in the background, and deletions that fail are retried. Records of past AI requests are kept, but the inputs and results stored in them are erased. The tab shows how many cleanup operations remain and says when the cleanup is complete.

For a request about your data that the app does not cover, write to the address on the [Contact page](safety.md#report-a-problem).

## Log out

Use **Log out** at the top of your profile, or the last entry of the account menu. The app asks for confirmation, because unsaved changes in open forms may be lost. It ends the session on this device.

---

[Wiki home](README.md) · Source: [`src/features/profile`](../src/features/profile/), [`src/features/auth`](../src/features/auth/)
