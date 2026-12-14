# Reverie home

The same `#/` route serves public reading, an empty workspace and the signed-in dashboard. [AppRouter](../../../app/router/AppRouter.tsx) chooses the guest page directly and loads the private dashboard on demand. The [local verification record](../../../../docs/landing_refactor/12_local_verification.md) describes the checks behind this split.

## Public reading

[GuestLandingPage](GuestLandingPage.tsx) provides the only header on the guest home. Signed-in pages and other routes keep their usual navigation. Header jumps focus a heading within the main scrolling element and respect reduced motion. On short screens the header scrolls away to leave space for content.

- [LandingHero](LandingHero.tsx) and [HeroPreviewCard](HeroPreviewCard.tsx) show the introduction and the beginning of Lyra’s exchange. The reading action opens [SampleReader](SampleReader.tsx).
- [ShowcaseWorlds](ShowcaseWorlds.tsx) lists the six scripts. To add a scene, supply a stable ID and place in [landingContent](landingContent.ts), full and thumbnail illustrations in the [marketing index](../../../assets/marketing/index.ts), and the complete `landing.showcase.worlds.<id>` entry in both [English](../../../app/i18n/locales/en.ts) and [Spanish](../../../app/i18n/locales/es.ts). Each entry needs genre, hook, setting, opening, reply, action, answer and ending. An incomplete entry is unavailable in that language.
- The last opened scene is local UI state. Reading never creates an account, imports a character or sends a turn. Leave the illustration secondary to the text. The player and AI character have visible labels.
- [HowItWorksSection](HowItWorksSection.tsx) explains the two roles. [FeatureGallery](FeatureGallery.tsx) connects the creative tools to the same inn and key. The FAQ and [LandingFooter](LandingFooter.tsx) explain usage, storage and recovery. [ClosingCTA](ClosingCTA.tsx) offers ordinary registration.
- The reader’s separate invitation is the only guest action that calls [rememberGuestIntent](../guestIntent.ts). The account dialog suspends the scene. Cancelling returns to the invitation and drops the intent. A direct sign-in from the header has no editor destination.

The public name is Reverie. The [entry check](../../legal/previewAccess.ts) applies before using the app. Local acknowledgement is independent from account and voice attestations. Never use a script ID as a saved card ID.

## Authenticated home

[LandingPage](LandingPage.tsx) waits for the active workspace read before deciding it is empty. A pending account prompt or an unresolved grant delays a remembered invitation. Failed, unavailable and archived workspaces have their own explanations.

[EmptyHome](EmptyHome.tsx) offers [AccessMenu](AccessMenu.tsx) for direct creation plus [FirstChatSetup](FirstChatSetup.tsx) for an optional chat. A workspace with cards and no chats can reopen that guide from [CreateBand](CreateBand.tsx). Keep the modal outside the empty/populated branch. Saving the first card changes the branch while the person is still selecting the second role.

The guide completes the character catalogue, checks valid saved personas and AI characters and offers editable examples for missing roles. The scoped client saves one requested card per action. A returned card is checked against the role and workspace. The confirmation opens a local draft through [DataProvider](../../../app/providers/DataProvider.tsx). The shared [chat composer](../../interaction/components/ChatComposer.tsx) handles the actual send. No assistant or provider runs during setup.

## Returning dashboard

[useDashboardModel](../hooks/useDashboardModel.ts) derives the visible shelves and sessions under the current grants. The greeting and search lead to the session carousel or featured adventure, creation shortcuts, active work, the adventure section, cast and library shelves. Search replaces the shelves with grouped matches. The existing scene, resume, search and library mapping modules stay responsible for their respective views.

## Checks

Run `pnpm exec vitest run src/features/landing src/app/router`, `pnpm typecheck:stories` and `pnpm build`. Review the guest and signed-in paths separately. Storybook includes the sample reader, an empty workspace, a missing character and a ready pair. These stories never write to a real workspace.
