/**
 * A copilot that answers from a script, for stories and visual review only: no
 * model, no server, nothing saved. It speaks the same contract the server does,
 * so the editor in front of it is the real one.
 */
import { i18n } from '@/app/i18n'
import { blankEntryDraft } from '@/features/lorebook/lorebookTransforms'
import { assistantConversationFixture, assistantTurnFixture } from '@/test/assistantFixtures'
import type { AiCardRequestOptions, AiOpenCard, AiOpenForm, Lorebook, LorebookEntry, LorebookProposal } from '@/shared'
import type {
    AssistantCardType, AssistantChatMessage, AssistantConversation, AssistantStreamEvent, AssistantTurnRequest, CopilotAsk,
} from '@/shared/types/assistant.types'
import { generateUUID } from '@/utils/uuid'
import type { ApiCategory } from '../engine/categorySerialization'

type Attributes = Record<string, string>
type Categories = Record<string, Attributes>

interface Script {
    card: Record<string, unknown>
    categories: Categories
    /** What it says the second time it is asked for the same place. */
    again: string
    /** Categories to propose, none of them in the editor's own list. */
    extra: Categories
    review: { field?: string; category?: string; attribute?: string; note: string; value?: string }[]
    ideas: string[]
}

const SCRIPTS: Record<AssistantCardType, Script> = {
    character: {
        card: {
            name: 'Mara Voss', race: 'Human',
            description: 'An archivist of the drowned quarter. She trades the names of the dead for news of the living, and keeps the last page of every book she sells.',
            greeting: 'The lamp gutters as you step inside. “We are closed,” Mara says, without looking up. “Unless you have brought me a name.”',
            system_instructions: 'Mara answers in short sentences and never says where she sleeps. If someone names her brother, she changes the subject.',
            triggers: ['Mara', 'archivist', 'the drowned quarter'],
        },
        categories: {
            Personality: { Motivation: 'Find who erased her brother from the register', Fear: 'That she wrote the entry herself', Secret: 'She can read a page only once' },
            Voice: { 'Speech Style': 'Dry, short, with long silences', Catchphrase: 'Paper forgets nothing.' },
        },
        again: 'She wants the register back before the tide takes it.',
        extra: {
            Reputation: { 'Among sailors': 'They say she can find anyone, for a price', 'Among officials': 'A thief with good manners' },
            Workshop: { Location: 'Under the third bridge', 'What it hides': 'A shelf of pages without books' },
        },
        review: [
            { category: 'Personality', attribute: 'Fear', note: 'Nothing scares her yet. A fear gives the others something to press on.', value: 'That her brother left on purpose' },
            { field: 'greeting', note: 'The first message says what happens, but gives nobody a reason to answer.' },
            { note: 'The description and the secret agree with each other.' },
        ],
        ideas: ['Find who erased her brother from the register', 'Buy back the book she never should have sold', 'Leave the quarter before the next flood'],
    },
    world: {
        card: {
            name: 'The Glass Coast', type: 'dark fantasy',
            description: 'A shoreline fused by an old fire. Storms polish the dunes to mirrors, and the villages behind them pay to be reflected.',
            triggers: ['Glass Coast', 'mirror dunes', 'shardwrights'],
        },
        categories: {
            Conflict: { 'Active Conflict': 'The shardwrights stopped the harvest. The harbour has light for nine more nights.', Scarcity: 'Fresh water' },
            Factions: { 'Ruling Power': 'The House of Lamps, which rents out the light', 'Rival Power': 'The shardwrights' },
            Scenes: { 'Things to Do': 'Cross the dunes at noon without casting a reflection' },
            Sensory: { Sights: 'Green glare, black sails, windows covered with cloth', Sounds: 'Sand singing under the wheels' },
        },
        again: 'Two villages claim the same reflection, and the storm that decides it is a day away.',
        extra: {
            Customs: { Greeting: 'Nobody looks at a stranger’s shadow', Mourning: 'The mirrors stay covered for nine days' },
            Economy: { Currency: 'Lamp oil, by the measure', 'What is traded at night': 'Reflections' },
        },
        review: [
            { category: 'Conflict', attribute: 'Active Conflict', note: 'The conflict has two sides but no deadline.', value: 'The harvest stops in nine nights, and the harbour goes dark with it.' },
            { field: 'triggers', note: 'None of the keywords is a name a player would say out loud.' },
        ],
        ideas: ['The harvest stopped and the harbour is going dark', 'A mirror returned the wrong face', 'The storm is late for the first time'],
    },
    item: {
        card: {
            name: 'The ninth lantern', alias: 'Vela', type: 'relic', rarity: 'rare',
            description: 'A lantern that lights only what someone tried to hide. It is warm to the touch even when it is out.',
            effects: ['Shows what was hidden in the last nine nights', 'Goes out in front of a liar'], requirements: ['A drop of lamp oil from the harbour'], limitations: ['One use each night'],
            origin: 'Made by the last lamplighter of the coast', value: 'A house by the sea', triggers: ['ninth lantern', 'Vela'],
        },
        categories: {
            Use: { "How It's Used": 'Say aloud what you are looking for and open the shutter', Cost: 'It forgets one thing you had hidden' },
            Whereabouts: { Owner: 'The widow of the lamplighter', Location: 'Under the counter of her shop' },
        },
        again: 'Open the shutter in the dark and wait for it to choose.',
        extra: { Care: { Fuel: 'Only oil from the harbour', 'If it breaks': 'What it showed comes back dark' }, Rumours: { 'In the market': 'It belonged to nine thieves' } },
        review: [{ category: 'Use', attribute: 'Cost', note: 'It costs nothing to use, so nobody would ever put it down.', value: 'It forgets one thing you had hidden' }],
        ideas: ['It opens when you name what you lost', 'You trade it a secret', 'It only works for whoever stole it'],
    },
    adventure_template: {
        card: {
            name: 'Nine nights of oil', triggers: ['harbour', 'lamp oil'],
            description: 'You arrive at the harbour the day the lamps are rationed. Someone paid your passage and never came to meet you.',
        },
        categories: {
            Opening: { 'Opening Scene': 'The ferry leaves before you can ask for your trunk. On the pier, a child holds a sign with your name misspelled.' },
            Stakes: { "What's at Stake": 'The harbour goes dark, and the ships stop coming', 'Ticking Clock': 'Nine nights of oil' },
            Opposition: { Antagonist: 'The House of Lamps', 'Their Goal': 'Sell the last light to one buyer' },
        },
        again: 'The pier is empty except for a trunk with your name on it, and it is not yours.',
        extra: { Rumours: { 'At the inn': 'The last lamplighter did not drown' }, Rewards: { 'If they succeed': 'A house by the sea, and its debts' } },
        review: [{ category: 'Stakes', attribute: 'Ticking Clock', note: 'Nothing happens if the player waits.', value: 'Nine nights of oil' }],
        ideas: ['The harbour goes dark in nine nights', 'A debt somebody else signed for you', 'The last ship leaves without its captain'],
    },
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    const stop = () => reject(signal?.reason instanceof Error ? signal.reason : new DOMException('Stopped', 'AbortError'))
    if (signal?.aborted) return stop()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(timer); stop() }, { once: true })
})

const stored = (categories: Categories): ApiCategory[] => Object.entries(categories)
    .map(([name, attributes]) => ({ name, description: '', attributes: Object.entries(attributes).map(([attribute, value]) => ({ [attribute]: value })) }))

/** The card's categories with these values in them, the rest as they were. */
function merged(current: unknown, written: Categories): ApiCategory[] {
    const next = (Array.isArray(current) ? current as ApiCategory[] : []).map((category) => ({ ...category, attributes: [...(category.attributes ?? [])] }))
    for (const category of stored(written)) {
        const there = next.find((item) => item.name === category.name)
        if (!there) { next.push({ ...category, attributes: category.attributes ?? [] }); continue }
        for (const attribute of category.attributes ?? []) {
            const at = there.attributes.findIndex((item) => Object.keys(attribute)[0] in item)
            if (at < 0) there.attributes.push(attribute)
            else there.attributes[at] = { ...there.attributes[at], ...attribute }
        }
    }
    return next
}

interface Answer { text: string; changes?: Record<string, unknown>; reply?: Record<string, unknown> }

function answer(cardType: AssistantCardType, ask: CopilotAsk | undefined, current: Record<string, unknown>, message: string): Answer {
    const script = SCRIPTS[cardType]
    if (!ask) {
        return {
            text: `I went over the description with that in mind: *${message}*`,
            changes: { description: script.card.description },
            reply: { quick_replies: ['Make it shorter', 'Give me another version'] },
        }
    }
    if (ask.kind === 'categories') return { text: 'With what the card already tells, these would give it more to play with.', changes: { category: merged(current.category, script.extra) } }
    if (ask.kind === 'review') return { text: 'I read the whole card. These are the places I would look at first.', reply: { review: script.review } }
    const places = ask.places ?? []
    if (ask.kind === 'ideas') return { text: 'Three ways it could go. Pick one or write your own.', reply: { quick_replies: script.ideas } }
    const changes: Record<string, unknown> = {}
    const categories: Categories = {}
    for (const place of places) {
        if ('field' in place) changes[place.field] = place.rejected ? script.again : script.card[place.field]
        else categories[place.category] = { ...categories[place.category], [place.attribute]: place.rejected ? script.again : script.categories[place.category]?.[place.attribute] ?? script.again }
    }
    if (Object.keys(categories).length > 0) changes.category = merged(current.category, categories)
    return { text: places.length === 1 ? 'I kept to what the card already says.' : 'I wrote what was missing from what the card already tells. Change anything you like.', changes }
}

type Kind = 'card' | 'lorebook'

/** What a scripted turn leaves behind: the tool the reply called, what its call and its result carry, and what the final event adds. */
interface ScriptedTurn { text: string; tool: string; args?: Record<string, unknown>; result?: Record<string, unknown>; event?: Record<string, unknown> }

/** A conversation that writes its replies word by word and keeps every turn, the way the server sends them. Speed is per word, slow enough to see it write. */
function scriptedConversation<K extends Kind>(
    kind: K, speed: number, scope: (body: Partial<AssistantTurnRequest<K>>) => Partial<AssistantConversation>,
    turn: (body: AssistantTurnRequest<K>, requestId: string) => ScriptedTurn, saved: () => Record<string, unknown> = () => ({ target: null, target_cas: null }),
) {
    let sequence = 100
    let history: AssistantChatMessage[] = []
    let conversation = assistantConversationFixture(kind)
    const open = () => ({ conversation, messages: history, ...saved() })
    return {
        createAssistantConversation: async (body: Partial<AssistantTurnRequest<K>>) => {
            history = []
            conversation = assistantConversationFixture(kind, { conversation_id: conversation.conversation_id + 1, ...scope(body) })
            return open()
        },
        getAssistantConversation: async () => open(),
        streamAssistantMessage: async (conversationId: number, body: AssistantTurnRequest<K>, onEvent: (event: AssistantStreamEvent<K>) => void, options: { requestId?: string; signal?: AbortSignal } = {}) => {
            const requestId = options.requestId ?? 'story-turn'
            const { text, tool: name, args, result, event } = turn(body, requestId)
            await wait(speed * 20, options.signal)
            for (const word of text.split(/(?<= )/)) {
                onEvent({ type: 'assistant_delta', request_id: requestId, delta: word })
                await wait(speed, options.signal)
            }
            const base = { conversation_id: conversationId, status: 'completed' as const, metadata: { request_id: requestId } }
            const [asked, answered, tooled] = [sequence, sequence + 1, sequence + 2]
            sequence += 3
            const user = { ...base, message_id: asked, sequence_no: asked, role: 'user' as const, content: body.message }
            const assistant = {
                ...base, message_id: answered, sequence_no: answered, role: 'assistant' as const, content: text, tool_name: name,
                tool_calls: [{ id: `call-${answered}`, type: 'function', function: { name, arguments: JSON.stringify({ response: text, ...args }) } }],
            }
            const tool = { ...base, message_id: tooled, sequence_no: tooled, role: 'tool' as const, content: JSON.stringify({ applied_actions: [], target_id: null, ...result }), tool_call_id: `call-${answered}`, tool_name: name }
            // A final event carries the whole conversation, the way the server sends it.
            history = [...history, user, assistant, tool]
            onEvent({ type: 'final', ...assistantTurnFixture(kind, requestId, { conversation, user_message: user, assistant_message: assistant, tool_message: tool, messages: history, ...event } as never) } as AssistantStreamEvent<K>)
        },
    }
}

/** The copilot of a card, and the generation that writes a whole one into the form. */
export function copilotScript(speed = 18) {
    return {
        ...scriptedConversation('card', speed, (body) => ({ card_type: body.card_type ?? 'character' }), (body) => {
            const current = (body.current ?? {}) as Record<string, unknown>
            const reply = answer(body.card_type, body.ask, current, body.message)
            const changes = Object.entries(reply.changes ?? {}).map(([field, after]) => ({ field, before: current[field] ?? null, after }))
            const proposal = reply.changes ? { proposal: { changes } } : {}
            return { text: reply.text, tool: reply.changes ? 'mw_patch_card' : 'mw_no_card_change', args: reply.reply, result: proposal, event: proposal }
        }),
        writeOpenCard: async (cardType: AssistantCardType, _description: string, _form: AiOpenForm, options: AiCardRequestOptions = {}): Promise<AiOpenCard> => {
            const { card, categories } = SCRIPTS[cardType]
            const whole = { ...card, category: stored(categories) }
            const leaves: { path: (string | number)[]; text: string }[] = []
            const walk = (value: unknown, path: (string | number)[]) => {
                if (typeof value === 'string') { if (value) leaves.push({ path, text: value }) }
                else if (Array.isArray(value)) value.forEach((item, index) => walk(item, [...path, index]))
                else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => walk(item, [...path, key]))
            }
            walk(whole, [])
            await wait(speed * 20, options.signal)
            for (const { path, text } of leaves) {
                let written = ''
                for (const word of text.split(/(?<= )/)) {
                    written += word
                    options.onEvent?.({ type: 'preview', path, text: written, request_id: options.requestId ?? 'story-card' })
                    await wait(speed, options.signal)
                }
            }
            return { ...whole, request_id: options.requestId ?? 'story-card', llm_execution: assistantTurnFixture('card', 'story-card').llm_execution } as unknown as AiOpenCard
        },
    }
}

/** Entries to propose for the book of the stories. */
const LORE_ENTRIES: Partial<LorebookEntry>[] = [
    { title: 'The keeper’s toll', entryType: 'rule', keys: ['toll', 'safe passage'], content: 'Nobody crosses Silverwood for free. The keeper takes one true memory, and whoever pays it no longer knows what they gave.' },
    { title: 'The old watchtower', entryType: 'place', keys: ['watchtower', 'tower'], content: 'A tower with no stairs above the first floor. Its lamp is lit on the nights the well shows a star that is still there.' },
    { title: 'The vanished queen', entryType: 'character', keys: ['queen', 'vanished queen'], content: 'She came to the well to forget a promise. The forest still opens a path for anyone who says her name aloud.' },
]
const LORE_SHORT = 'The moonwell shows stars that went out centuries ago. Its keeper trades safe passage for a true memory.'

/** The copilot of a lorebook. What it proposes is a record of its own, read after the reply. */
export function loreScript(saved: Lorebook, speed = 18) {
    const proposals: LorebookProposal[] = []
    const chat = scriptedConversation('lorebook', speed, (body) => ({ lorebook_id: (body as { lorebook_id?: string }).lorebook_id ?? null }), (body, requestId) => {
        const sent = body as unknown as { message: string; current?: Lorebook; draft_key?: string; draft_version?: number; write_stamp?: string }
        const entries = sent.current?.entries ?? []
        const says = (key: string, title = '') => sent.message === i18n.t(`copilot.lorebook.say.${key}`, { entry: title })
        const about = (key: string) => entries.find((entry) => says(key, entry.title))
        const fromCards = [1, 2].some((count) => sent.message.startsWith(i18n.t('copilot.lorebook.say.proposeFrom', { count, cards: '|' }).split('|')[0]))
        const update = (entry: LorebookEntry, field: 'content' | 'keys', after: unknown) =>
            ({ op: 'update' as const, id: entry.id, title: entry.title, field, before: entry[field], after })
        const write = (entry: LorebookEntry) => LORE_ENTRIES.find((item) => item.title === entry.title)?.content
            ?? `What the forest remembers about “${entry.title}”, and what it asks in return for saying it.`

        let text = 'I went over the entry with that in mind.'
        let changes: LorebookProposal['changes'] = []
        const [short, blank, half] = [about('shorten'), about('write'), about('complete')]
        if (short) changes = [update(short, 'content', LORE_SHORT)]
        else if (blank) changes = [update(blank, 'content', write(blank))]
        else if (half) {
            text = 'I completed what the entry was missing.'
            changes = [
                ...(half.keys.length === 0 ? [update(half, 'keys', [half.title.replace(/^the /i, '').toLowerCase()])] : []),
                ...(half.content.trim() ? [] : [update(half, 'content', write(half))]),
            ]
        } else if (says('deepReview')) {
            text = 'I read the whole book. The entries agree with each other, and none of them says who rules the forest now that the queen is gone.'
        } else if (says('propose') || fromCards || !entries.length) {
            text = 'From what the book already tells, these are missing.'
            changes = LORE_ENTRIES.filter((entry) => !entries.some((there) => there.title === entry.title))
                .map((entry) => ({ op: 'add', id: generateUUID(), title: entry.title!, before: null, after: { ...blankEntryDraft(0), ...entry } }))
        } else if (entries[0]) changes = [update(entries[0], 'content', LORE_SHORT)]
        if (changes.length === 0) return { text, tool: 'mw_no_lorebook_change' }
        proposals.unshift({
            version: 1, request_id: requestId, book_id: sent.current?.id ?? null, draft_key: sent.draft_key ?? null, draft_version: sent.draft_version ?? null,
            base_stamp: sent.write_stamp ?? null, review_hash: 'c'.repeat(64), changes, receipt: null,
        })
        return { text, tool: 'mw_propose_lorebook' }
    }, () => ({ target: saved, target_cas: { revision: '2026-09-19T12:00:00', content_hash: 'd'.repeat(64) } }))
    return { ...chat, listLorebookProposals: async () => [...proposals] }
}
