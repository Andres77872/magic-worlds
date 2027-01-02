# Onboarding

This page covers what a new account sees between signup and its first chat. The guest pages and the signed-in home are described in the [Reverie home notes](../src/features/landing/components/README.md).

## Signup

- Signup asks for a username and a password, or uses Google. It has no email field.
- **Email stays optional.** No step to add or verify an email blocks signup, the setup guide, chat or the included credits.
- The form says that an email can be added and verified later in Profile, and that a verified email is what lets a person reset a forgotten password by email.
- The form also says that accounts and saved work may be deleted without notice during the preview.
- Credit offers sent to an email address need that address to be verified. They add to the [included credits](credits.md) and never replace them.

## First chat guide

[FirstChatSetup.tsx](../src/features/landing/components/FirstChatSetup.tsx) is an optional dialog on the empty home. A workspace that has cards and no chats can also open it from the creation band.

1. The guide reads the character cards again when it opens, so a card saved in another tab or by a connected app is included.
2. For each role, persona first and AI character second, it offers the existing cards. When a role has no card, it shows a short form with name, race and description, all required. A button fills the form with an example that can be edited.
3. Each save creates one card. The guide checks the role and the workspace of the returned card before using it.
4. The last step opens the chat as a local draft. Nothing is sent until the person sends the first message.

No assistant, model or image provider runs during the setup, so it costs no credits. An archived or unavailable workspace cannot use the guide.

The guide derives the next step from the cards that exist. Closing it loses only the text typed in an unsaved form.

## Not built

These three parts of the original onboarding proposal do not exist. Nobody has rejected them.

| Proposal | Scope |
| --- | --- |
| Guide progress saved on the server | Resume the guide in the workspace where it started, on any device |
| Optional interest survey | After the first reply and in Profile, ask which features the person wants to try. Up to three choices with one first choice. "Not sure yet" and "Skip" are stored as different answers. The answers never change access or credits |
| Private totals for the owner | Counts of accounts that were offered, answered, were not sure and skipped, and how many people finish each step of the guide |

Open questions:

- Is the survey still wanted?
- Where does it appear, and does it appear for accounts that already have chats?
- How long are answers that identify an account kept?
