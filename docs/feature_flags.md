# Feature flags

A feature flag decides which accounts can use a feature while it is being released. Root grants flags to an access group, and each account belongs to one group. Every flag is temporary: when the feature is released to everybody, the flag and its code are deleted.

The HTTP contract is in the API repository, `docs/api_usage/platform.md`, section *Feature permissions*.

## Rules

- Only an explicit `true` grants a feature. A missing key, `null` and `false` are all off.
- A flag with a parent also needs the parent to be on.
- Root accounts skip every flag.
- The server checks a flag on each route, socket message and job. The client hides or blocks the same actions, so nobody starts something that will be refused.
- When permissions cannot be read, the features behind flags are off. The rest of the app keeps working.
- A flag never replaces sign-in, ownership, workspace, safety, consent, credit or quota rules. Those rules stay when the flag is removed.
- No environment variable turns a feature on or off in the client.
- A feature without a flag never waits for the permission read.

## How the client reads them

`FeatureFlagProvider` reads `GET /user/me/features` after sign-in and listens to `GET /user/me/features/events`.

- An event, a refused request, a return of focus or an expired answer makes the client read again. The features behind flags are off until the new answer arrives.
- The answer says how long it is valid, at most 900 seconds.
- An answer for another account is ignored.
- A chat socket closed with code `4453` was refused by a permission. The client reads the permissions again. It does not reconnect or renew the session.

If the server no longer knows a key that the client expects, or its parents changed, the client treats it as `FEATURE_FLAG_CATALOG_MISMATCH`. The affected pages then ask the person to update and offer a button to reload. This is what an old tab shows after a flag is removed.

## Active flags

| Key | Parent | Pages | Removal id |
|---|---|---|---|
| `communityCards` | None | `community`, `shared-card` | MFF-REMOVE-01 |
| `lorebooks` | None | `lorebook`, `gallery-lorebooks` | MFF-REMOVE-02 |
| `lorebookResources` | `lorebooks` | `gallery-resources` | MFF-REMOVE-03 |
| `voices` | None | `voice-studio` | MFF-REMOVE-04 |
| `calls` | `voices` | `calls` | MFF-REMOVE-05 |
| `novels` | None | `story`, `gallery-stories` | MFF-REMOVE-06 |
| `groupChats` | None | Group mode inside character chat | MFF-REMOVE-07 |
| `adventures` | None | `adventure`, `active-adventures`, `interaction` | MFF-REMOVE-08 |
| `appAssistant` | None | `assistant` | MFF-REMOVE-09 |

The catalog in the API repository, `src/services/feature_flags/catalog.json`, also gives each flag an owner and a review date. Passing the review date changes nothing by itself. Somebody has to decide whether to release the feature or set a new date.

## What each flag covers

`src/shared/featureFlags.ts` maps content types, model activities, background tasks and pages to their flag. Use it as the exact list.

| Key | Covers |
|---|---|
| `communityCards` | Public and group cards, publishing, sharing, importing, share links and shared-card previews |
| `lorebooks` | Lorebooks, entries, attachments, activation, the lorebook assistant, and lorebook context in other features |
| `lorebookResources` | Resources, PDF import, and lorebook extraction with its tasks |
| `voices` | Narration, previews, voice choice, Voice Studio and their tasks |
| `calls` | The Calls page, call history and transcripts, call consent, starting and resuming a call, and every voice turn. Replaying a saved call reply in the chat needs only `voices` |
| `novels` | Story Studio, its library, imports, exports, generation, and the novel assistant |
| `groupChats` | Creating and using group chats, including existing ones |
| `adventures` | Templates, sessions, play, and every generic action on an adventure: media, copy, assistant |
| `appAssistant` | The app assistant. The card, lorebook and novel assistants do not depend on it |

An action can need more than one flag. Using an adventure or a lorebook as a source in Story Studio needs `novels` and the flag of that source.

These actions never need `communityCards`:

- Revoking a share link and unpublishing a card. The owner can always withdraw what they shared.
- Duplicating a card of one's own.
- Downloading the image or song of a card that is public or shared.

## Adding a flag

1. Name the new behavior and the existing behavior it must not restrict.
2. Add the key to the catalog in the API with its parents, owner, review date and removal id. Never reuse a key.
3. Check it on the server at every route, socket message, job and generic action that reaches the feature.
4. Run `node scripts/sync-feature-flags.mjs` to regenerate `src/shared/featureFlagCatalog.ts`.
5. Map its content types, activities, tasks and pages in `src/shared/featureFlags.ts`.
6. Add it to the two tables above with its removal id.
7. Test that it is off by default and that features without a flag still work.

A new flag must cover only new behavior. Never put a feature that is already released behind a flag again.

## Removing a flag

Releasing a feature means deleting the code of its flag. A check that always returns true does not count.

Remove a parent before its child, or together with it: `lorebooks` before `lorebookResources`, and `voices` before `calls`. When only the parent is removed, delete it from the child's `requires` and keep the child's own flag.

1. Make the feature take its normal path in both repositories, without the flag.
2. Let queued and retryable work finish, so that no job still needs the key.
3. Delete the checks in routes, services, sockets and jobs, and the filters in lists, totals and pickers.
4. Delete the client checks, the blocked views, the messages, and the tests and stories of the off state.
5. Delete the catalog entry, regenerate `src/shared/featureFlagCatalog.ts`, and remove the key from `featureFlags.ts` and from this document.
6. Release the server and the client together. Then delete the stored grants of the key.

### Proof

- An account without the grant can use the feature.
- The feature works when the permission service fails.
- No request, query or list of the feature reads the key.
- The other flags still deny accounts without a grant.
- The key no longer appears in code.

If something fails after the release, fix it with a new build. Do not bring the flag back.

## Checks

`pnpm check:feature-flags` compares the client with the catalog of the API. It needs a checkout of the API repository. Set `MFF_BACKEND_ROOT` to its path. The command fails when:

- `src/shared/featureFlagCatalog.ts` differs from the catalog;
- a key or its removal id is missing from this document;
- a flag has no owner or review date;
- `workspaces` is in the catalog, because workspaces are released to everybody;
- client code or `.env.example` uses a retired environment variable.

The client tests are:

- `src/shared/featureFlags.test.ts`
- `src/infrastructure/api/__tests__/featureFlagContract.test.ts`
- `src/infrastructure/api/__tests__/featureFlags.integration.test.ts`
- `src/app/providers/FeatureFlagProvider.test.tsx`
