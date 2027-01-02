# Credits

Generating content uses credits. Every account follows the same policy, `credits.6`. There is no plan to choose, no subscription and no payment integration.

An access group decides what an account can open. Credits decide how much it can generate. The two are separate, and changing a group never adds credits.

The client reads the balance, the limits and every price from `GET /user/credits` and shows them in Profile and beside each action. It does not hold a price list of its own. The tables below restate the published policy. The HTTP contract is in the API repository, `docs/api_usage/credits.md`.

Code: [credits.types.ts](../src/shared/types/credits.types.ts), [creditsContract.ts](../src/infrastructure/api/creditsContract.ts), [features/credits](../src/features/credits/).

## Allowance

- An account gets **100 included credits per UTC day**, which starts at 00:00 UTC.
- It also has **1,000 included credits per 30-day cycle**. Each account has its own cycle start.
- The amount available now is the lower of the two remainders. With 70 left today and 12 left in the cycle, 12 can be spent.
- All workspaces of an account share the balance and the limits.
- Credits are reserved when an action starts and settled when the result is delivered. What was reserved and not used returns to the balance.
- Promotional credits come from codes and email offers. Test credits are granted by an administrator. Both are kept apart from the included credits.
- When the included credits do not cover an action, the app asks before it uses another source. One source pays for the whole action, and in a call for each charge. Automatic images and narration use included credits only.

A chat turn can produce several charges. Text, an illustration and narration are priced separately.

## Prices and limits

Prices apply to work that runs on the app's own provider keys. Rows that share a limit share it across all workspaces.

| Activity | Price in credits | Limit per UTC day | At the same time |
| --- | --- | --- | ---: |
| One-to-one chat | 2 per turn | 50 chat turns | 2 |
| Group chat | 3 per turn, whatever the cast size | 50 chat turns | 2 |
| Adventure | 3 per turn | 50 chat turns | 2 |
| Generate a card | 2 | 40 creation actions | 2 |
| Card assistant | 3 per turn | 40 creation actions | 2 |
| Lorebook assistant | 1 per turn | 40 creation actions | 2 |
| General assistant | 5 per turn | 40 creation actions | 2 |
| Story Studio writing | 2 per generation | 40 creation actions | 2 |
| Novel assistant | 5 per turn | 40 creation actions | 2 |
| Extract a lorebook resource | 8 per resource | 5 extractions | 1 |
| Scene illustration | 1 to 3, or 2 to 20 with references | 20 images | 2 |
| Card image or Chara Studio sheet | 2 to 5, or 4 to 22 with references | 5 images | 1 |
| Theme song | By model and length | 1 song | 1 |
| Narration | By length and voice model | 12 turns and 2,400 characters | 2 |
| Voice call | 1 per 10 seconds of audio, or part of it | 30 credits and 300 seconds | 1 |
| Voice preview | 0 for the first three new previews of the day, then 1 | 6 previews | 1 |

More credits do not raise a daily limit. An account that has made its five card images waits for the next UTC day.

An attempt that fails after it was sent to a provider can still count against the daily limit, even when its credits are returned.

### Text

The price is fixed per activity. The length of the message, the history and the reply do not change it. Claude Sonnet 5.5, Claude Sonnet 5.6, Claude Haiku 5.5 and GPT-6.2 Sol cost the same. A model without a price cannot run on the app's key, and the API refuses it with `CREDIT_TARIFF_UNAVAILABLE`.

### Images without references

| Model | Scene, 16:9 | Card, 16:9 | Card, 3:4 | Card, 1:1 |
| --- | ---: | ---: | ---: | ---: |
| FLUX.1 schnell | 1 | 2 | 2 | 2 |
| Z-Image Turbo, FLUX.2 klein 9B | 1 | 3 | 3 | 3 |
| Krea 2 Turbo, Muse Image | 2 | 3 | 3 | 3 |
| GPT Image 2.5 Flare or Sunburst | 1 | 3 | 3 | 3 |
| GPT Image 2.6 Flare or Sunburst | 3 | 4 | 5 | 5 |

A card image includes the model that writes its description.

### Images with references, and edits

Only the GPT Image models accept references. The price depends on the number of different input images, from 1 to 16. The image being edited counts as one input. A crop and its full image are two inputs. The same file used twice counts once.

| Model and format | 1 input | 2 | 3 | 4 | 8 | 16 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GPT Image 2.5, scene | 2 | 3 | 4 | 5 | 10 | 18 |
| GPT Image 2.5, card, any format | 4 | 5 | 6 | 7 | 11 | 20 |
| GPT Image 2.6, scene | 4 | 5 | 6 | 7 | 11 | 20 |
| GPT Image 2.6, card 16:9 | 5 | 6 | 7 | 8 | 12 | 21 |
| GPT Image 2.6, card 3:4 | 6 | 7 | 8 | 9 | 13 | 22 |
| GPT Image 2.6, card 1:1 | 6 | 8 | 9 | 10 | 14 | 22 |

### Theme songs

A server offers one length. The price covers the writing of the song. The final length of the file and the instrumental option do not change it.

| Model | 60 s | 120 s | 240 s |
| --- | ---: | ---: | ---: |
| ACE-Step | 4 | 6 | 9 |
| Lyria 4 | 14 | 14 | 14 |
| MiniMax Music 3 | 19 | 35 | 67 |

### Narration

Only new audio is charged. Segments that were already generated are free. All new segments of a turn are added together and rounded up once.

| Voice model | Measured in | Credits per 1,000 units |
| --- | --- | ---: |
| ElevenLabs v4 | Characters | 11 |
| Fish Audio Drama 3 | UTF-8 bytes | 2 |
| Fish Audio S2.1 Pro | UTF-8 bytes | 2 |
| Fish Audio S3 Pro | UTF-8 bytes | 2 |

The daily limit always counts characters, also for models that are measured in bytes. Accented letters and emoji take more than one byte.

### Calls and previews

A call adds the recognized speech of the player and the speech delivered by the character. Silence costs nothing. The model that answers and its voice are included.

Catalog samples and previews that were generated before are free and do not count against the six daily previews.

## Actions that cost nothing

- Text or images on a personal provider key. The daily limits still apply, and the provider can charge the owner of the key. Other media of the same turn keep their price.
- Editing by hand, uploading an image, storing a resource or importing a PDF.
- Viewing, comparing, linking or undoing something already generated, and playing existing audio.
- Reading and proposing changes from a connected app through [MCP](mcp.md), including an image that app provides.

## Not built: quota groups

Today the allowance and the daily limits are the same for every account, administrators included. This proposal would let an administrator change them by group.

**Decision needed.** Whether to add quota groups beside access groups. An access group would keep saying what an account can open. A quota group would say how much it can use. An account would have one of each.

**Scope.**

- Each group could set the included credits per day and per cycle, the daily limit and the simultaneous limit of each activity, the narration characters, the call time and the free previews.
- Accounts of one group share the settings. Each account keeps its own counters, common to all its workspaces.
- The default group keeps the limits listed above. A second group with higher limits would serve testing.
- Prices, provider limits and technical limits stay the same for everyone.
- An administrator creates, copies and edits groups, assigns accounts and sees the limits that apply to each member.

**Open questions.**

- Which accounts get a group with higher limits?
- When does a lower limit take effect for an account that has already used more than that?
- What happens to open quotes and running jobs when an account changes group?
