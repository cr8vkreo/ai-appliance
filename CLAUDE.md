# AI Appliance (fork of Project NOMAD)

The owner is an entrepreneur, not a developer. Explain decisions in plain language: say why something is kept, changed or removed.

## Goal
Turn this Project NOMAD fork into a simplified, multipurpose **AI Appliance**: an offline AI workspace for ordinary business users. The AI Assistant is the central feature. Deployment target: **Ubuntu** (Docker). Development happens in WSL2 Ubuntu at `~/projects/ai-appliance`.

## Working rules (approved by owner)
- Work on branch `appliance/redesign`. Baseline tag: `pre-appliance-baseline`. Commit a git checkpoint before and after each phase below.
- Reuse working code and avoid unnecessary rewrites. Trace dependencies (grep imports, routes, seeders, jobs, tests) before deleting anything.
- **Never delete existing database migration files.** To remove a feature's tables, add a NEW migration.
- Never silently delete customer data (storage volumes, uploaded documents, Qdrant data, ZIM files).
- Keep the core lightweight: no new services unless essential.
- After each phase run `npm run typecheck`, `npm run test:unit` and `npm run build` in `admin/`, and report the actual results. Delete or update tests that belong to removed features.
- Don't stop to ask about minor changes. Ask only about major architectural decisions or destructive operations.

## Architecture (audit summary)
- `admin/`: AdonisJS backend plus Inertia React frontend (Tailwind 4), MySQL, Redis/BullMQ queues.
- The app installs and manages the other services as Docker containers through `app/services/docker_service.ts`. The catalog is in `database/seeders/service_seeder.ts` and the names in `constants/service_names.ts`.
- AI: `ollama_service`, `ollama_controller`, `chat_service`, `chats_controller`, `components/chat/*`. Ollama depends on Qdrant.
- Knowledge base / RAG / OCR: `rag_service`, `rag_pipeline_service`, `jobs/embed_file_job.ts` (pdf-parse, pdf2pic plus graphicsmagick, tesseract.js), Qdrant.
- Kiwix/ZIM: `zim_service`, `kiwix_*_service`, `zim_controller`, pages `settings/zim/*`, `collections/kiwix-categories.json`.
- Deployment: `Dockerfile`, `install/management_compose.yaml`, `install/*.sh`, sidecar updater and disk collector.

## Approved decisions
KEEP: Ollama/local AI, Docker, Qdrant, document management and ingestion, OCR, RAG, Kiwix/ZIM, essential system management (system info, service logs, settings, updates under our control).
KEEP AS OPTIONAL APPS (hidden from the primary UI and installable from Settings; enabling or disabling them must not affect the core): Stirling PDF, File Browser.
REMOVE:
- Drug Reference, Conditions, home/natural remedies: routes, controllers, services, jobs, data, `collections/*.json`, providers (`drug_install_row_provider`), tests.
- Maps: MapLibre, PMTiles, geodata, markers, map jobs/middleware/providers, the pmtiles binary in the Dockerfile.
- Creator Packs, Support page, Benchmark (it posts results to the NOMAD leaderboard; hardware-aware model selection in `ollama_compute` stays).
- Supply Depot catalog entries: Meshtastic, MeshCore, Vaultwarden, Homebox, Jellyfin, Kolibri (both), CyberChef, Flatnotes, Translate (`install/nomad-translate`), Calibre-Web, IT Tools, Excalidraw.
- Survival and medical categories in `kiwix-categories.json`, plus NOMAD branding (logos, banners, "Command Center", desert theme).
REPLACE: the Easy Setup wizard becomes a short first-run setup (choose AI model, add documents, optional offline library).
NEW: **Tutorial Center** for locally stored guides, images, videos and PDFs. It does not exist yet; build it by reusing the docs_service and Markdoc pattern plus static file serving from storage.
DEPLOYMENT: must NOT depend on Crosstalk's published images (`ghcr.io/crosstalk-solutions/*`) or upstream auto-updates. Build our own images, repoint compose and the installer, and disable or repoint the updater sidecar and the app/content auto-update services. Keep internal container names (`nomad_*`) and storage paths so existing installs keep their data.
LEAVE FOR LATER: `tests/eval` survival corpus (to be replaced with industry documents).

## Interface (redesign)
A modern, professional AI workspace with light and dark themes, approachable for non-technical business users. The owner will supply a dashboard reference image; follow it.
Left sidebar navigation: **Dashboard, AI Assistant, Knowledge Base, Documents, Tutorial Center, Offline Library, Settings**.
Dashboard: a prominent "Ask the AI Assistant" box, plus tiles for knowledge base status, recent documents, offline library, tutorials and system health. Promote the existing chat and KnowledgeBaseModal into full pages. Keep technical details (logs, API reference, service versions) inside Settings → Advanced.

## Phases
1. Layout, navigation, theme, rebrand
2. Remove drug/conditions/remedies and maps
3. Remove Supply Depot extras, Creator Packs and Benchmark; Stirling PDF and File Browser become optional apps
4. New Dashboard
5. Tutorial Center
6. First-run setup replacing Easy Setup
7. Deployment: own images, compose, installer, updater

## Dev commands (in `admin/`)
`npm run dev` (app on :8080 plus queue workers, via `scripts/dev.mjs`) · `npm run dev:web` / `npm run work:all` (each alone) · `npm run typecheck` · `npm run test:unit` · `npm run build` · dev DB: `docker compose -f dev/docker-compose.dev.yml up -d` (from repo root)
