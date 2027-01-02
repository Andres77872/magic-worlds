# Reading a chat turn

This page covers how a chat turn is drawn, what reads badly today and a proposal for the player's turn and the structured replies. The rendering rules in use are in [NarrativeProse.mdx](../src/ui/docs/foundations/NarrativeProse.mdx).

## Today

A reply from the AI arrives as segments: narrator, speech and thought. [ChatMessage.tsx](../src/features/interaction/components/ChatMessage.tsx) draws them in the narrative serif, with Markdown, and [ChatTurn.tsx](../src/features/interaction/components/ChatTurn.tsx) adds the speaker line and the bubble.

- In a one-to-one chat the turn header names the character, so its speech segments carry no second header. Thoughts always keep their header.
- Consecutive segments of the same speaker and kind share one header.
- A reply without segments is drawn as narrator Markdown.
- A reply spoken on a voice call is shown and copied without its speech markup.
- The player's turn is plain text in the interface sans serif. This contrast is a documented design choice.

## Known problems

### Player's turn

| Problem | Where |
| --- | --- |
| The text changes from the serif of the composer to the sans serif of the sent bubble | `ChatMessage.tsx`, [ChatComposer.tsx](../src/features/interaction/components/ChatComposer.tsx) |
| Markdown and action marks (`*action*`, `~action~`, `**stress**`) appear as typed, while the reply below renders them | `ChatMessage.tsx` |
| The speaker line always says "You", even when the chat has a persona. The avatar already uses the persona's name and portrait | `ChatTurn.tsx`, [ChatAvatar.tsx](../src/features/interaction/components/ChatAvatar.tsx) |
| The player's bubble is narrower than the AI's | `ChatTurn.tsx` |
| The inline editor uses the interface font for narrative prose | [EditMode.tsx](../src/features/interaction/components/EditMode.tsx) |

### Structured replies

| Problem | Where |
| --- | --- |
| The gap between two segments is smaller than the gap between two paragraphs of one segment | `ChatMessage.tsx` |
| Long narration is entirely in italics | `.roleplay-narration` in [theme.css](../src/ui/styles/theme.css) |
| A long thought has no mark beyond its header, its color and italics | `.roleplay-thought` in `theme.css` |
| In a group chat the character names are small, uppercase and muted | `ChatMessage.tsx` |
| A group chat shows the "GM" avatar although it has no Game Master | [InteractionCenterPanel.tsx](../src/features/interaction/components/InteractionCenterPanel.tsx), `ChatAvatar.tsx` |
| Editing a structured reply saves plain text, so its narration, speech and thoughts lose their structure | `ChatTurn.tsx` |
| The `.rp-dialogue` and `.rp-thought` rules have no user | `theme.css` |

### Screen readers

| Problem | Where |
| --- | --- |
| Narration after a speech segment has no label, so it sounds like the character is still talking | `ChatMessage.tsx` |
| The segment header announces the character's name twice, once for the avatar and once for the text | `ChatMessage.tsx` |
| The line that says who is writing is not announced. The reader stays silent until the reply is complete | `ChatMessage.tsx` |

## Not built: one narrative style for both sides

**Principle.** The player and the AI write the same scene, so both use the same narrative type and the same Markdown. Side and color show who wrote a turn: ember on the right for the player, arcane on the left for the AI.

| Element | Target |
| --- | --- |
| Player's turn | Narrative type, roleplay size, the same Markdown, lore underlines and action style as the AI |
| Composer and inline editor | The same type and size as the sent message |
| Narration | Its own block, with a screen-reader label when it follows a character |
| Speech in a group | Portrait and a readable name in sentence case |
| Thought | A left border and a light tint along the whole block, besides its header |
| Spacing | More space between segments than between paragraphs of one segment |
| Group header | A group icon or the cast's portraits instead of "GM" |
| Status line | Announced once when the reply starts, without reading the partial text |

Technical notes:

- Standard Markdown joins single line breaks. The player's turn needs them kept, for example with the `remark-breaks` plugin, which is not a dependency today.
- The player's turn should allow only paragraphs and inline marks, so that a stray `#` or `>` does not become a heading or a quote.

### Decisions needed

The proposal reverses the documented contrast between the player and the Game Master. That has to be confirmed first.

| Decision | Options | Recommended |
| --- | --- | --- |
| Long narration | Upright, with italics only for actions, or italics as today | Upright |
| Thoughts in the player's turn | Standard Markdown only, or an explicit syntax for thoughts | Standard Markdown only |
| Label of the player's turn | Persona name with a "You" badge, or the persona name alone with "You" when there is none | The persona name alone |
| Editing a structured reply | Warn that it flattens the segments, or edit each segment | Warn. Editing each segment needs an API change |

### Acceptance criteria

- The player's Markdown, single line breaks and lore underlines render as in an AI reply.
- A group reply with three characters, long narration and a long thought reads well at 760 and 320 px wide.
- A screen reader announces narration after speech, reads each name once and says when a reply starts.
