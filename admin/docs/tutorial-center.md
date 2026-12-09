# Adding Tutorials

The **[Tutorial Center](/tutorials)** keeps your team's training material on the appliance: step-by-step guides, training videos, reference PDFs and pictures. Everything is stored on the device and works without an internet connection.

---

## Supported files

| Type | Files | How it opens |
|------|-------|--------------|
| Guide | Markdown (`.md`) | As a formatted page, with pictures and links |
| PDF | `.pdf` | In the built-in PDF viewer |
| Video | `.mp4`, `.webm` | In the video player, with seeking |
| Picture | `.png`, `.jpg`, `.gif`, `.webp` | Full size |

Other file types (web pages, SVG drawings, Office files) are not accepted in the Tutorial Center. Office documents belong in the **[Knowledge Base](/knowledge-base)**, where the AI can read them.

---

## Adding tutorials from the page

1. Open the **[Tutorial Center](/tutorials)** and click **Add tutorials**.
2. Choose one or more files.
3. Type a **category** (for example "Onboarding") or pick an existing one. Leave it empty to use "General".
4. Click **Upload**. Large videos are fine; a progress bar shows how far along it is.

To remove a tutorial, hover over its card and click the bin icon, then **Delete**. Deleting is permanent.

---

## Ordering and titles

- **Order:** start a file name with a number to set its position: `01 Welcome.md`, `02 Your first week.pdf`. The number is not shown in the title.
- **Titles** come from the file name, with dashes and underscores turned into spaces. A Markdown guide uses its first `# Heading` instead.
- **Categories** are shown with "General" first, then alphabetically. A number at the start of a category folder ("01 Onboarding", "02 Sales") sets their order instead, and is hidden too.

---

## Writing a guide in Markdown

Markdown is plain text with simple formatting. A guide might look like this:

```markdown
---
title: Processing a refund
description: Step-by-step for front-desk staff.
---

# Processing a refund

1. Open the order in the till system.
2. Click **Refund** and choose the items.

![The refund screen](images/refund-screen.png)

See also the [returns policy](returns-policy.pdf).
```

- The optional block between `---` lines sets the **title** and the **description** shown on the card.
- Pictures and links can point at other files **in the same category folder**, like `images/refund-screen.png` or `returns-policy.pdf`.
- Put pictures that belong to a guide in a sub-folder named `images` or `assets`. Files there are shown inside guides but not listed as tutorials of their own.

---

## Managing many files with File Browser

If you install **File Browser** (Settings → Apps), the tutorials appear in its `tutorials` folder. There you can drag in many files at once, create category folders, and rename or move things. Each folder at the top level is a category.

Files or folders whose names start with `_` or `.` are kept out of the list, which is handy for drafts.

---

## Where the files live

Tutorials are stored in the `storage/tutorials` folder of the appliance's storage (`/opt/project-nomad/storage/tutorials` on a standard install). Include it in your backups.
