# Feature availability and implementation

<a id="feature-status"></a>

**Access and credits updated 2026-12-17 UTC.** Availability depends on the deployed build, account grants, server settings and provider readiness. See the [development audit](credits/08-auditoria.md) for the tested environment.

<a id="status-rules"></a>
<a id="product-rollout-register"></a>

## Gate rules

The API resolves each account’s access group. The web reads `GET /user/me/features` and refreshes the snapshot on invalidation.

- Only an explicit `true` grant enables a flag. Missing, null and unknown keys are off, and an enabled child also needs its parent: calls need voices, lorebook resources need lorebooks.
- Root accounts bypass every rollout flag. Signed-out visitors evaluate every flag as off.
- A loading, expired, unavailable or catalog-mismatched permission snapshot denies access instead of falling back to on.
- The default group grants the nine web flags. New custom groups start without grants. Root manages the group independently of credits.
- Signed-in users can manage workspaces without a feature grant. The default workspace is protected. Other workspaces can be archived, restored or permanently deleted.

Disabled page features are hidden from navigation. Direct routes render [FeatureAccessGate](../src/features/errorPages/components/FeatureAccessGate.tsx) through [AppRouter](../src/app/router/AppRouter.tsx), with sign-in, loading, denied, unavailable or reload-required guidance as appropriate. Unknown routes still render Not Found. Implemented features retain their foundation when a plan does not grant them; release acceptance remains separate. Route documentation reconciled 2026-10-31.

| Feature | Permission key | Default group / new groups | Implemented foundation | Remaining boundary |
|---|---|---|---|---|
| Community | `communityCards` | Granted / off | Sharing, community and shared-card routes | Ownership, revocation, shared media and import acceptance |
| Lorebooks | `lorebooks` | Granted / off | Authoring, entries, attachments, activation, assistant | Prompt/trace, scope, lifecycle and rollout acceptance; [reference](lorebook/README.md) |
| Lorebook resources | `lorebookResources` | Granted / off; requires `lorebooks` | Text resources, PDF and URL-to-Markdown import, metadata extraction | Extraction also needs BFF `LOREBOOK_EXTRACTION_ENABLED` (default off) and LLM profile transport; runtime/profile, retry, archive and deletion acceptance |
| Voices / narration / root voice admin | `voices` | Granted / off | Catalog, recipes, narration and administration | Server provider, moderation, quota and runtime gates also apply |
| Calls | `calls` | Granted / off; requires `voices` | Calls page, session controller, transport, and 1:1 chat replay/transcript linkage for completed call turns | Server voice mode, provider/STT readiness, consent, quotas, partial barge-in audio retention, and real-device acceptance |
| Novel / Story Studio | `novels` | Granted / off | Scene editor, organization history, inline generation, Codex, story-aware novel assistant, import/export | Remaining D2–D6 work and release gates; [status](novel_refactor/14_status_and_roadmap.md). The Codex hides lorebook-entry refs while lorebooks are off and adventure-template refs while adventures are off; stored refs are not altered, and enabled hidden refs still reach server-side generation context |
| Group conversations | `groupChats` | Granted / off | Group behavior in the existing chatroom | The chatroom and 1:1 chat remain available independently |
| Adventures | `adventures` | Granted / off | Creator, gallery, sessions and interaction | Stored-history, stream/media and matching-deployment acceptance |
| App assistant | `appAssistant` | Granted / off | General assistant and per-workspace MCP permissions. Collection tools and delegated approval require explicit sharing. | The [assistant](app_assistant/README.md) requires the app kind and a configured model. [Connected apps](../../../PycharmProjects/magic-worlds-api/docs/api_usage/mcp.md) also require delegated access and the relevant tools. |

Evidence: [flag tests](../src/shared/featureFlags.test.ts), [flag provider](../src/app/providers/FeatureFlagProvider.tsx), [wire contract](../src/infrastructure/api/featureFlagContract.ts), [API client](../src/infrastructure/api/index.ts), [voice availability](../src/features/interaction/hooks/useVoiceAvailability.ts), and the BFF [plan feature permissions contract](../../../PycharmProjects/magic-worlds-api/docs/api_usage/platform.md).

<a id="other-gates-and-ungated-foundations"></a>

## Independent foundations and server gates

| Area | Availability contract | Current disposition |
|---|---|---|
| Account credits | Authenticated account, current policy and available capacity | [One ledger](credits/07-estado.md) tracks included credits, promotions and test lots. No checkout or real top-up is exposed. |
| Card/story text streaming | Caller-selected transport | No frontend switch. Card and story generation stream when the caller passes `onEvent` and use the synchronous endpoint otherwise; chat and assistant streams are separate |
| LLM profiles | Configured catalog, activity assignments and selected profiles | Functional foundation present. Since 2026-10-18/19 a BYOK key travels in a separate `request_credentials` field that api.magic_llm drops before admission and snapshots (BFF `7f7eac7`, api.magic_llm `be1ab64`), and the in-app copy now promises only tab-memory storage (SPA `692e56bb`). End-to-end custody acceptance (F04) is still open; [actual transport](llm_profiles/16_current_status_and_roadmap.md). Signed-in users manage text, image, music and voice choices in AI settings (`#/ai-settings`). Per-feature controls follow the owning feature permission |
| Assistants | BFF `ASSISTANTS_ENABLED` lists the served kinds: `card`, `lorebook`, `app`, `novel` | The card assistant has no feature flag. The lorebook, app and novel assistants also need their owners' feature flags (`lorebooks`, `appAssistant`, `novels`) |
| Character/world/item creation and 1:1 chat | No corresponding feature flag | Authentication, scoped workspace, API and generation configuration remain prerequisites |
| Root consoles | Root access | Accounts, group assignments, usage, grants, period resets and receipt corrections |
| Image generation | Chara Studio has no separate feature grant. Operations depend on model capabilities and pricing. | Editing, visual sheets and references in character chats are implemented. Automatic matching requires a compatible chat workflow. [Docs review](201226_auditoria_docs_reverie/README.md) |
| PNG export | No dedicated product flag; browser runtime required | Implemented; private image fidelity and deployed rendering acceptance open. The client blocks export for card types whose feature flag is off (adventure-template export needs `adventures`); the BFF route has no content-type gate |
| Moderation | Existing server speech gate; optional/required mode is separate from health | Native multimodal checks and `moderation_enabled` profile fields remain planned; [accepted scope](moderation/README.md) |
| Fish Audio | Server Fish key, account readiness and the voices/calls group grants | M0–M7 implemented; contract in the BFF [Fish Audio guide](../../../PycharmProjects/magic-worlds-api/docs/fish_audio.md). R1–R4 release acceptance is open in [V-14](voice_refactor/00_current_status_and_roadmap.md) |
| Maintenance page | Exact `VITE_MAINTENANCE_MODE=true` at build time | Deployment-wide standalone page; not a runtime switch or backend access control |

Use `CONTENT_SCHEMA_REVISION` in the paired API bootstrap for the current schema target. The following development history records earlier migrations. The `.90` development database was upgraded on 2026-12-07 from `2026_11_erasure_cleanup` to `2026_12_schema_cleanup` and then `2026_12_novel_stash` (123 tables, exact verification passing, every remaining table's row count unchanged); each step was rehearsed on a copy first. The same day it moved to `2026_12_file_store` (110 tables), and on 2026-12-09 to `2026_12_assistant_preferences`, which drops the unused `assistant_app_preferences.enabled` column (110 tables, exact verification passing, no row count changed). The [app assistant cutover](111226_refactor/README.md) moved the local development schema through `2026_12_app_tools` to `2026_12_app_intents`. See [DB audit status](db_audit_241026/README.md#execution-status-2026-10-26). Production is not asserted here. Consult [bootstrap](../../../PycharmProjects/magic-worlds-api/src/database/mysql/bootstrap.py) and the revision-matched backend operations guide before any schema handoff. This register does not claim a running migration or provider state.

No private credential values are documentation evidence. Environment acceptance must record the actual built client, deployed service revisions, schema and the group grant matrix.
