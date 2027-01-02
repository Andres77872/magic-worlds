# Documentation

Start with [feature availability](FEATURE_STATUS.md) and the [roadmap](ROADMAP.md). There is one document per area. It describes what the client does today, then what is not built.

| Area | Document |
|---|---|
| Chat, adventure, call and novel lists | [Activity views](activity_views.md) |
| Assistants | [Assistants](assistants.md) |
| Cards and drafts | [Cards](cards.md) |
| Character images | [Chara Studio](chara_studio.md) |
| Chat images | [Chat images](chat_images.md) |
| Chatroom reading design | [Chatroom](chatroom_reading.md), [narrative prose](../src/ui/docs/foundations/NarrativeProse.mdx) |
| Connected apps | [MCP](mcp.md) |
| Credits | [Credits](credits.md) |
| Feature flags | [Feature flags](feature_flags.md) |
| First visit and home | [Landing components](../src/features/landing/components/README.md), [onboarding](onboarding.md) |
| Lorebooks and resources | [Lorebooks](lorebooks.md) |
| Models, voices and keys | [Models and voices](models_and_voices.md) |
| Story Studio | [Story Studio](novel.md), [working offline](novel_offline.md) |
| Voice and calls | [Voice](voice.md) |
| Workspaces and Library | [Workspaces](workspaces.md) |

Component and design documentation is in Storybook (`pnpm storybook`), from `src/ui/docs`.

The API repository is private. It owns the HTTP and WebSocket contracts, the database, deployment, security and moderation. Documents here name its guides as plain text, for example: the API repository, `docs/api_usage/mcp.md`.

## Rules

This repository is public.

- Write in English. Keep one document per area and describe the present.
- Delete a plan, audit or research note when its work is done. Move what is still open to the area's document or to the [roadmap](ROADMAP.md).
- Do not write credentials, server addresses, local paths, links to other checkouts, tickets, or the ids of real users, workspaces or cards.
- Do not describe an unfixed security weakness here. Record it in the API repository.
- Put screenshots, captures and working files outside the repository.

## In-app documentation

The Guide, MCP, Chara Studio and Roadmap views at `#/docs` read [frontend content](../src/features/docs/components/) and [translations](../src/app/i18n/locales/) in English and Spanish.

After a Guide change, run `pnpm assistant:guide` and check the two generated guide files in the paired API. A running API process keeps each guide in memory until it restarts.

After a workflow change, check the English and Spanish Guide, `docsMcp.ts`, `docsCharaStudio.ts` and `roadmapContent.ts`. Change the review date only after checking the implementation.
