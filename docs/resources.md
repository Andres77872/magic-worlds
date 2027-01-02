# Lorebook resources

A resource is a longer source for your [lorebooks](lorebooks.md): a setting document, notes, a PDF or a web page. An AI model turns it into a summary and short passages with their own keywords, so a chat receives only the part it touches.

| | |
|---|---|
| **Open it** | Sidebar → **Assets** → **Resources**, or `#/gallery/resources` |
| **Who can use it** | Accounts with the **Lorebook resources** permission, which also needs **Lorebooks**. See [Feature availability](FEATURE_STATUS.md). |
| **Related** | [Lorebooks](lorebooks.md), [AI settings](ai_settings.md), [Tasks and notifications](tasks_and_notifications.md), [Connected apps (MCP)](mcp.md), [Workspaces](workspaces.md) |

## From a source to a chat

1. Create, upload or import the resource.
2. Generate its metadata: the summary, the keywords and the passages that a chat uses.
3. Add it to a lorebook.
4. Attach the lorebook to a card, a chat or an adventure. See [Attach a book](lorebooks.md#attach-a-book).

A resource without up-to-date metadata adds nothing to a reply.

## Find a resource

The **Resources** page lists the shared resources of the current workspace. Any lorebook of the workspace can use them. Search by title, trigger or content.

Each resource shows the state of its metadata, its format (**MD** or **TXT**), a short summary or its description, and three counts: **Triggers**, **Snippets** and **Links**. Links is the number of lorebooks that use it. Select a resource to open it.

In an archived workspace you can read resources, but not create, edit or delete them, or generate their metadata.

## Add a resource

| Button | What you get |
|---|---|
| **New text** | An empty plain text resource |
| **New Markdown** | An empty Markdown resource. Markdown is plain text with simple marks for headings, lists and emphasis |
| **From URL** | An empty Markdown resource, ready to import a page into it |
| **Upload** | One resource for each file you choose |

A connected app can also propose a resource. See [Connected apps (MCP)](mcp.md).

### Formats and sizes

| Source | Accepted |
|---|---|
| Files | `.md`, `.txt` and `.pdf`. You can choose several at once |
| Links | Public web pages and PDFs, with an `http` or `https` address |
| One resource | Up to 524,288 characters of text |
| All the resources of one lorebook | Up to 4,194,304 characters together |

A file or text over the limit is refused with a message. It is never cut.

### Upload a PDF

The app converts the PDF to Markdown that you can edit. Use an unlocked PDF with text that can be selected. A PDF with too many pages or too much data is refused, so split a large document first. The conversion appears in [Tasks](tasks_and_notifications.md) as **Reading PDF**.

On the **Resources** page, the app saves the converted PDF and then generates its metadata automatically.

### Import from a link

1. Select **From URL**, or open a resource and select **Edit**.
2. Paste the address in **URL to import** and select **Import Markdown**.
3. Review the text.
4. Select **Create** or **Save**.

Jina Reader converts the page or PDF to Markdown, so the link must be public. The imported text replaces the text in the editor. In a new, empty resource, the import also fills in the title and the file name. After too many imports, the app asks you to wait.

## Edit and preview

An open resource shows its description, triggers, dates, length, metadata and content. The content has two views: **Plain** for the raw text and **Markdown** for the formatted one.

Select **Edit** to change it:

| Field | What it is for |
|---|---|
| **Title** | The name you see in lists |
| **File name** | Must end in `.md` or `.txt`. The ending decides the format |
| **Resource triggers** | Broad words or phrases that bring this source into a chat |
| **Description** | A note that helps you recognize the source |
| **URL to import** | Replaces the content with a web page or PDF |
| **Content** | The text. Switch between **Write** and **Preview** |

You cannot edit a resource while its metadata is being generated.

## Generate metadata

An AI model reads the saved text and writes:

- a short and a long summary
- keywords
- notes
- snippets: short passages, each with its own triggers

The summary activates with the triggers of the resource and its keywords. A snippet activates with its own triggers, or with those of the summary if it has none.

You can start it in two ways:

- **Generate metadata**, in an open resource.
- **Sync AI metadata on save**, a switch in the editor. It generates the metadata right after that save.

The picker beside either option chooses the model for **Lorebook extraction**. It is the same choice as in [AI settings](ai_settings.md). The work counts toward your limits: see [Credits and limits](credits.md). It appears in [Tasks](tasks_and_notifications.md) as **Generating metadata**. If it fails, the resource stays saved and you can try again.

| State on the Resources page | In a lorebook | Meaning |
|---|---|---|
| **Metadata not generated** | **pending extraction** | The text is saved, without a summary or snippets |
| **Generating metadata** | The save button says **Extracting 1 source...** | The model is reading the text |
| **Metadata ready** | **extracted** | Chats can use the resource |
| **Metadata generation failed** | **failed** | Generate it again |
| **Metadata needs updating** | **outdated metadata**, or a notice on a shared resource | You changed the resource after generating it |

Changing the title, file name, triggers, description or content makes the metadata outdated. You can still read it, but chats leave the resource out until you generate it again. A snapshot of a lorebook keeps the copy it was made with.

## Use resources in a lorebook

A lorebook can hold two kinds of resource:

| | Shared resource | Resource of one lorebook |
|---|---|---|
| Add it | **Add from library** in the **Resources** tab of the studio, or **Add resources** in the menu of a lorebook | **New text**, **New Markdown** or **Upload source** in the **Resources** tab |
| Edit it | On the **Resources** page. The change reaches every lorebook that uses it | In the **Resources** tab of that lorebook |
| Generate its metadata | On the **Resources** page | **Sync AI metadata on save**, in the **Resources** tab |
| Take it out | The bin detaches it. It stays on the **Resources** page | The bin removes it from your draft of the lorebook |
| When the change is saved | At once | When you save the lorebook |

**Add from library** appears once the lorebook is saved. Search, choose one or more resources, and select the add button, which shows how many you chose.

To use a web page in a lorebook, import its link on the **Resources** page, then add the resource with **Add from library**.

In the studio, **Sync AI metadata on save** covers the pending and outdated resources of that lorebook, with one AI request for each. It turns on by itself when you upload a PDF there. The lorebook is saved first, and stays saved if the metadata fails.

The **Resources** tab counts the extracted and pending resources, the snippets and the keywords.

To check what a resource adds to a reply, use the **Test** tab of the lorebook. See [Test which entries activate](lorebooks.md#test-which-entries-activate).

## Delete a resource

Detach the resource from every lorebook first. Then select its delete button, in the list or in the open resource, and confirm.

---

[Wiki home](README.md) · Source: [`src/features/lorebook`](../src/features/lorebook/)
