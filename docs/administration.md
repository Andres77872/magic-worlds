# Administration

Consoles for the people who run the app. They manage accounts, credits, content filters, voices and the models that everyone uses.

| | |
|---|---|
| **Open it** | Account menu → **Admin** |
| **Who can use it** | Root accounts. Other accounts do not see the **Admin** section, and the pages tell them that root access is required. |
| **Related** | [Feature availability](FEATURE_STATUS.md), [Credits and limits](credits.md), [AI settings](ai_settings.md), [Voices and narration](voices.md) |

## The consoles

| Menu entry | Address | What it is for |
|---|---|---|
| **Voice admin** | `#/admin/voices` | The voices that people can choose |
| **App models** | `#/admin/llm-profiles` | The text models of the app |
| **App image models** | `#/admin/image-profiles` | The image models of the app |
| **Moderation** | `#/admin/moderation` | Content filters and their results |
| **Accounts and credits** | `#/admin/accounts` | Accounts, feature access and credits |
| **Credit tokens** | `#/admin/credit-codes` | Codes and email promotions |

For a root account, **AI settings** also has a **Manage app models** button that opens the text or image console. **Manage models**, in a text model picker, opens **App models**.

## Accounts and credits

The top of the page summarizes accounts and activity. Below it are three tabs:

- **Members:** search, filter and sort accounts, see their credit use, and change their access group. **Manage credits** shows the balance of an account. It can grant or withdraw test credits, reset the daily or the 30-day balance, or refund a charge. Each change needs a reason and shows its effect before you confirm it.
- **Usage:** activity across accounts, and model requests by who pays for them.
- **Access groups:** create and edit groups. A group decides which features its members can open. It does not change their credits or limits. See [Feature availability](FEATURE_STATUS.md).

## Credit tokens

This console creates the promotions that people redeem in their profile. Switch between two types:

- **Codes:** single-use codes that you can share with anyone. The full code is shown only once, when it is created.
- **Email grants:** credits attached to email addresses. Recipients claim them from their profile. The list shows the status of each notification email.

You can search, filter, sort and export both lists. Each token can have an expiry date, a label and a reason. You can edit a token until somebody claims it, and disable it while it is active. In an email grant, only the label and the reason can change.

## Moderation

- **Engines:** the settings of the content filters.
- **Detections:** the records of the content filters.

## Voice admin

The page is called **Voice console**. It has four sections:

- **Voices:** the voice catalog, where voices are published, retired and replaced. A published voice can be for everyone or for one access group.
- **Create a voice:** describe a voice, compare the results and save one as a draft, or make a variant of a voice that the app owns.
- **Review voices:** listen to samples of a voice and record a decision for each language.
- **Tools:** default voices for each language, shared presets, a library of provider voices, a speech test lab, metrics, and the review of reports that a user may be under 18.

## App models

- **App models:** create, test, publish and archive the text models that everyone can use. A model is saved as a draft first. People use only the published version, and an earlier version can be restored.
- **What each activity uses:** the app's general default and its choice for each activity. This is the choice that people see as **Recommended**.
- **Catalog and activity:** the number of approved models that app models can be built on, a button to refresh that catalog, and recent changes.

**Provider catalog**, in the header, lists the models of each provider, their prices and where they are used. It is also in the image console.

## App image models

- **App default:** the image model used when a person has not picked one.
- **Platform connections:** the connection status of each provider, by type of use.
- **Image models:** create, edit and archive the shared image models. **Add starter models** adds a basic set.

In both consoles, a review opens before a change reaches everyone: when you publish, restore or archive a text model, and when you create, edit or archive an image model. It lists what changes and what it affects.

---

[Wiki home](README.md) · Source: [`src/features/admin`](../src/features/admin/), [`src/features/llmProfiles`](../src/features/llmProfiles/), [`src/features/imageProfiles`](../src/features/imageProfiles/)
