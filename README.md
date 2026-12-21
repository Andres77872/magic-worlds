<p align="center">
  <img src="src/assets/marketing/readme-banner-1600.webp" alt="Reverie — Worlds that talk back." width="100%" />
</p>

# Magic Worlds (Reverie)

A React frontend for AI roleplay and storytelling. Modules cover card creation, conversations, writing and media.

**Account credits and access.** Every development account uses the same [credit policy](docs/credits/07-estado.md). The nine product permissions come from the account's access group. Root bypasses those feature gates and spends credits for product actions. Workspaces are available to every signed-in user. These source/configuration facts do not establish deployed availability or release acceptance. Chara Studio supports references and image edits on compatible profiles. Painted masks remain under consideration. See the [documentation index](docs/README.md), [feature availability](docs/FEATURE_STATUS.md) and [remaining work](docs/ROADMAP.md).

The app is a client for a separate FastAPI backend (REST + WebSockets); all creations are persisted server-side behind authentication.

## Features

This is an implementation inventory. Gated modules are WIP when disabled; a source module is not evidence that a deployment enables it.

- **Card creation** — Form-based creators for characters (including player personas), worlds and items, with field templates, AI-assisted suggestions and a shared creation engine (`src/features/creation`). Adventure-template creation requires the `adventures` group grant
- **Galleries** — Image-forward, searchable galleries for every card type plus a mixed media gallery (generated images and theme songs) with debounced search and infinite scroll (`src/features/gallery`)
- **Adventure play — group-granted** — An AI game master runs a session built from your persona, cast, world and adventure template. Sessions keep their own editable snapshot of the cards they use (`src/features/interaction`)
- **Character chat** — 1:1, character.ai-style conversations with a single character, with greetings and per-character system instructions (`src/features/characterChat`)
- **Story Studio — group-granted** — Structured scene editing, revision-checked saves, recovery, Codex, reviewed AI generation and a story-aware assistant (`src/features/novel`); remaining work and release gates are maintained in the novel dossier
- **Lorebooks — group-granted** — World-info style lore entries authored in a dedicated studio and attached to play; resources require the additional `lorebookResources` grant (`src/features/lorebook`)
- **Media generation** — AI-generated card portraits and theme songs, TTS narration of GM turns (on-demand or auto-narrate), a background tasks drawer for job status, and a media history drawer to re-point a card's default image/theme
- **Global audio playlist** — One shared audio element behind a floating playlist dock; theme song buttons and wave players are all views of the same queue, persisted to localStorage (`src/app/providers/AudioPlaylistProvider.tsx`, `src/ui/components/audio`)
- **Profile & account** — Profile, account/security settings, display-name editing, verification/password flows, login, token refresh and logout confirmation (`src/features/profile`, `src/features/auth`)
- **In-app docs** — The [English and Spanish guide](docs/201226_auditoria_docs_reverie/README.md) at `#/docs` covers the app, MCP, Chara Studio and the roadmap.

## Architecture

```
src/
├── app/                  # App root: providers, hooks, hand-rolled router
│   ├── providers/        # Auth, Workspace, LLM session, navigation, data, tasks, audio + UI contexts
│   └── router/           # AppRouter maps navigation state → page components
├── features/             # Feature-based organization
│   ├── cards/            # Card preview modal + preview state
│   ├── admin/            # Root access, credit, agent and voice consoles
│   ├── auth/             # Reset/verification/provider-callback pages
│   ├── credits/          # Balance, prices, authorizations, receipts and adjustments
│   ├── appAssistant/     # Gated app-wide assistant and knowledge builder
│   ├── call/             # Gated call history/page
│   ├── characterChat/    # 1:1 character chat
│   ├── creation/         # Card creators (character, world, item, adventure) + shared engine
│   ├── docs/             # In-app documentation viewer
│   ├── gallery/          # Card galleries + media gallery
│   ├── interaction/      # Adventure play (chat, TTS, session snapshot editing)
│   ├── imageProfiles/    # Image model/profile configuration
│   ├── landing/          # Landing page
│   ├── lorebook/         # Lorebook studio and gallery
│   ├── library/          # Workspace Library and collections
│   ├── llmProfiles/      # System/personal profiles and transient BYOK
│   ├── novel/            # Story Studio (long-form writing)
│   ├── profile/          # Account/profile page
│   ├── voices/           # Gated native Voice Studio
│   ├── workspaces/       # Workspace switching/management/navigation
│   └── tasks/            # Background tasks drawer
├── infrastructure/       # API layer: REST client, auth, WebSocket chat client
├── shared/               # Shared types (cards, chat, media, auth) and utilities
├── ui/                   # Design system: primitives, components, audio player
└── utils/                # Cross-feature utilities
```

Architectural notes:

- **Routing** is hand-rolled: `NavigationProvider` holds the current page and `AppRouter` renders it. There is no React Router.
- **State** lives in React context providers — no Redux/Zustand. `DataProvider` caches the selected workspace's content; `WorkspaceProvider` owns the handshake and committed scope, and `LlmSessionProvider` coordinates profile intent and transient credentials. The exact nesting is defined in `AppProvider.tsx`.
- **Workspaces** are available to every signed-in user, and workspace transport is always required: private requests still carry the protected default workspace, and startup checks backend capabilities. See the [workspace status](docs/workspace_r1/02_current_status_and_findings.md).
- **Chat is WebSocket-based** (`src/infrastructure/api/chatSocket.ts`): a typed envelope (`delta` / `metadata` / `done` / `error`, plus TTS frames) over a per-session socket, authenticated via a bearer subprotocol. Adventure sessions and character chats share the same transport and chat engine.
- **Persistence is server-side** for saved content. The browser stores the login identity, user and access token together, plus playlist state and selected editor preferences. After upgrading from the earlier token layout, sign in once. Signing into a different session in another tab retires the current tab’s credentials. BYOK keys are transient client memory. The refresh token lives in an HttpOnly cookie managed by the backend.

**Credits.** Profile → Credits shows included limits, promotional grants and test lots. Profile → Usage lists activity and receipts. Root manages accounts at `#/admin/accounts`. There is no payment integration. See the [audit and provider evidence](docs/credits/08-auditoria.md) and the API repository's `docs/credits/06-operacion.md`.

## Getting Started

### Prerequisites

- Node.js `^20.19.0 || ^22.13.0 || >=24` (required by Vite 8 and ESLint 10; enforced via `engines` + `.npmrc` `engine-strict`)
- [pnpm](https://pnpm.io) 11.x — pinned via the `packageManager` field in `package.json`. Run `corepack enable` once and the correct pnpm version is activated automatically; otherwise install it with `npm install -g pnpm@11`.
- A running Magic Worlds API backend (FastAPI) for anything beyond the UI itself.

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd magic-worlds

# Install dependencies
pnpm install

# Start development server (LAN-exposed via --host)
pnpm dev
```

### Configuration

Create a `.env` file in the repo root:

```bash
# Base URL of the backend API (defaults to http://localhost:8000 if unset)
VITE_API_BASE_URL=http://localhost:8000
```

The value may contain a `{hostname}` placeholder (for example
`http://{hostname}:8010`), which resolves to the browser hostname at runtime.
Two browser-auth deployments are supported:

- Local/LAN same-site HTTP: use the hostname placeholder and configure the BFF
  refresh cookie with `SameSite=lax` and `Secure=false`.
- Cross-site production HTTPS: configure the BFF cookie with `SameSite=None`
  and `Secure=true`, and list the exact SPA origin in every credentialed CORS
  allow-list. Wildcard origins are invalid with credentials.

### Maintenance page

Set `VITE_MAINTENANCE_MODE=true` to replace the entire app with a standalone,
Reverie-styled maintenance page. Only the exact string `true` enables it;
`false` or an unset variable opens the normal app. The default in `.env.example`
is `false`.

```bash
# Local preview (or set the variable in .env and restart pnpm dev)
VITE_MAINTENANCE_MODE=true pnpm dev

# Production maintenance build
VITE_MAINTENANCE_MODE=true pnpm build
```

For Cloudflare Pages, set the variable in the target deployment environment and
trigger a new build/deployment. To reopen the app, set it to `false` and rebuild
and deploy again. Vite embeds the value at **build time**; changing a server
variable after a build does not change the published JavaScript.

The entry point chooses maintenance before loading `App`, its providers, or its
API clients, so the screen makes no authentication, workspace, health-check,
background-task, or WebSocket requests. It bundles English and Spanish, uses the
saved/browser language, and saves language changes locally without account sync.
The retry button reloads the current URL. Auth email/callback links are still
sanitized and retained in session storage before mounting, but are not exchanged
while maintenance is enabled. Expired single-use links may need to be requested
again after reopening.

This is a frontend deployment gate: it does not stop the backend, change HTTP
responses to 503, or interrupt already-open tabs or previously pinned offline
app copies. Enforce service-wide downtime at the API/hosting layer when needed.
The existing offline-copy update flow remains in control of those pinned builds.

Preview both languages in Storybook under `Landing/MaintenancePage`. The generated
artwork is `src/assets/marketing/maintenance.webp`; its generation prompt is saved
alongside it in `maintenance.prompt.txt`.

### Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start the Vite dev server (`--host`, reachable on the LAN) |
| `pnpm build` | Type-check (`tsc -b`) and build for production |
| `pnpm preview` | Preview the production build |
| `pnpm test` | Run the Vitest suite |
| `pnpm lint` | Run ESLint |
| `pnpm storybook` | Start Storybook on port 6006 |
| `pnpm build-storybook` | Build the static Storybook |
| `pnpm typecheck:stories` | Type-check Storybook stories |

## Tech Stack

- **React 19** — UI framework (context + hooks, no external state library)
- **TypeScript** — Type safety throughout
- **Vite 8** — Build tool and dev server
- **Tailwind CSS 4** — Styling, with the custom "Reverie" design system (dark, candlelit palette: ink/parchment/ember/arcane tokens; Cormorant Garamond, Spectral, Hanken Grotesk, Space Mono)
- **TipTap 3** — Rich-text editing (Story Studio, mentions, markdown)
- **lucide-react** — Icon library
- **react-markdown + remark-gfm** — Markdown rendering in chat and docs
- **Vitest + Testing Library** — Unit/component tests (jsdom)
- **Storybook 10** — Component workshop with a11y and docs addons

## Development

### Conventions

- Use TypeScript for all new code
- Keep components small and focused; colocate tests as `*.test.tsx` next to the source
- Components in `src/ui` should have Storybook stories (`*.stories.tsx`)
- Reuse design-system primitives (`src/ui/primitives`) — Button, Modal, Drawer, PageHeader, GlowBackdrop, etc. — instead of one-off styling
- The `@` import alias resolves to `src/`

### Adding a New Feature

1. Create a new folder in `src/features/` with its components, hooks, and types
2. Export the public surface from the feature's `index.ts`
3. Register the page in `src/app/router/AppRouter.tsx` and the navigation state in `NavigationProvider`
4. Add API calls to `src/infrastructure/api` and shared types to `src/shared/types`

### Project Docs

The `docs/` folder at the repo root holds product and technical design notes ([account credits](docs/credits/README.md), card enrichment, lorebooks, Story Studio architecture, chat image delivery, known issues). The in-app docs viewer lives in `src/features/docs`.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes following the project structure
4. Test your changes (`pnpm test`, `pnpm lint`)
5. Submit a pull request

## License

This project is licensed under the MIT License.
