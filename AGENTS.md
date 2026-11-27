# magic-worlds

React 19 + Vite + Tailwind CSS v4 + TypeScript SPA (AI roleplay frontend) with Storybook. Package manager: **pnpm** (not npm/yarn). Imports use the `@/` alias for `src/`.

## Project structure

```
src/
├── app/                    # App shell. App.tsx = <ErrorBoundary><AppProvider><AppRouter/></AppProvider></ErrorBoundary>
│   ├── providers/          # App-level React contexts + reducers; AppProvider.tsx nests 16 providers (order below)
│   ├── hooks/              # useAuth, useData, useNavigation, useApiStatus, useBackgroundTasks, usePlaylist,
│   │                       #   useLanguage, useWorkspace, useCookieConsent, useFloatingWindows, usePageFocus, …
│   ├── i18n/               # i18next setup, supported languages (en, es), per-domain locales/
│   ├── bootstrap/          # Pre-render bootstrap (api.auth email deep links)
│   └── router/             # AppRouter.tsx — hand-rolled router (no React Router), switches on Navigation page state
├── features/               # Feature modules (one folder each):
│   │                       #   admin (root consoles: voices, agents, creditCodes = credit tokens, membership =
│   │                       #   plans / members / usage), aiSettings (AI settings: what each activity uses, custom
│   │                       #   models, image models, voice, keys and usage), appAssistant (in-app assistant), auth (email verify,
│   │                       #   password reset, Google callback), billing (plans & credits), call (voice calls),
│   │                       #   cards (preview modal), characterChat (1:1 chat), codex (codex card picker),
│   │                       #   creation (character/world/item/adventure creators + shared engine), docs (guide +
│   │                       #   roadmap), errorPages, floatingWindows, gallery (+ media), imageProfiles (image model
│   │                       #   picker, root's image models),
│   │                       #   interaction (adventure play loop), landing, legal (+ 18+/Terms attestation),
│   │                       #   library (+ collections, creation origin), llmProfiles (ModelPicker, root's model
│   │                       #   console, + LlmSession), lorebook, maintenance (maintenance page), musicModels (music
│   │                       #   model picker), notifications, novel (Story Studio, TipTap), profile, safety (crisis
│   │                       #   resources, break nudges), tasks (background-job drawer), voices (voice studio, saved
│   │                       #   voices, VoicePicker, catalog), workspaces (workspace switching, origin navigation)
├── infrastructure/api/     # Backend layer: index.ts (apiService singleton), chatSocket.ts (per-session
│   │                       #   WebSocket), voiceSocket.ts (voice-call WebSocket), sse.ts, baseUrl.ts (env
│   │                       #   resolution), *Contract.ts (wire parsers), providerKeyVault.ts (provider keys, in
│   │                       #   memory only), useAuthenticatedMediaUrl.ts, __tests__/
├── shared/                 # types/ (per-domain *.types.ts + barrel index.ts), cross-feature hooks/, ai/ (the model
│   │                       #   state every picker reads: modelContext, useModelChoice, chatModels, imageModels,
│   │                       #   musicModels, key gate), voice/ (voiceStore = the shared voice state, audioClipCache,
│   │                       #   helpers), feature permissions (featureFlags.ts, featureFlagRuntime.ts, featureFlagCatalog.ts), workspaceStorage.ts
├── ui/                     # Design system: primitives/, components/ (Sidebar, modals, audio/PlaylistDock, ai/ =
│   │                       #   ModelPickerView + KeyField),
│   │                       #   styles/theme.css (Reverie tokens), docs/ (Storybook MDX)
├── utils/                  # cardTransforms, characterRoles, chatSegments, chatTitle, displayName, download,
│   │                       #   errors, frameBatch, motion, time, uuid
├── assets/                 # brand/ (logo, wordmark) + marketing/ (page imagery)
├── test/                   # setup.ts (Vitest/testing-library setup) + shared fixtures; helpers in test-utils/
└── main.tsx                # Entry point (createRoot → <App/>)
```

Provider nesting (outermost → innermost, `src/app/providers/AppProvider.tsx`): **ApiStatus → Auth → FeatureFlag → LlmSession → Language → Workspace → Navigation → OriginNavigation → CreationOrigin → CookieConsent → Data → BackgroundTasks → AudioPlaylist → FloatingWindows → Attestation → PreviewAllowance**. Five of them live in feature folders: LlmSession (`features/llmProfiles`), OriginNavigation (`features/workspaces`), CreationOrigin (`features/library`), Attestation (`features/legal/attestation`), PreviewAllowance (`features/voices`). State is React-context only — no Redux/Zustand. The one exception is server state about models and voices, which is held once per tab in small stores read with `useSyncExternalStore`: `src/shared/ai/` and `src/shared/voice/voiceStore.ts`.

## Models and voices

Every control that shows or changes a model, an image model, a music model or a voice is one of four pickers (`ModelPicker`, `ImageModelPicker`, `MusicModelPicker`, `VoicePicker`) over shared state. Never build one from a `Select`, and never fetch models or voices in a component.

- **Text models.** `GET /llm/context` is the one read: every activity, every model the caller can choose, what each activity is on now and why a model cannot run it. `src/shared/ai/modelContext.ts` holds it; `useModelChoice(feature)` reads it. A pick is one write (`PUT` / `DELETE /user/llm/preferences/features/{feature}`, `PUT /user/llm/preferences/default`).
- **A chat's own models.** A chat keeps a text model and a scene-image model on the server (`PUT /{adventure-sessions|character-chats}/{id}/llm-selection` and `/image-selection`); they arrive with its messages as `model_choices` and live in `src/shared/ai/chatModels.ts` (`useChatModelChoice`).
- **Order.** The server picks the model of a request in this order: named by the request, the chat's own, the caller's pick for the activity, the caller's default, the app's pick for the activity, the app's default. An activity the caller set to the app's choice (`{ "choice": "recommended" }`, the picker's *Recommended* row when a default is set) skips the caller's default. For a text model it never switches model or payer by itself; a pick that cannot run is refused with a code.
- **Voices.** `GET /voices/context` and `GET /voices/catalog` through `src/shared/voice/voiceStore.ts`. Each voice says whether it can narrate and whether it can speak on a call.
- **Keys.** A provider key is held in the tab's memory by `providerKeyVault.ts` and sent with the request that needs it. It is never written to browser storage.

Design and status: `docs/profiles_rework/`.

## Commands

- `pnpm dev` — dev server
- `pnpm test` — vitest (jsdom + testing-library)
- `pnpm build` — typecheck + production build (**the real green/red signal**)
- `pnpm lint` — eslint. Caveat: pre-existing React-Compiler rule errors — lint redness is not necessarily caused by your change.
- `pnpm storybook` — Storybook on :6006
- `pnpm typecheck:stories` — typecheck story files (run after editing `*.stories.tsx`)

Tests in both repositories should exercise product behavior through its normal interfaces. Keep temporary database dumps, screenshots, audio captures and run reports outside version control. Use temporary files only when the behavior under test requires a file. Avoid tests that only scan for retired names or check the wording of comments.

## Dependencies

Source of truth: `package.json`. Path alias `@/` → `src/` is defined in `vite.config.ts`, `tsconfig.app.json`, and `vitest.config.ts`.

- **Package manager / runtime:** pnpm `>=11 <12` (pinned `pnpm@11.5.1`, `engine-strict=true` via `.npmrc`); Node `^20.19 || ^22.13 || >=24`.
- **Core runtime deps:** React 19 (`react`/`react-dom` ^19.2) · Tailwind CSS v4 (`tailwindcss` + `@tailwindcss/vite`) · TipTap 3 editor stack (`@tiptap/core`, `react`, `starter-kit`, `markdown`, `mention`, `suggestion`, `typography`, `placeholder`, `pm`) for the novel editor · `lucide-react` (icons) · `react-markdown` + `remark-gfm` (markdown rendering).
- **Build / tooling (dev):** Vite 8 + `@vitejs/plugin-react` · TypeScript ~6.0 · Vitest 4 + `jsdom` + `@testing-library/react`/`jest-dom` · ESLint 10 + `typescript-eslint` + `eslint-plugin-react-hooks`/`react-refresh` · Storybook 10 (`@storybook/react-vite`, `addon-docs`, `addon-a11y`).

## No arbitrary limits on content

Never add a fixed length, size or count limit to model output, prompt history or context, or user content (in either repo) unless it protects a named resource: a provider/model limit, a database column, parser/memory (bytes before parsing), cost/abuse (quotas, rate limits) or connection time. Write that reason in a comment next to the number.

- Reply length is the LLM profile's `max_output_tokens` plus a prompt instruction, never a character cap. Providers do not enforce JSON-schema `maxLength`.
- History is sent as whole chat messages. The profile's `max_messages` and `max_input_tokens` window it, and the runtime counts tokens. Never cut text inside a message.
- A limit that is hit must reject with a clear error or warn. It must never silently truncate, clamp or drop content, and must never discard a reply the user already saw stream in.
- Every layer that bounds the same content uses the same number: client ≤ server ≤ storage.
- Token counts made before a request are approximate (`src/shared/tokenEstimate.ts`, about four UTF-8 bytes a token, the server's `token_estimate.py`). Never recompute one to verify a server record and never compare one for equality. The model service makes the deciding count before the provider call, and the provider's reported usage is the only exact number: keep it as reported, never recompute its total.
- A new profile's budgets are the model's own (`roleFor`: its output limit, the context that leaves, 1,000 messages). A feature never sends a smaller fixed budget of its own; it adopts the selected profile's (see `withProfileLimits`).
- Every failure code the server can send for a model request has its own copy in `llmProfiles.recovery` (`LLM_RECOVERY_CODES` in `llmRecovery.ts`, checked by its test). A code missing there reaches the user as a generic "failed".

## UI work: read the skills first

Project skills live in `.agents/skills/` (`.claude/skills/` is a symlink to the same directory):

- **ui-design-system** (`.agents/skills/ui-design-system/SKILL.md`) — the Reverie look & feel: design tokens, color/typography/motion rules, ember-vs-arcane semantics. Read before styling anything. Tokens live in `src/ui/styles/theme.css`; never hardcode colors/fonts/shadows.
- **ui-components** (`.agents/skills/ui-components/SKILL.md`) — primitive/component catalog and composition recipes (pages, forms, overlays, card grids). Read before building any screen, form, or dialog. Reuse primitives before writing new markup.
- **ui-storybook** (`.agents/skills/ui-storybook/SKILL.md`) — story conventions and copy-paste templates. Read before touching `*.stories.tsx`, `.storybook/`, or `src/ui/docs/`.

## Architecture & backend integration

This workspace and its paired API use the configured `magic_worlds` MySQL database for development. Apply local schema migrations with the API runner's `--apply-dev` mode and preserve catalog data.

This SPA is the frontend of a multi-service stack. It talks to exactly one backend (`magic-worlds-api`), which fans out to the other services over HTTP.

```
Frontend (this repo: React 19 SPA)
  └─ VITE_API_BASE_URL (dev :8010) ─▶ magic-worlds-api  (FastAPI + MySQL/aiomysql — the BFF)
        ├─ HTTP ─▶ api.auth         login/register/refresh/validate (JWT + rotating refresh, argon2, Redis)
        ├─ HTTP ─▶ api.magic_llm     POST /v1/chat/completions with inline agent graphs ("agt")
        │             ├─ imports ─▶ magic-agents   graph runtime (run_agent, node system)
        │             └─ imports ─▶ magic-llm      provider abstraction (OpenAI/Anthropic/Google/MiniMax…)
        └─ direct ─▶ fal.ai (images · theme songs: fal-ai/ace-step, minimax/music-3) · ElevenLabs / Fish Audio (TTS: narration, previews, calls)
```

- **Frontend → backend.** All traffic goes through the `apiService` singleton (`src/infrastructure/api/index.ts`). The base URL comes from `VITE_API_BASE_URL` (`.env`); a literal `{hostname}` placeholder is replaced at runtime with `window.location.hostname` (default fallback `http://localhost:8000`, dev value `:8010`). Local/LAN same-site HTTP uses `SameSite=lax` + `Secure=false`; cross-site production requires HTTPS, `SameSite=None` + `Secure=true`, and the exact SPA origin in credentialed CORS allow-lists. The session coordinator stores one record binding the login, user and access token in `localStorage` (`magic_worlds:token`). Refresh uses the HttpOnly cookie. `AuthProvider` syncs on the `auth:expired` (terminal) and `auth:refreshed` (new token) custom events; a 401 triggers an automatic refresh-and-retry.
- **Real-time chat.** `ChatSocket` (`src/infrastructure/api/chatSocket.ts`) opens one WebSocket per session at `{ws}/<basePath>/<sessionId>/ws`, where `basePath` is `adventure-sessions` or `character-chats` (identical frame protocol, URL differs). Auth is the Bearer token passed via the `Sec-WebSocket-Protocol` subprotocol (browsers can't set WS headers). Server frames are a typed envelope: `delta` (text chunk) / `metadata` / `image` / `done` / `error`; 25s heartbeat with backoff reconnect.
- **magic-worlds-api** — the only backend the frontend calls. FastAPI on `APP_PORT` (default 8000, `:8010` in this dev setup), MySQL via raw SQL over `aiomysql` (no ORM). Its routers mirror the frontend features: `/auth`, `/user`, cards (`/characters`, `/worlds`, `/items`, `/adventure-templates`), `/adventure-sessions`, `/character-chats`, `/llm` (model profiles and the `GET /llm/context` read model), `/images`, `/voices`, `/tts`, `/theme-songs`, `/lorebooks`, `/stories`, `/tasks`, `/assistant` (kinds `card`, `lorebook`, `app`, `novel`). It **does not import** `magic-agents`/`magic-llm` (enforced by tests) — it calls `api.auth` and `api.magic_llm` over HTTP and ships server-owned JSON agent graphs from `src/agent_graphs/`.
- **api.auth** — issues JWT access tokens + rotating refresh tokens (argon2 hashing, Redis-backed). `magic-worlds-api` validates tokens against it with a TTL cache + circuit breaker; login/register require `PROJECT_HASH` / `USER_GROUP_HASH`.
- **api.magic_llm** — an OpenAI-compatible "agents API". The backend posts inline agent graphs to `POST /v1/chat/completions` for AI card generation, adventure/character chat, and the card/lorebook assistants. Internally it runs `magic-agents` (the graph runtime — `run_agent`, node system) over `magic-llm` (multi-provider LLM client; also embeddings/TTS).
- **Media.** Images and theme songs via fal.ai (theme songs: the client picks `model_alias` `minimax_music_3` | `ace_step` plus an optional `instrumental` flag; the backend writes each model's own tags/prompt + lyrics with a per-model LLM writer graph and transcodes the provider WAV to an owned MP3); narration, previews and supported voice calls use ElevenLabs or Fish Audio according to the selected voice and server capabilities. These are async **jobs** — the frontend surfaces them through `BackgroundTasksProvider` and fetches finished assets as authed blobs.

**Key env vars.** Frontend: `VITE_API_BASE_URL` (+ optional `VITE_AI_CARD_CLIENT_TIMEOUT_MS`). Backend (`magic-worlds-api/.env`, see its `.env.example`): required `CORS_ORIGINS`, `AUTH_API_URL`, `MAGIC_LLM_API_URL`, `MYSQL_PASSWORD`; route-gated `PROJECT_HASH`, `USER_GROUP_HASH`; core profile transport `MAGIC_LLM_DELEGATION_API_KEY`; media `FAL_KEY`; voice `ELEVENLABS_KEY_*`, `VOICE_LAST_RESORT_VOICE_KEY`; runtime `APP_PORT`, `MYSQL_*`. No env var selects an LLM model: chat, cards, novel, assistants, extraction and the internal image/theme-song writers resolve published profiles.

The sibling backend repos live at `/home/andres/PycharmProjects/{magic-worlds-api,api.auth,api.magic_llm,magic-agents,magic-llm}` — separate projects, not part of this repo's build or `node_modules`.
