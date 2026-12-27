/**
 * Bilingual EN/ES copy for the dedicated MCP documentation view (`#/docs?view=mcp`)
 * and the compact teaser in the Guide (`#/docs?section=mcp`).
 *
 * Kept in its own module and mounted under `docs.mcpGuide` in `en.ts` / `es.ts`
 * so `roadmapContent.test.ts` checks key and interpolation parity automatically.
 */
export const docsMcp = {
    en: {
        eyebrow: 'Connected apps',
        title: 'MCP connector',
        intro: 'Connect your Reverie workspace to Claude, Codex, ChatGPT, or Gemini over MCP. Sign in with OAuth, without API keys. Review each change yourself or let the app approve and save its own changes. Edits to existing cards and lorebooks stay in a draft until you publish them.',
        addressNote: 'The server identifies itself as Magic Worlds and scopes every content request to one authorized workspace.',
        jump: 'On this page',
        openGuide: 'Open full MCP guide',
        showMatches: 'Show matches in MCP',
        openAssistant: 'Open General assistant',
        emptyTitle: 'Nothing in the MCP guide matches',
        emptyBody: 'Try a different term, or clear the search to see the full MCP guide.',
        labels: {
            defaultOn: 'On by default',
            optIn: 'Enable when needed',
            readOnly: 'Read only',
            reviewedWrite: 'Requires approval',
            acceptWrite: 'Accepts for you',
            copyCommand: 'Copy command',
            copyPrompt: 'Copy prompt',
            copied: 'Copied',
            copyFailed: 'Copy manually',
            prompt: 'Example prompt',
            steps: 'How it runs',
            requires: 'Shared tools',
            readGroup: 'Read and inspect',
            editGroup: 'Create, edit, and organize',
            limitsGroup: 'What MCP does not do',
        },
        teaser: {
            summary: 'Ask a connected app to research your workspace, organize collections, edit a card or lorebook, or send artwork to Chara Studio. You choose who approves changes.',
            clientsBadge: 'Claude · Codex / ChatGPT · Gemini',
            readBadge: '{{count}} read tool groups',
            editBadge: '{{count}} edit groups · optional auto-approval',
        },
        sections: {
            clients: {
                jump: 'Connect an app',
                eyebrow: 'Setup',
                title: 'Connect Claude, Codex, ChatGPT, or Gemini',
                intro: 'Add the server address in your client, sign in with your Reverie account, and approve OAuth access. Then name the workspace you want to work in.',
            },
            capabilities: {
                jump: 'What you can delegate',
                eyebrow: 'Capabilities',
                title: 'Everything you can delegate through MCP',
                intro: 'These badges show the starting permissions for eligible accounts. Check MCP connections in the chosen workspace to see what you actually share. Collection tools, resource creation and automatic approval always require an explicit grant.',
            },
            workflows: {
                jump: 'Example workflows',
                eyebrow: 'In practice',
                title: 'Example workflows to try',
                intro: 'Name the workspace in each request. By default you review and save proposals in Reverie. With Accept its own changes enabled, the app can accept and apply its own proposals. Check the receipt to confirm each save.',
            },
            safety: {
                jump: 'Permissions & review',
                eyebrow: 'Control',
                title: 'Permissions, scope, and human review',
                intro: 'You choose what each workspace shares. Review proposals in Notifications or MCP connections. An app can only approve its own changes if you explicitly allow it.',
            },
        },
        firstStep: {
            title: 'Start by naming a workspace',
            body: 'Ask “Which workspaces can I use?” Then name one, for example “List the cards in My library.” Ask the app to check the tools shared in that workspace before editing. The initial list can include tools from other workspaces.',
        },
        clients: {
            claude: {
                title: 'Claude & Claude Code',
                badge: 'Web, desktop & CLI',
                body: 'In Claude, open Customize → Connectors and add a custom connector with the server address. Connect Magic Worlds and enable it in your chat. In Claude Code, run the command below, open /mcp and select Magic Worlds to sign in through your browser.',
            },
            codex: {
                title: 'Codex & ChatGPT',
                badge: 'App, plugin & CLI',
                body: 'In Plugins, connect Magic Worlds if listed. If your workspace allows custom servers, choose + → Add custom MCP server, enter the address, create and install the plugin, then select it with @ in a new chat. On desktop, use Settings → MCP servers → Add server, choose Streamable HTTP, save and restart. Select Authenticate if prompted. In Codex CLI, run the command below, then codex mcp login magic-worlds if sign-in is still required.',
            },
            gemini: {
                title: 'Gemini CLI & compatible clients',
                badge: 'Streamable HTTP',
                body: 'Run the command below to register the Streamable HTTP server. In Gemini CLI, enter /mcp auth magic-worlds and complete sign-in in your browser. The authorization server must recognize your client registration or client metadata document.',
            },
        },
        capabilities: {
            guideRead: {
                body: 'Search the English or Spanish Reverie guide to answer how features work, check navigation paths, and cite official instructions.',
            },
            cardsRead: {
                body: 'List and search characters, personas, worlds, items, and adventure templates. Read a draft or published version, inspect links and check where a card is used. Ask for a review to get the card’s level and what it is missing, by the same rules as the editor and without another AI. For Chara Studio, ask for the layout, aspect ratio and panel order before generating an image.',
            },
            lorebooksRead: {
                body: 'Search lorebooks by name, tags, trigger keys, or text. Read metadata, settings, and full entries, and trace explicit links to cards, resources, and novels.',
            },
            novelsRead: {
                body: 'Search titles, literal phrases across manuscripts, or relevant passages inside one novel. Read eligible scenes, verified summaries, approved facts, outline structure, and Codex snapshots within your chosen scene boundary.',
            },
            resourcesRead: {
                body: 'Search and read saved Markdown and plain-text lorebook resources and check which lorebooks reference them. Never fetches external URLs from resource text.',
            },
            conversationsRead: {
                body: 'Search saved character chats, group chats, adventure sessions, and your prompts in General assistant by title, participant, or message text, then read transcripts in sequence.',
            },
            cardsEdit: {
                body: 'Create a card or change one, down to a single attribute, without touching the rest. Existing cards keep a private draft until you publish. New cards go to your library when saved. For a saved character or persona, send one image from your connected app. In Chara Studio → Image drafts, you can review pending images and save or reject them. Saved drafts appear on the corresponding tile and in Image history. Choose Use as cover to change the library cover. Connected apps are told to change only what you ask and to apply their own suggestions only when you accept them or ask them to use their judgment.',
            },
            lorebooksEdit: {
                body: 'Create a lorebook or propose changes to its metadata and entries. A new lorebook starts with its first published version. Edits to an existing one go to a private draft until you publish it. When you review a proposal you can leave out some of its changes: the app is told which. Deleting entries requires confirmation from you or the app you authorized.',
            },
            collectionsRead: {
                body: 'List the collections of one workspace with their card counts, search them by name, and page through the cards in a collection, optionally by kind. A card can be in several collections.',
            },
            collectionsEdit: {
                body: 'Create a collection, change its name, description, or position, or delete it. Updates and deletions name the version the app last read, so a change you made in Reverie is never overwritten. Deleting a collection keeps every card and requires confirmation from you or the app you authorized.',
            },
            collectionMembersEdit: {
                body: 'Add cards to a collection, remove them, or move them from one collection to another, up to 200 cards per request. The proposal lists every card that moves. Organizing never edits, deletes, or publishes a card.',
            },
            resourcesCreate: {
                body: 'Start with text, attach a .md, .txt or .pdf file in the connected app, or share a public link to a web page or PDF. Magic Worlds converts attached PDFs to Markdown on its server and uses offline OCR for scanned pages when available. Magic LLM sends public links to Jina Reader. Review the full text before approving. Each resource holds up to 524,288 characters. Longer text is rejected in full. Files and links share a limit of 6 imports per minute per user and client. To use the resource in chats, attach it to a lorebook and generate its metadata. Apps never edit or delete resources.',
            },
            changesAccept: {
                body: 'Off by default. Share an edit tool first. This permission lets each connected app accept its own proposals in this workspace. The app must call accept, then apply on the original edit tool. The status approved means the change still needs saving. Check for committed and a receipt. Each user and client has 10 acceptance attempts per minute.',
            },
        },
        limits: {
            readOnlyContent: {
                title: 'Resources are create-only. Novels and chats are read-only',
                body: 'MCP can analyze manuscripts, saved resources and conversations. With Create resources, an app can add new resources, but it never edits or deletes one. Edit saved sources in Resources and novel text in Story Studio. Connected apps cannot change your chat history.',
            },
            singleWorkspace: {
                title: 'One workspace per action',
                body: 'Choose one authorized workspace for each search, read or edit. Use Reverie to create, rename, archive, restore or delete a workspace.',
            },
            noMediaOrModels: {
                title: 'Image generation stays in your app',
                body: 'Make the image in the connected app. Send a static PNG, JPEG or WebP up to 20 MiB and 16,777,216 pixels. Downloads require a public HTTPS link with no redirects, a longest side up to 4,096 px and an aspect ratio within 3% of the template. The app may charge you. MCP cannot generate images in Reverie, read keys or switch models.',
            },
            humanApproval: {
                title: 'Choose who approves changes',
                body: 'Approving in Reverie saves the change. Only you publish edits to existing cards and lorebooks. Each user and client can start 30 changes per minute across workspaces. Each connection can keep 20 open per workspace. An unstaged preparation expires after 24 hours, a pending proposal after 7 days and an accepted change after 24 hours without saving.',
            },
        },
        workflows: {
            createCard: {
                title: 'Create a character or world from a brief',
                summary: 'Brainstorm a new character, persona, world, or item in Claude, Codex, or Gemini and save it directly into your chosen workspace.',
                prompt: 'In my workspace "My library", create a character named Mara Vance: a weathered lighthouse keeper hiding an old maritime pact, with a sharp opening greeting, three trait groups, and specific trigger keywords.',
                step1: 'In General assistant → Context, enable Read and search cards and Create and edit cards. Check that both are shared in MCP connections → Permissions.',
                step2: 'Send the brief in your connected app. It prepares the new card and checks the workspace permissions.',
                step3: 'With automatic approval on, the app accepts and saves the card. Otherwise, open Notifications → Needs approval, review the proposal and select Approve and save.',
                step4: 'The saved card appears in your Library. The chat can check the receipt with status.',
            },
            editCardDraft: {
                title: 'Refine an existing card into a private draft',
                summary: 'Delegate copyediting, richer roleplay direction, or trigger cleanup without overwriting the live card you already play with.',
                prompt: 'In "My library", read the character Mara Vance, tighten her greeting to three sentences, and propose a patch that adds two specific triggers without changing her attributes.',
                step1: 'The client reads the current draft or published card, can ask for its review, and prepares a partial patch.',
                step2: 'For manual approval, select Review change in Notifications. Open Exact changes (JSON) to compare the before and after values.',
                step3: 'Select Approve and save or let the app accept and apply the change. Preview the private draft and publish it when ready.',
            },
            auditLorebook: {
                title: 'Audit, expand, or clean up a lorebook',
                summary: 'Spot overlapping activation keys, add entries grounded in your existing cards, or remove redundant entries safely.',
                prompt: 'In "My library", read the lorebook "Harbor Lore" and my world cards. Find overlapping trigger keys, draft two missing entries for the Tide Guild, and propose the lorebook update.',
                step1: 'Enable reading and editing for lorebooks (and card reading if cross-referencing cards) and share them in MCP connections.',
                step2: 'The client inspects existing entries and proposes targeted additions, updates, or removals.',
                step3: 'For manual approval, review each entry in MCP connections and turn off Include on what you do not want. If an entry you keep is marked for deletion, turn on the confirmation switch before approving.',
                step4: 'The saved changes land in the lorebook’s draft. Publish it in Lorebook Studio when chats should use them.',
            },
            novelContinuity: {
                title: 'Check continuity across a novel, chats, and lore',
                summary: 'Cross-reference manuscript scenes, saved roleplay sessions, and lorebooks — while keeping future chapters out of reach if you set a scene boundary.',
                prompt: 'In "My library", search my novel "Salt & Lanterns" for mentions of the western lighthouse, compare them with my saved chat with Mara, and list any timeline contradictions or missing lore entries.',
                step1: 'Share the novel, lorebook and conversation read tools. To limit novel access, select a novel and last scene under Novel reading scope, then check the same boundary in MCP connections → Permissions before saving.',
                step2: 'The client searches literal passages, verified summaries, approved facts, and chat transcripts in order.',
                step3: 'Review the citations. A follow-up request to change a lorebook also needs Create and edit lorebooks and a separate approval.',
            },
            buildAdventure: {
                title: 'Assemble or update an adventure template',
                summary: 'Turn existing characters and worlds in your workspace into a structured adventure template, or adjust an existing template’s premise and cast.',
                prompt: 'In "My library", list my characters and worlds, then prepare a new adventure template set in Port Ashfall featuring Mara Vance with clear starting objectives.',
                step1: 'The client lists authorized cards in the workspace and prepares the adventure template with your chosen cast.',
                step2: 'For manual approval, review and save the proposal in MCP connections. Edits to an existing template stay in a draft. New sessions use the published version until you publish the draft.',
                step3: 'Once saved, start a session anytime from Library or Home.',
            },
            mapLibrary: {
                title: 'Inventory and map relationships in a large workspace',
                summary: 'Ask an external agent to audit your workspace structure, find where a card or lorebook is used, and walk through paginated libraries without missing items.',
                prompt: 'In "My library", list all my worlds and lorebooks, map which cards and novels reference "Harbor Lore", and flag any character missing triggers.',
                step1: 'Share the read groups you want audited (cards, lorebooks, novels, or resources) — no edit permissions needed.',
                step2: 'The client pages through every matching record using cursors and maps structure, links, and reverse usage.',
                step3: 'Use the audit report to decide which cards or lorebooks to tighten next.',
            },
            organizeLibrary: {
                title: 'Sort a library into collections',
                summary: 'Let a connected app group your cards by faction, arc, or setting without touching the cards themselves.',
                prompt: 'In "My library", create the collections "Villains" and "Port Ashfall", then move every antagonist from "Unsorted" to "Villains" and add every card set in Port Ashfall to "Port Ashfall".',
                step1: 'Share Read and search cards, Read collections, Create and edit collections and Organize cards in collections.',
                step2: 'The app reads the cards and collections. Save each new collection first so the app can use its ID to prepare additions or moves. Each proposal lists the affected cards.',
                step3: 'Approve each change in MCP connections or let the app accept and apply it. If a response is lost, check status before retrying with the same request ID and arguments.',
            },
            collectResources: {
                title: 'Gather source material as resources',
                summary: 'Turn research notes, attachments and public links into resources for your lorebooks.',
                prompt: 'In "My library", create a resource called "Port Ashfall history" from the attached port-ashfall.pdf, and another from https://example.com/wiki/port-ashfall with the triggers "Port Ashfall" and "Tide Guild".',
                step1: 'In General assistant → Context, enable Read saved resources. Then share Read saved resources and Create resources in MCP connections → Permissions.',
                step2: 'The app sends each source with a title. Open the proposal in Notifications → Needs approval, select Read the full text and approve it if it is right.',
                step3: 'The resource appears in Resources. Attach it to a lorebook and generate its metadata when it should inform chats.',
            },
        },
        safety: {
            whereToManage: {
                title: 'Manage access per workspace',
                body: 'Open General assistant → Context → MCP connections → Permissions. Save permissions sets the tools for all connections in this workspace. Revoke access stops sharing here. Both actions discard all unsaved proposals, including ones an app has already accepted.',
            },
            refreshTools: {
                title: 'Refresh the tool list after a permission change',
                body: 'If a shared tool is missing, refresh the tool list in the connected app, reconnect or start a new session. Saving the same permissions again discards open changes and does not refresh the app.',
            },
            inheritance: {
                title: 'Inherited settings and novel boundaries',
                body: 'Before you save a separate selection, connected apps inherit the enabled Assistant tools in each active workspace. Card access includes drafts. Conversation access starts off. For novels, share all eligible novels or restrict reading to one novel through a selected scene.',
            },
            reviewFlow: {
                title: 'Review pending changes',
                body: 'Notifications → Needs approval lists pending changes across workspaces, even after you mark the notices as read. Check the workspace, destination and Exact changes (JSON). Confirm any deletions before choosing Approve and save. The editor of an open card or lorebook also says when a change is waiting and reviews it right there: once you approve it, it goes into the form, and where you had unsaved text you decide between the two. In MCP connections → Changes, choose Refresh or All open to find accepted changes still awaiting a save. You can select Save now or Withdraw approval.',
            },
            conflicts: {
                title: 'Safe against stale edits',
                body: 'If the target changed while a proposal was waiting, a stale proposal cannot overwrite your work. Refresh the list, reject the old proposal if it is still open and ask the app to read the latest version before trying again.',
            },
        },
    },
    es: {
        eyebrow: 'Apps conectadas',
        title: 'Conector MCP',
        intro: 'Conecta tu espacio de Reverie con Claude, Codex, ChatGPT o Gemini mediante MCP. Inicia sesión por OAuth sin claves de API. Revisa cada cambio o permite que la app apruebe y guarde sus propias propuestas. Las ediciones de cartas y lorebooks existentes quedan en borrador hasta que las publiques.',
        addressNote: 'El servidor se identifica como Magic Worlds y limita cada consulta o edición a un único espacio de trabajo autorizado.',
        jump: 'En esta página',
        openGuide: 'Abrir la guía completa de MCP',
        showMatches: 'Ver coincidencias en MCP',
        openAssistant: 'Abrir Asistente general',
        emptyTitle: 'Nada en la guía MCP coincide',
        emptyBody: 'Prueba otro término o limpia la búsqueda para ver toda la guía MCP.',
        labels: {
            defaultOn: 'Activa por defecto',
            optIn: 'Actívala al necesitarla',
            readOnly: 'Solo lectura',
            reviewedWrite: 'Requiere aprobación',
            acceptWrite: 'Acepta por ti',
            copyCommand: 'Copiar comando',
            copyPrompt: 'Copiar prompt',
            copied: 'Copiado',
            copyFailed: 'Copia manualmente',
            prompt: 'Ejemplo de prompt',
            steps: 'Cómo funciona',
            requires: 'Herramientas compartidas',
            readGroup: 'Lectura e inspección',
            editGroup: 'Creación, edición y organización',
            limitsGroup: 'Qué no hace MCP',
        },
        teaser: {
            summary: 'Pide a una app conectada que consulte tu espacio, organice colecciones, edite una tarjeta o un lorebook o envíe imágenes a Chara Studio. Tú eliges quién aprueba los cambios.',
            clientsBadge: 'Claude · Codex / ChatGPT · Gemini',
            readBadge: '{{count}} grupos de lectura',
            editBadge: '{{count}} grupos de edición · autoaprobación opcional',
        },
        sections: {
            clients: {
                jump: 'Conectar una app',
                eyebrow: 'Configuración',
                title: 'Conecta Claude, Codex, ChatGPT o Gemini',
                intro: 'Agrega la dirección del servidor en tu aplicación, inicia sesión con tu cuenta de Reverie y autoriza el acceso OAuth. Después indica el espacio de trabajo que quieres usar.',
            },
            capabilities: {
                jump: 'Qué puedes delegar',
                eyebrow: 'Capacidades',
                title: 'Todo lo que puedes delegar por MCP',
                intro: 'Las etiquetas indican los permisos iniciales de las cuentas con acceso. Consulta Conexiones MCP en el espacio elegido para ver qué compartes. Las herramientas de colecciones, la creación de recursos y la autoaprobación siempre requieren permiso explícito.',
            },
            workflows: {
                jump: 'Flujos de ejemplo',
                eyebrow: 'En la práctica',
                title: 'Ejemplos de flujos para probar',
                intro: 'Indica el espacio en cada petición. Por defecto revisas y guardas las propuestas en Reverie. Con Aceptar sus propios cambios, la app puede aceptar y aplicar sus propuestas. Comprueba el recibo para confirmar cada guardado.',
            },
            safety: {
                jump: 'Permisos y revisión',
                eyebrow: 'Control',
                title: 'Permisos, alcance y revisión humana',
                intro: 'Tú decides qué comparte cada espacio. Revisa las propuestas en Notificaciones o Conexiones MCP. Una app solo puede aprobar sus propios cambios si se lo permites expresamente.',
            },
        },
        firstStep: {
            title: 'Empieza nombrando un espacio de trabajo',
            body: 'Pregunta «¿Qué espacios de trabajo puedo usar?». Luego elige uno, por ejemplo «Lista las cartas de Mi biblioteca». Pide a la app que compruebe las herramientas compartidas en ese espacio antes de editar. La lista inicial puede incluir herramientas de otros espacios.',
        },
        clients: {
            claude: {
                title: 'Claude y Claude Code',
                badge: 'Web, escritorio y CLI',
                body: 'En Claude, abre Personalizar → Conectores y añade un conector personalizado con la dirección del servidor. Conecta Magic Worlds y actívalo en el chat. En Claude Code, ejecuta el comando, abre /mcp y selecciona Magic Worlds para iniciar sesión en el navegador.',
            },
            codex: {
                title: 'Codex y ChatGPT',
                badge: 'App, plugin y CLI',
                body: 'En Plugins, conecta Magic Worlds si aparece en la lista. Si tu espacio admite servidores personalizados, elige + → Agregar servidor MCP personalizado, introduce la dirección, crea e instala el plugin y selecciónalo con @ en un chat nuevo. En escritorio, ve a Ajustes → Servidores MCP → Agregar servidor, elige Streamable HTTP, guarda y reinicia. Pulsa Autenticar si se solicita. En Codex CLI, ejecuta el comando y luego codex mcp login magic-worlds si aún falta iniciar sesión.',
            },
            gemini: {
                title: 'Gemini CLI y clientes compatibles',
                badge: 'Streamable HTTP',
                body: 'Ejecuta el comando para registrar el servidor Streamable HTTP. En Gemini CLI, escribe /mcp auth magic-worlds y completa el inicio de sesión en el navegador. El servidor de autorización debe reconocer el registro del cliente o su documento de metadatos.',
            },
        },
        capabilities: {
            guideRead: {
                body: 'Busca en la guía de Reverie en español o inglés para resolver dudas sobre funciones, ubicar pantallas y citar instrucciones oficiales.',
            },
            cardsRead: {
                body: 'Busca personajes, personas, mundos, objetos y plantillas de aventura. Lee borradores o versiones publicadas, consulta vínculos y comprueba usos. Pide una revisión para saber el nivel de la carta y qué le falta, con las mismas reglas que el editor y sin otra IA. Para Chara Studio, pide la proporción y el orden de las celdas antes de generar la imagen.',
            },
            lorebooksRead: {
                body: 'Busca lorebooks por nombre, etiquetas, claves de activación o contenido. Lee metadatos, ajustes y entradas completas, y rastrea enlaces explícitos con cartas, recursos y novelas.',
            },
            novelsRead: {
                body: 'Busca títulos, frases literales entre manuscritos o pasajes relevantes dentro de una novela. Lee escenas elegibles, resúmenes verificados, hechos aprobados, estructura y copias del Códice respetando el límite de escena.',
            },
            resourcesRead: {
                body: 'Busca y lee archivos Markdown y de texto plano guardados para lorebooks y comprueba qué lorebooks los usan. Nunca descarga URLs externas incluidas en el texto.',
            },
            conversationsRead: {
                body: 'Busca chats de personaje, chats de grupo, sesiones de aventura y tus mensajes del Asistente general por título, participante o texto, y lee transcripciones en orden.',
            },
            cardsEdit: {
                body: 'Crea una carta o cambia una existente, incluso un solo atributo sin tocar el resto. Las existentes conservan un borrador privado hasta que lo publiques. Las nuevas se incorporan a tu biblioteca al guardarse. Para un personaje o una persona ya guardados, envía una imagen de la app conectada. En Chara Studio → Borradores de imagen puedes revisar las imágenes pendientes y guardarlas o rechazarlas. Los borradores guardados aparecen en su recuadro y en Historial de imágenes. Elige Usar de portada para cambiar la portada de la biblioteca. Las apps conectadas tienen la instrucción de cambiar solo lo que pides y de aplicar sus propias sugerencias solo cuando las aceptas o les pides que usen su criterio.',
            },
            lorebooksEdit: {
                body: 'Crea un lorebook o propón cambios en sus metadatos y entradas. Un lorebook nuevo nace con su primera versión publicada. Las ediciones de uno existente quedan en un borrador privado hasta que lo publiques. Al revisar una propuesta puedes dejar fuera algunos de sus cambios: la app sabrá cuáles. Eliminar entradas requiere confirmación tuya o de la app autorizada.',
            },
            collectionsRead: {
                body: 'Lista las colecciones de un espacio con su número de cartas, búscalas por nombre y recorre por páginas las cartas de una colección, si quieres filtradas por tipo. Una carta puede estar en varias colecciones.',
            },
            collectionsEdit: {
                body: 'Crea una colección, cambia su nombre, descripción o posición, o elimínala. Las ediciones y eliminaciones indican la versión que la app leyó por última vez, así que nunca se sobrescribe un cambio que hiciste en Reverie. Eliminar una colección conserva todas las cartas y requiere confirmación tuya o de la app autorizada.',
            },
            collectionMembersEdit: {
                body: 'Añade cartas a una colección, quítalas o muévelas de una colección a otra, hasta 200 cartas por solicitud. La propuesta enumera las cartas afectadas. Organizar nunca edita, elimina ni publica una carta.',
            },
            resourcesCreate: {
                body: 'Usa texto, adjunta un archivo .md, .txt o .pdf en la app conectada o comparte el enlace público de una página web o un PDF. Magic Worlds convierte los PDF adjuntos a Markdown en su servidor y usa OCR sin conexión para las páginas escaneadas cuando está disponible. Magic LLM envía los enlaces públicos a Jina Reader. Lee el texto completo antes de aprobar. Si supera los 524.288 caracteres por recurso, se rechaza entero. Los archivos y enlaces comparten el límite de 6 importaciones por minuto por usuario y cliente. Para usar el recurso en los chats, vincúlalo a un lorebook y genera sus metadatos. Las apps nunca editan ni eliminan recursos.',
            },
            changesAccept: {
                body: 'Está desactivado por defecto. Comparte primero una herramienta de edición. Este permiso permite que cada app conectada acepte sus propias propuestas en este espacio. La app debe llamar a accept y luego a apply en la herramienta de edición original. Un cambio en estado approved aún está sin guardar. El estado committed con recibo confirma el guardado. Cada usuario y cliente dispone de 10 intentos de aprobación por minuto.',
            },
        },
        limits: {
            readOnlyContent: {
                title: 'Los recursos solo se crean. Las novelas y los chats son de solo lectura',
                body: 'MCP puede analizar manuscritos, recursos guardados y conversaciones. Con Crear recursos, una app puede añadir recursos nuevos, pero nunca edita ni elimina ninguno. Edita las fuentes guardadas en Recursos y la prosa en Story Studio. Las apps conectadas no pueden cambiar el historial de chat.',
            },
            singleWorkspace: {
                title: 'Un solo espacio por acción',
                body: 'Elige un único espacio autorizado para cada búsqueda, lectura o edición. Usa Reverie para crear, renombrar, archivar, restaurar o eliminar espacios.',
            },
            noMediaOrModels: {
                title: 'La imagen se genera en tu app',
                body: 'Crea la imagen en la app conectada. Envía un PNG, JPEG o WebP estático de hasta 20 MiB y 16 777 216 píxeles. Las descargas requieren un enlace HTTPS público sin redirecciones, un lado mayor de hasta 4096 px y un margen del 3 % en la proporción de la plantilla. La app puede cobrarte. MCP no puede generar imágenes en Reverie, leer claves ni cambiar modelos.',
            },
            humanApproval: {
                title: 'Elige quién aprueba los cambios',
                body: 'Al aprobar en Reverie guardas el cambio. Solo tú publicas las ediciones de tarjetas y lorebooks existentes. Cada usuario y cliente puede iniciar 30 cambios por minuto entre todos los espacios. Cada conexión puede mantener 20 abiertos por espacio. Una preparación sin propuesta caduca a las 24 horas, una propuesta pendiente a los 7 días y un cambio aceptado sin guardar a las 24 horas de la aceptación.',
            },
        },
        workflows: {
            createCard: {
                title: 'Crear un personaje o mundo desde una idea',
                summary: 'Diseña un personaje, persona, mundo u objeto en Claude, Codex o Gemini y guárdalo directamente en el espacio que elijas.',
                prompt: 'En mi espacio «Mi biblioteca», crea un personaje llamado Mara Vance: una farera curtida que oculta un viejo pacto marítimo, con un saludo inicial directo, tres grupos de atributos y activadores específicos.',
                step1: 'En Asistente general → Contexto, activa Leer y buscar tarjetas y Crear y editar tarjetas. Comprueba que ambas estén compartidas en Conexiones MCP → Permisos.',
                step2: 'Envía tu idea en la app conectada. Preparará la carta y comprobará los permisos del espacio.',
                step3: 'Con la autoaprobación activa, la app acepta y guarda la carta. Si está desactivada, abre Notificaciones → Por aprobar, revisa la propuesta y elige Aprobar y guardar.',
                step4: 'La carta guardada aparece en tu Biblioteca. El chat puede consultar el comprobante con status.',
            },
            editCardDraft: {
                title: 'Pulir una carta existente en borrador privado',
                summary: 'Delega correcciones de estilo, dirección de roleplay o limpieza de activadores sin tocar la carta publicada con la que ya juegas.',
                prompt: 'En «Mi biblioteca», lee el personaje Mara Vance, resume su saludo a tres frases y propón un parche que añada dos activadores específicos sin cambiar sus atributos.',
                step1: 'El cliente lee el borrador actual o la carta publicada, puede pedir su revisión y prepara un cambio parcial.',
                step2: 'Con aprobación manual, pulsa Revisar cambio en Notificaciones. Abre Cambios exactos (JSON) para comparar los valores anteriores (before) y los propuestos (after).',
                step3: 'Elige Aprobar y guardar o deja que la app acepte y aplique el cambio. Revisa el borrador privado y publícalo cuando quieras.',
            },
            auditLorebook: {
                title: 'Auditar, ampliar o depurar un lorebook',
                summary: 'Detecta claves de activación repetidas, redacta entradas nuevas a partir de tus cartas o retira entradas sobrantes con seguridad.',
                prompt: 'En «Mi biblioteca», lee el lorebook «Lore del puerto» y mis cartas de mundo. Detecta claves que se solapen, redacta dos entradas que falten sobre el Gremio de la Marea y propón la actualización del lorebook.',
                step1: 'Activa lectura y edición de lorebooks (y lectura de cartas si cruzas referencias) y compártelas en Conexiones MCP.',
                step2: 'El cliente inspecciona las entradas actuales y propone altas, ajustes o eliminaciones concretas.',
                step3: 'Con aprobación manual, revisa cada entrada en Conexiones MCP y desactiva Incluir en lo que no quieras. Si conservas alguna eliminación, activa el interruptor de confirmación antes de aprobar.',
                step4: 'Los cambios guardados quedan en el borrador del lorebook. Publícalo en Lorebook Studio cuando quieras que los chats los usen.',
            },
            novelContinuity: {
                title: 'Comprobar continuidad entre novela, chats y lore',
                summary: 'Cruza escenas de un manuscrito, sesiones guardadas y lorebooks, respetando un límite de escena si no quieres incluir capítulos posteriores.',
                prompt: 'En «Mi biblioteca», busca menciones del faro oeste en mi novela «Sal y faroles», compáralas con mi chat guardado con Mara y señala contradicciones o entradas de lore que falten.',
                step1: 'Comparte las herramientas de lectura de novelas, lorebooks y conversaciones. Para limitar el acceso a la novela, elige una novela y la última escena en Alcance de lectura de novelas y comprueba que Conexiones MCP → Permisos muestre el mismo límite antes de guardar.',
                step2: 'El cliente busca pasajes literales, resúmenes verificados, hechos aprobados y transcripciones en orden.',
                step3: 'Revisa las citas. Si luego pides un cambio en un lorebook, también necesitas Crear y editar libros de lore y una aprobación aparte.',
            },
            buildAdventure: {
                title: 'Armar o actualizar una plantilla de aventura',
                summary: 'Combina personajes y mundos de tu espacio en una nueva plantilla de aventura, o ajusta la premisa y el elenco de una existente.',
                prompt: 'En «Mi biblioteca», lista mis personajes y mundos y prepara una nueva plantilla de aventura ambientada en Puerto Ceniza con Mara Vance y objetivos iniciales claros.',
                step1: 'El cliente consulta las cartas autorizadas del espacio y prepara la plantilla con el elenco elegido.',
                step2: 'Con aprobación manual, revisa y guarda la propuesta en Conexiones MCP. Las ediciones de una plantilla existente quedan en borrador. Las sesiones nuevas usan la versión publicada hasta que publiques el borrador.',
                step3: 'Una vez guardada, inicia una sesión cuando quieras desde Biblioteca o Inicio.',
            },
            mapLibrary: {
                title: 'Inventariar y mapear relaciones en un espacio grande',
                summary: 'Pide a un agente externo que audite la estructura de tu espacio, encuentre dónde se usa una carta o un lorebook y recorra listas paginadas sin omitir registros.',
                prompt: 'En «Mi biblioteca», lista todos mis mundos y lorebooks, mapea qué cartas y novelas usan «Lore del puerto» y señala qué personajes no tienen activadores.',
                step1: 'Comparte solo los grupos de lectura que quieras auditar (cartas, lorebooks, novelas o recursos), sin dar permiso de edición.',
                step2: 'El cliente recorre cada página con cursores y mapea estructura, vínculos y referencias inversas.',
                step3: 'Usa el informe para decidir qué cartas o lorebooks conviene mejorar después.',
            },
            organizeLibrary: {
                title: 'Ordenar una biblioteca en colecciones',
                summary: 'Deja que una app conectada agrupe tus cartas por facción, arco o escenario sin tocar las cartas.',
                prompt: 'En «Mi biblioteca», crea las colecciones «Villanos» y «Puerto Ceniza», mueve todos los antagonistas de «Sin ordenar» a «Villanos» y añade a «Puerto Ceniza» todas las cartas ambientadas allí.',
                step1: 'Comparte Leer y buscar tarjetas, Leer colecciones, Crear y editar colecciones y Organizar tarjetas en colecciones.',
                step2: 'La app lee las tarjetas y las colecciones. Guarda primero cada colección nueva para que la app pueda usar su identificador al preparar altas o traslados. Cada propuesta enumera las tarjetas afectadas.',
                step3: 'Aprueba cada cambio en Conexiones MCP o deja que la app lo acepte y lo aplique. Si se pierde la respuesta, consulta status antes de reintentar con el mismo identificador de petición y los mismos datos.',
            },
            collectResources: {
                title: 'Reunir material de consulta como recursos',
                summary: 'Convierte notas de investigación, archivos adjuntos y enlaces públicos en recursos para tus lorebooks.',
                prompt: 'En «Mi biblioteca», crea un recurso llamado «Historia de Puerto Ceniza» a partir del archivo adjunto puerto-ceniza.pdf, y otro desde https://example.com/wiki/puerto-ceniza con los activadores «Puerto Ceniza» y «Gremio de la Marea».',
                step1: 'En Asistente general → Contexto, activa Leer recursos guardados. Después comparte Leer recursos guardados y Crear recursos en Conexiones MCP → Permisos.',
                step2: 'La app envía cada fuente con un título. Abre la propuesta en Notificaciones → Por aprobar, elige Leer el texto completo y apruébala si es correcta.',
                step3: 'El recurso aparece en Recursos. Adjúntalo a un lorebook y genera sus metadatos cuando deba informar los chats.',
            },
        },
        safety: {
            whereToManage: {
                title: 'Gestiona el acceso por espacio',
                body: 'Abre Asistente general → Contexto → Conexiones MCP → Permisos. Guardar permisos define las herramientas de todas las conexiones de este espacio. Revocar acceso deja de compartirlas aquí. Ambas acciones descartan todas las propuestas sin guardar, incluso las que ya aceptó una app.',
            },
            refreshTools: {
                title: 'Actualiza las herramientas tras cambiar los permisos',
                body: 'Si falta una herramienta compartida, actualiza la lista en la app conectada, vuelve a conectarla o inicia una sesión nueva. Volver a guardar los mismos permisos descarta los cambios abiertos y no actualiza la app.',
            },
            inheritance: {
                title: 'Ajustes heredados y alcance de novelas',
                body: 'Hasta que guardes una selección propia, las apps conectadas heredan las herramientas del Asistente habilitadas en cada espacio activo. El acceso a tarjetas incluye borradores. El de conversaciones empieza desactivado. Puedes compartir todas las novelas disponibles o limitar la lectura a una sola hasta la escena elegida.',
            },
            reviewFlow: {
                title: 'Revisa los cambios pendientes',
                body: 'Notificaciones → Por aprobar reúne los cambios pendientes de todos tus espacios aunque marques los avisos como leídos. Comprueba el espacio, el destino y los Cambios exactos (JSON). Confirma las eliminaciones antes de pulsar Aprobar y guardar. El editor de una tarjeta o un lorebook abierto también avisa de que hay un cambio en espera y lo revisas ahí mismo: al aprobarlo entra en el formulario y, donde tenías texto sin guardar, eliges entre los dos. En Conexiones MCP → Cambios, pulsa Actualizar o elige Todos para ver los cambios aceptados sin guardar. Puedes pulsar Guardar ahora o Retirar aprobación.',
            },
            conflicts: {
                title: 'Protección frente a cambios desactualizados',
                body: 'Si el contenido cambió mientras la propuesta estaba pendiente, una versión desactualizada no puede sobrescribir tu trabajo. Actualiza la lista, rechaza la propuesta anterior si sigue abierta y pide a la app que lea la última versión antes de volver a intentarlo.',
            },
        },
    },
} as const
