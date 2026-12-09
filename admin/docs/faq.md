# Frequently Asked Questions

## General

### What is the AI Appliance?
A private AI workspace that runs on your own hardware. It combines an AI assistant, a knowledge base built from your documents, a tutorial center and an offline reference library. See **[About](/docs/about)**.

### Does it need the internet?
No. Once models and content are downloaded, everything works offline. You only need a connection to:
- download AI models and Offline Library content
- install updates

### Who can use it?
Anyone on the same network can open the appliance in a web browser at its address (for example `http://192.168.1.50:8080`). Keep it on a trusted network, and put optional apps that hold files (such as File Browser) behind their own passwords.

### What hardware does it need?
- Ubuntu 24.04 LTS or newer (Debian 12 also works)
- 16 GB of memory is comfortable; 32 GB for larger AI models
- An SSD with at least 500 GB if you plan to add large libraries
- Optional: an NVIDIA or AMD graphics card for much faster answers

### How much memory does it use?
Without the AI, the whole system uses **under 1 GB**. The AI engine idles at about 1.2 GB, and a model needs roughly its download size while it answers (about 5 GB for a typical 8-billion-parameter model). With a dedicated graphics card the model uses the card's memory instead of system memory.

### How much storage does it need?
About **10 GB free** for the system itself, and about **25 GB** once the AI and a general-purpose model are added. After that it depends on content: full Wikipedia is about 95 GB, and AI models are 2 to 40 GB each.

---

## AI Assistant and Knowledge Base

### How do I ask the AI about my own documents?
Add them on the **[Knowledge Base](/knowledge-base)** page and make sure **Use my knowledge base** is switched on (on the dashboard or in the chat). The AI then searches your documents first and lists the sources it used under its answer.

### Which files can I add?
PDF, Word (.docx), text, Markdown, RTF, EPUB and pictures. Scanned documents and photos are read with text recognition. Each upload can be up to 100 MB.

### My upload says it's still processing
Large documents take a while, longer without a graphics card. Check the status on the **[Documents](/documents)** page:

- **Queued**: waiting its turn.
- **Retrying**: it ran into a problem and tries again every minute. Hover over the label to see why; "not ready" usually means the AI engine is still installing.
- **Failed**: it gave up. Remove the document and add it again.

If nothing moves for a long time:
1. Make sure the AI Assistant is running in **[Settings → Apps](/supply-depot)**.
2. Try a small document to confirm processing works.
3. Look at **Settings → System** for errors.

### Why did the AI answer from the wrong document, or make something up?
Small local models sometimes do. Ask more specifically, name the document or topic, and check the sources listed under the answer. A larger model in **[Settings → AI Assistant](/settings/models)** gives more reliable answers if your hardware can run it.

### The AI is slow
- A **graphics card** is the biggest improvement: answers come 10 to 20 times faster.
- Use a **smaller model** for everyday questions.
- Switch off the knowledge base for general questions that don't need your documents.
- Close other heavy programs on the machine and make sure it isn't overheating.

### How do I turn on graphics card acceleration?
NVIDIA cards are detected automatically once the **NVIDIA Container Toolkit** is installed on the machine ([installation guide](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)). Then open **[Settings → Apps](/supply-depot)**, find the **AI Assistant**, and choose **Manage › Force Reinstall**. Your downloaded models are kept. Do the same after adding or swapping a card.

### I see a "GPU passthrough not working" warning
A graphics card was found on the machine but the AI can't use it. Click **Fix: Reinstall AI Assistant** in the warning. Your models are kept.

### The AI Assistant page says the AI isn't installed
Install the **AI Assistant** from **[Settings → Apps](/supply-depot)** and wait for it to finish.

### The AI's answers seem to use outdated or missing information
If documents were changed outside the appliance, use **Sync Storage** on the **[Knowledge Base](/knowledge-base)** page. As a last resort, **[Settings → Advanced](/settings/advanced)** has *Re-embed All* and *Reset & Rebuild*, which rebuild the AI's whole search index. They can take hours on a large library.

---

## Tutorials and the Offline Library

### How do I add tutorials?
Open the **[Tutorial Center](/tutorials)** and click **Add tutorials**. See **[Adding tutorials](/docs/tutorial-center)** for file types, ordering and writing guides.

### How do I add more library content?
Browse **[Settings → Content Explorer](/settings/zim/remote-explorer)** and download what you need, or upload your own ZIM files in **[Settings → Content Manager](/settings/zim)**.

### Error: "Failed to load the XML library file"
The Offline Library server started before its index was ready. In **[Settings → Apps](/supply-depot)**, stop **Kiwix**, wait 15 seconds and start it again. If the error stays, use **Manage › Force Reinstall**.

### A download is stuck or failing
Check the internet connection and the free disk space (dashboard → System health). Cancel the download and start it again.

---

## Troubleshooting

### A page is blank or a feature isn't loading
1. Wait 30 seconds; some services take time to start.
2. Refresh the page.
3. Check **Settings → System** to see whether the service is running.
4. Restart the service from **[Settings → Apps](/supply-depot)**.

### "Service unavailable" or connection errors
The service may still be starting. Wait a minute or two. If it continues, restart it from **Settings → Apps** and try again after 30 seconds.

### The appliance won't open at all
1. Check that the machine is switched on and connected to the network.
2. Open it by IP address instead of a name.
3. If you have access to the machine's console, restart the services:

```bash
sudo bash /opt/project-nomad/start_nomad.sh
```

To stop them:

```bash
sudo bash /opt/project-nomad/stop_nomad.sh
```

---

## Privacy and data

### Is my data private?
Yes. Conversations, documents, tutorials and the search index stay on the appliance's own storage. The AI runs locally and does not send your questions anywhere.

### Where is my data stored?
In `/opt/project-nomad/storage` on a standard install: `kb_uploads` (knowledge base documents), `tutorials`, `zim` (Offline Library) and the database. Back this folder up regularly.

### What happens to my data during an update?
It is kept. Updates replace the software, not your storage. If an update fails, the previous version keeps running.
