# Getting Started

This guide covers the first steps with your AI Appliance: what it needs, how to set it up, and how each part works.

---

## What the appliance needs

### Operating system
The appliance runs on **Ubuntu Linux** (Ubuntu 24.04 LTS or newer is recommended; Debian 12 also works). It does not need a desktop: Ubuntu Server is fine. Everything else is installed for you as Docker containers.

### Hardware
The AI is what needs the most from the machine.

- **Memory:** without the AI the whole system uses under 1 GB. The AI adds roughly the size of the model you choose (about 5 GB for a typical 8-billion-parameter model). **16 GB is comfortable; 32 GB if you want larger models.**
- **Storage:** about 25 GB for the system plus a general-purpose AI model. Offline libraries add more (full Wikipedia is about 95 GB). An SSD is strongly recommended.
- **Graphics card:** optional, but an NVIDIA or AMD graphics card makes answers **10 to 20 times faster**. With a dedicated card the model loads into the card's own memory, so that memory decides which models you can run. Without one, the AI uses the processor and system memory.

---

## First-time setup

The first time you open the appliance, a short setup asks you to:

1. **Choose an AI model.** The appliance suggests one that suits your hardware. You can add or change models later in **[Settings → AI Assistant](/settings/models)**.
2. **Add documents** (optional). Anything you add now is ready for the AI to use.
3. **Pick offline library content** (optional), such as Wikipedia.

Downloads need an internet connection. Once they finish, everything works offline. You can run the setup again at any time from **[/easy-setup](/easy-setup)**.

---

## The main areas

### Dashboard
The **[Dashboard](/home)** has an "Ask the AI Assistant" box plus tiles for your knowledge base, recent documents, the offline library, tutorials and system health.

### AI Assistant
The **[AI Assistant](/chat)** is a private chat with the AI running on this device.

- Type a question and press Enter.
- Conversations are saved on the device and listed on the left.
- When the **knowledge base** is switched on, the AI looks through your documents and offline library first and lists the sources it used below its answer.
- Switch the knowledge base off for general questions; answers come back faster.

### Knowledge Base
The **[Knowledge Base](/knowledge-base)** is where you add documents for the AI to use.

- Supported files: **PDF, Word (.docx), text, Markdown, RTF, EPUB and pictures** (PNG, JPEG and others).
- Scanned PDFs and photos of documents are read with text recognition (OCR).
- Each file is processed in the background. Large files can take several minutes, longer without a graphics card.
- Group documents into **collections** to keep departments or projects apart.

### Documents
**[Documents](/documents)** lists every file you've added, with its processing status, and lets you search and download them.

### Tutorial Center
The **[Tutorial Center](/tutorials)** stores training material: Markdown guides, PDFs, videos and pictures, grouped by category. See **[Adding tutorials](/docs/tutorial-center)**.

### Offline Library
The **[Offline Library](/library)** holds reference collections in the ZIM format (Wikipedia, Stack Exchange, technical manuals and more). Add content from **[Settings → Content Explorer](/settings/zim/remote-explorer)** or upload your own ZIM files in **[Settings → Content Manager](/settings/zim)**.

When a library is added, you decide whether the AI should index it too: indexing makes it searchable by the AI but takes time (hours for very large libraries on a machine without a graphics card).

### Settings
**[Settings](/settings/system)** holds everything technical: AI models, optional apps, offline library content, storage, updates, and (under **Advanced**) logs and the API reference.

---

## Good habits

- **Download while you're online.** Models, library content and updates need the internet; everything else doesn't.
- **Watch storage.** The dashboard's System health tile shows free space. Remove library content you no longer need from the Content Manager.
- **Ask the AI about the appliance.** These guides are part of its knowledge base, so it can answer "how do I…" questions about the appliance itself.
