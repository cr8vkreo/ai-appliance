# Release Notes

## Version 2.1.0 - December 14, 2026

### Features
- **Assistants**: optional, saved chat setups for recurring jobs. Each has its own name, icon, instructions and AI model. A normal New chat still searches the whole Knowledge Base.
  - **Pinned documents** are read in full with every answer (scanned PDFs are read with OCR). A "room left" bar warns when they are too large for the model, and the chat refuses to send rather than silently cut text.
  - **Search limits**: an assistant can search all documents, only chosen collections or files, or nothing. A limited assistant never uses passages from outside its limits. Documents added later to a chosen collection are included automatically; switched-off documents never are.
  - **"Say so, don't guess"**: when nothing relevant is found, the assistant replies "I couldn't find that in your documents." instead of answering from general knowledge.
  - **Warnings** on the assistant and in its chat when a pinned document is deleted, switched off or replaced, or when its model is missing.
  - **Three starter templates**: "Answer only from my documents", "Review against guidelines" and "Draft in our format".
  - **Export and import** assistants as a file, including their documents, to set up the same assistants on several appliances. Import shows what will be created and flags anything that differs first.
- **AI Assistant sidebar**: New chat, then your Assistants, then Recent chats. Each chat remembers its assistant.

### Improvements
- Text-completion models (for example names with "-text") are no longer offered for chat, as the default model or in setup, because they continue text instead of answering. If one was the default, chats switch to a chat model and a notice explains why.
- The assistant form recommends an 8B or larger model for "answer only from my documents" assistants.

## Version 2.0.0 - December 9, 2026

### Features
- **Workspace**: a new layout with light and dark themes, a left-hand menu, and a Dashboard with an "Ask the AI Assistant" box and status tiles.
- **Knowledge Base and Documents**: full pages for adding documents and seeing their status.
- **Tutorial Center**: store guides, PDFs, videos and pictures on the appliance, grouped by category, with upload, search, a built-in viewer and video seeking.
- **Built-in guides**: rewritten for business use. Edited guides now replace their old copies in the AI's knowledge instead of adding duplicates, and removed guides are forgotten.
- **First-run setup**: four short steps to choose an AI model suited to the hardware, add documents and optionally an offline library.
- **AI models**: Settings → AI Assistant lists the models tested with the appliance, works offline, and can install any other Ollama model by name.
- **Updates**: the appliance now updates from its own releases and images. Library catalogs and the starter Wikipedia ship inside each release.

### Removed
- Drug reference, medical conditions and remedies, maps, Creator Packs, the Benchmark and the Support page.
- Supply Depot extras that do not fit a business appliance. Stirling PDF and File Browser stay available as optional apps.
- The release-notes email signup, the online model directory, and the Medicine and Survival library collections.

---

The AI Appliance is based on Project NOMAD 1.35.2. Earlier release history is in the Project NOMAD repository.
