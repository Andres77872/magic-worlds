# Feature availability

Every product feature below is implemented. What an account can use depends on its access group. What a server can offer also depends on its configuration and providers.

## Gate rules

The client reads `GET /user/me/features` and refreshes the answer when the server says it changed.

- Only an explicit `true` grant enables a feature. Missing, null and unknown keys are off.
- A feature that needs another one is off while its parent is off.
- Root accounts pass every gate. Signed-out visitors pass none.
- While the answer is loading, expired, unavailable or from another catalog version, access is denied.
- The default group grants the nine features. A new group starts with none.

A feature that is off disappears from the navigation. Its direct route shows [FeatureAccessGate](../src/features/errorPages/components/FeatureAccessGate.tsx) with the reason. Unknown routes show Not Found. The API checks every request again on its side.

| Feature | Key | Needs | Covers | Reference |
|---|---|---|---|---|
| Community | `communityCards` | | Sharing, the community gallery and shared card routes | |
| Lorebooks | `lorebooks` | | Books, entries, attachments, activation and their assistant | [Lorebooks](lorebooks.md) |
| Lorebook resources | `lorebookResources` | `lorebooks` | Text, PDF and URL resources, and metadata extraction | [Lorebooks](lorebooks.md) |
| Voices | `voices` | | Voice catalog, Voice Studio and narration | [Voice](voice.md) |
| Calls | `calls` | `voices` | One-to-one voice calls, the Calls page, call history and transcripts | [Voice](voice.md) |
| Story Studio | `novels` | | Scene editor, generation, Codex, assistant, import and export | [Story Studio](novel.md) |
| Group chats | `groupChats` | | Conversations with several characters | [Chatroom](chatroom_reading.md) |
| Adventures | `adventures` | | Adventure creator, gallery and sessions | |
| App assistant | `appAssistant` | | The general assistant and the permissions of connected apps | [Assistants](assistants.md), [MCP](mcp.md) |

Code: [catalog](../src/shared/featureFlagCatalog.ts), [evaluation](../src/shared/featureFlags.ts), [provider](../src/app/providers/FeatureFlagProvider.tsx), [wire contract](../src/infrastructure/api/featureFlagContract.ts). To add or remove a key, follow [feature flags](feature_flags.md).

## Without a feature key

| Area | Who can use it | Reference |
|---|---|---|
| Workspaces | Every signed-in account. The default workspace cannot be archived or deleted. | [Workspaces](workspaces.md) |
| Characters, worlds, items and one-to-one chat | Every signed-in account | [Cards](cards.md) |
| Chara Studio | Every signed-in account, with any image model. References and edits need a model that accepts them. | [Chara Studio](chara_studio.md) |
| AI settings | Every signed-in account. Each control follows the feature it belongs to. | [Models and voices](models_and_voices.md) |
| Card assistant | Every signed-in account, when the server serves the `card` kind | [Assistants](assistants.md) |
| Credits | Every signed-in account. There is no payment integration. | [Credits](credits.md) |
| Card PNG export | Every signed-in account. Adventure templates need `adventures`. | |
| Root consoles | Root accounts | |
| Maintenance page | A build made with `VITE_MAINTENANCE_MODE=true`. It is not a runtime switch. | [README](../README.md#maintenance-page) |
