import Service from '#models/service'
import { BaseSeeder } from '@adonisjs/lucid/seeders'
import { ModelAttributes } from '@adonisjs/lucid/types/model'
import env from '#start/env'
import { SERVICE_NAMES } from '../../constants/service_names.js'
import { KIWIX_LIBRARY_CMD } from '../../constants/kiwix.js'
import {
  mergeContainerConfigPreservingHostPorts,
  mergeUiLocationPreservingHostPort,
} from '../../app/utils/service_catalog_merge.js'

type ServiceSeedRecord = Omit<
  ModelAttributes<Service>,
  | 'created_at'
  | 'updated_at'
  | 'id'
  | 'available_update_version'
  | 'update_checked_at'
  | 'metadata'
  | 'is_user_modified'
  | 'is_deprecated'
  | 'is_link_tile'
  | 'link_color'
  | 'custom_url'
  | 'auto_update_enabled'
  | 'available_update_first_seen_at'
  | 'auto_update_consecutive_failures'
  | 'auto_update_disabled_reason'
> & { metadata?: string | null }

export default class ServiceSeeder extends BaseSeeder {
  // Use environment variable with fallback to production default
  private static NOMAD_STORAGE_ABS_PATH = env.get(
    'NOMAD_STORAGE_PATH',
    '/opt/project-nomad/storage'
  )
  private static DEFAULT_SERVICES: ServiceSeedRecord[] = [
    // ── Core / original services ──────────────────────────────────────────────
    {
      service_name: SERVICE_NAMES.KIWIX,
      friendly_name: 'Information Library',
      powered_by: 'Kiwix',
      display_order: 1,
      description:
        'Offline access to Wikipedia, medical references, how-to guides, and encyclopedias',
      icon: 'IconBooks',
      container_image: 'ghcr.io/kiwix/kiwix-serve:3.8.1',
      source_repo: 'https://github.com/kiwix/kiwix-tools',
      container_command: KIWIX_LIBRARY_CMD,
      container_config: JSON.stringify({
        HostConfig: {
          RestartPolicy: { Name: 'unless-stopped' },
          Binds: [`${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/zim:/data`],
          PortBindings: { '8080/tcp': [{ HostPort: '8090' }] },
        },
        ExposedPorts: { '8080/tcp': {} },
      }),
      ui_location: '8090',
      installed: false,
      installation_status: 'idle',
      is_dependency_service: false,
      is_custom: false,
      category: 'education',
      depends_on: null,
    },
    {
      service_name: SERVICE_NAMES.QDRANT,
      friendly_name: 'Qdrant Vector Database',
      powered_by: null,
      display_order: 100,
      description: 'Vector database for storing and searching embeddings',
      icon: 'IconRobot',
      container_image: 'qdrant/qdrant:v1.16',
      source_repo: 'https://github.com/qdrant/qdrant',
      container_command: null,
      container_config: JSON.stringify({
        HostConfig: {
          RestartPolicy: { Name: 'unless-stopped' },
          Binds: [`${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/qdrant:/qdrant/storage`],
          PortBindings: { '6333/tcp': [{ HostPort: '6333' }], '6334/tcp': [{ HostPort: '6334' }] },
        },
        ExposedPorts: { '6333/tcp': {}, '6334/tcp': {} },
        // Disable anonymous telemetry — NOMAD is offline-first
        Env: ['QDRANT__TELEMETRY_DISABLED=true'],
      }),
      ui_location: '6333',
      installed: false,
      installation_status: 'idle',
      is_dependency_service: true,
      is_custom: false,
      category: null,
      depends_on: null,
    },
    {
      service_name: SERVICE_NAMES.OLLAMA,
      friendly_name: 'AI Assistant',
      powered_by: 'Ollama',
      display_order: 3,
      description: 'Local AI chat that runs entirely on your hardware - no internet required',
      icon: 'IconWand',
      container_image: 'ollama/ollama:0.33.3',
      source_repo: 'https://github.com/ollama/ollama',
      container_command: 'serve',
      container_config: JSON.stringify({
        HostConfig: {
          RestartPolicy: { Name: 'unless-stopped' },
          Binds: [`${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/ollama:/root/.ollama`],
          PortBindings: { '11434/tcp': [{ HostPort: '11434' }] },
        },
        ExposedPorts: { '11434/tcp': {} },
      }),
      ui_location: '/chat',
      installed: false,
      installation_status: 'idle',
      is_dependency_service: false,
      is_custom: false,
      category: 'ai',
      depends_on: SERVICE_NAMES.QDRANT,
    },

    // ── Optional apps (Settings → Apps; ports 8400–8499) ─────────────────────
    // Nothing in the core depends on these, and they depend on nothing, so
    // installing or removing them never affects the AI Assistant or library.
    {
      service_name: SERVICE_NAMES.STIRLING_PDF,
      friendly_name: 'Stirling PDF',
      powered_by: 'Stirling-Tools',
      display_order: 20,
      description: 'Locally-hosted PDF manipulation tool — merge, split, compress, convert, and more',
      icon: 'IconFileDescription',
      container_image: 'ghcr.io/stirling-tools/s-pdf:2.13.1',
      source_repo: 'https://github.com/Stirling-Tools/Stirling-PDF',
      container_command: null,
      container_config: JSON.stringify({
        HostConfig: {
          RestartPolicy: { Name: 'unless-stopped' },
          PortBindings: { '8080/tcp': [{ HostPort: '8400' }] },
          Binds: [
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/stirling-pdf/configs:/configs`,
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/stirling-pdf/logs:/logs`,
          ],
        },
        ExposedPorts: { '8080/tcp': {} },
        // Stirling v2 ignores the old v1 `DOCKER_ENABLE_SECURITY` flag and ships with
        // `security.enableLogin: true` in settings.yml, so it boots behind a login wall.
        // For a single-user offline appliance we open it straight to the tools. Users who
        // want a login can flip this to `true` via Manage > Edit (env overrides settings.yml).
        Env: ['SECURITY_ENABLELOGIN=false', 'LANGS=en_GB'],
      }),
      ui_location: '8400',
      installed: false,
      installation_status: 'idle',
      is_dependency_service: false,
      is_custom: false,
      category: 'productivity',
      depends_on: null,
    },
    {
      service_name: SERVICE_NAMES.FILEBROWSER,
      friendly_name: 'File Browser',
      powered_by: 'FileBrowser',
      display_order: 21,
      description: 'Web-based file manager — browse, upload, download, and organize files on your device',
      icon: 'IconFolderOpen',
      container_image: 'filebrowser/filebrowser:v2',
      source_repo: 'https://github.com/filebrowser/filebrowser',
      // Browsable root is storage/filebrowser/files (persistent, so files created at the top level
      // survive updates), with the user-facing content folders mounted in beneath it. We deliberately
      // do NOT mount the sensitive/app-internal folders (vaultwarden, ollama, qdrant, logs, other
      // apps' config + *.db). They simply aren't present in the container, so they can't be browsed,
      // downloaded, or deleted — this is the guardrail. FileBrowser's own rules feature would need a
      // wrapper script / imported config shipped into the container, which the catalog model doesn't
      // support, so mount selection is how we scope visibility. To expose another content folder,
      // add a `${STORAGE}/<folder>:/srv/<folder>` bind here.
      // The DB lives in storage/filebrowser/db (mounted at /db, a SIBLING of the root, not under it)
      // so FileBrowser's own .filebrowser.db never shows up in the user's file listing. User: root so
      // it can read/write folders owned by other UIDs.
      container_command: '--root /srv --database /db/.filebrowser.db',
      container_config: JSON.stringify({
        HostConfig: {
          RestartPolicy: { Name: 'unless-stopped' },
          PortBindings: { '80/tcp': [{ HostPort: '8410' }] },
          Binds: [
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/filebrowser/files:/srv`,
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/filebrowser/db:/db`,
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/kb_uploads:/srv/kb_uploads`,
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/zim:/srv/zim`,
            `${ServiceSeeder.NOMAD_STORAGE_ABS_PATH}/tutorials:/srv/tutorials`,
          ],
        },
        ExposedPorts: { '80/tcp': {} },
        // Without an initial password FileBrowser generates a random one and prints it only to
        // the container logs, which a non-technical user can't reach. Seed a known admin/nomad
        // login on first run instead (only applies when the DB doesn't exist yet); the docs tell
        // users to change it. FB_NOAUTH / --noauth don't work on this image (v2.63.x), so a login
        // stays, which is the safer default anyway for a read/write/delete file manager.
        // NOTE: FB_PASSWORD must be a bcrypt hash, not plaintext. The value below is the hash of
        // "nomad" (generated via `filebrowser hash nomad`). Login is admin / nomad.
        Env: [
          'FB_USERNAME=admin',
          'FB_PASSWORD=$2a$10$Dvu3XTiLxvPTzvdOKu6y6.AmadN6Zt0ddLwK.8MQ.RCIQWunWBQXa',
        ],
        User: 'root'
      }),
      ui_location: '8410',
      installed: false,
      installation_status: 'idle',
      is_dependency_service: false,
      is_custom: false,
      category: 'utility',
      depends_on: null,
    },
  ]

  async run() {
    const existingServices = await Service.query().select([
      'service_name',
      'is_custom',
      'is_user_modified',
      // Needed to keep an installed app's published host port across catalog sync.
      'installed',
      'container_config',
      'ui_location',
    ])
    const existingServiceMap = new Map(existingServices.map((s) => [s.service_name, s]))

    const newServices = ServiceSeeder.DEFAULT_SERVICES.filter(
      (service) => !existingServiceMap.has(service.service_name)
    )

    if (newServices.length > 0) {
      await Service.createMany([...newServices])
    }

    // Keep curated services in sync with the catalog. Custom services are user-defined and must
    // never be overwritten. User-modified curated services (a user edited their config) are
    // likewise left alone so the edit survives reboots. ui_location is synced too so a catalog
    // change to an app's link/scheme/port (e.g. Vaultwarden moving to https:8480, or a corrected
    // internal port) reaches existing non-modified installs on update, not just fresh ones.
    for (const service of ServiceSeeder.DEFAULT_SERVICES) {
      const existing = existingServiceMap.get(service.service_name)
      if (existing && !existing.is_custom && !existing.is_user_modified) {
        // An installed app's published host port belongs to the machine, not the
        // catalog: it diverges because the default was already taken on that host.
        // Overwriting it desyncs the row from the running container, which breaks
        // the Open link now and collides on the next recreate (#1005). Keep the
        // live host ports and apply every other catalog change. Not-yet-installed
        // rows take the catalog verbatim, since nothing is running to conflict.
        const containerConfig = existing.installed
          ? mergeContainerConfigPreservingHostPorts(
              service.container_config,
              existing.container_config
            )
          : service.container_config
        // Derive the link from the config we are about to WRITE, not the live one. When a
        // catalog change to the container-side port means the live host port was not
        // preserved above, the link has to follow the catalog too, or the row ships a
        // container bound to one port and an Open button pointing at another.
        const uiLocation = existing.installed
          ? mergeUiLocationPreservingHostPort(
              service.ui_location,
              existing.ui_location,
              containerConfig
            )
          : service.ui_location

        await Service.query().where('service_name', service.service_name).update({
          container_config: containerConfig,
          container_command: service.container_command ?? null,
          metadata: (service as any).metadata ?? null,
          category: service.category,
          ui_location: uiLocation,
        })
      }
    }
  }
}
