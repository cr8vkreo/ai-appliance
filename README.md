<div align="center">
<img src="admin/public/brand/logo-mark.svg" width="120" alt="AI Appliance"/>

# AI Appliance
### Your offline AI workspace for business

</div>

---

The AI Appliance is a private AI workspace that runs on your own computer or server. Your team asks questions in plain language, and the AI Assistant answers from your own documents: policies, procedures, product information, training material. Everything stays on the device. After installation it works without an internet connection.

## What it does

- **AI Assistant**: a local AI model (through [Ollama](https://ollama.com/)) that you chat with in the browser. Nothing is sent to an outside AI service.
- **Knowledge Base and Documents**: upload PDFs, Word documents, text and scanned pages (with text recognition). The assistant searches them ([Qdrant](https://qdrant.tech/)) and names the documents it used.
- **Tutorial Center**: keep guides, PDFs, videos and pictures on the appliance, grouped by category, for onboarding and training.
- **Offline Library**: optional offline Wikipedia and reference collections through [Kiwix](https://kiwix.org/).
- **Optional apps**: Stirling PDF (PDF tools) and File Browser, installable from Settings.
- **Updates you control**: Settings → Updates checks this project's releases. Automatic updates are off unless you turn them on.

## Installation

The appliance runs on Ubuntu (26.04 LTS recommended; 24.04 LTS and Debian 12 also work) using Docker. Everything is used through a web browser, so the machine does not need a desktop.

*sudo (administrator) rights are required.*

```bash
sudo apt-get update && \
sudo apt-get install -y curl && \
curl -fsSL https://raw.githubusercontent.com/cr8vkreo/ai-appliance/refs/heads/main/install/install_nomad.sh \
  -o install_nomad.sh && \
sudo bash install_nomad.sh
```

When it finishes, open `http://localhost:8080` (or `http://DEVICE_IP:8080` from another computer). A short first-run setup helps you choose an AI model, add documents and, if you want, an offline library.

**Advanced:** the [Docker Compose template](install/management_compose.yaml) can be used directly with `docker compose up -d` after replacing its placeholders.

## Hardware

| | Minimum | Recommended |
|---|---|---|
| Processor | 2 GHz dual-core | AMD Ryzen 7 / Intel Core i7 or better |
| Memory | 8 GB (small AI model) | 32 GB |
| Graphics card | none (answers are slower) | NVIDIA RTX 3060 or AMD equivalent; more video memory runs larger models |
| Storage | 30 GB free | 250 GB free on SSD |

The appliance itself is small (about 5 GB and under 1 GB of memory). The AI model is what needs memory: roughly its download size, taken from the graphics card if there is one and from system memory if not. First-run setup recommends a model that fits the machine.

An internet connection is needed during installation, and later only to download models, updates or library content.

### Running the AI on another computer
In Settings → AI Assistant you can point the appliance at Ollama or an OpenAI-compatible server (such as LM Studio) on another machine. Start Ollama there with `OLLAMA_HOST=0.0.0.0`. Model downloads from the appliance only work with Ollama.

## Privacy and internet use
There is no telemetry. The appliance contacts the internet only to:
- check for updates (this project's GitHub releases) and download them from GitHub Container Registry,
- download AI models (Ollama) and library content (Kiwix) when you ask for them,
- test whether it is online (`https://1.1.1.1/cdn-cgi/trace`, falling back to the GitHub hosts above). The test address can be changed in Settings → Advanced or with the `INTERNET_STATUS_TEST_URL` environment variable.

## Security
The appliance has no login. Keep it on a trusted network and use your firewall to control which computers can reach port 8080. **Do not expose it directly to the internet.** To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Helper scripts
These are installed in `/opt/project-nomad` (the folder name is kept from Project NOMAD so existing data stays where it is):

```bash
sudo bash /opt/project-nomad/start_nomad.sh    # start all containers
sudo bash /opt/project-nomad/stop_nomad.sh     # stop all containers
sudo bash /opt/project-nomad/update_nomad.sh   # update the appliance itself (not optional apps)
```

To remove everything (this cannot be undone):
```bash
curl -fsSL https://raw.githubusercontent.com/cr8vkreo/ai-appliance/refs/heads/main/install/uninstall_nomad.sh -o uninstall_nomad.sh && sudo bash uninstall_nomad.sh
```

## Publishing a new version (maintainers)
In GitHub, open **Actions → Release → Run workflow** and enter the version number (for example `2.0.1`). The workflow builds the three images, publishes them to `ghcr.io/cr8vkreo`, and only then creates the GitHub release that appliances check for. Notes written under `## Unreleased` in `admin/docs/release-notes.md` become the release notes. Tick "Test version" to publish a version that only appliances with Early Access turned on are offered.

To check the automatic-update decision logic without updating anything, run `node ace auto-update:dry-run --scenarios` in `admin/`.

## Credits and license
The AI Appliance is based on [Project NOMAD](https://github.com/Crosstalk-Solutions/project-nomad) by Crosstalk Solutions, LLC, and is licensed under the [Apache License 2.0](LICENSE).
