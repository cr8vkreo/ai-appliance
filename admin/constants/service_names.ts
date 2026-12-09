export const SERVICE_NAMES = {
  // Core
  KIWIX: 'nomad_kiwix_server',
  OLLAMA: 'nomad_ollama',
  QDRANT: 'nomad_qdrant',
  // Optional apps (Settings → Apps)
  STIRLING_PDF: 'nomad_stirling_pdf',
  FILEBROWSER: 'nomad_filebrowser',
  // Retired apps: not in the catalog. Kept because migrations reference them
  // (see 1787000000001_retire_removed_supply_depot_apps) and because an
  // already-installed Homebox still needs its key handling in DockerService.
  CYBERCHEF: 'nomad_cyberchef',
  FLATNOTES: 'nomad_flatnotes',
  KOLIBRI: 'nomad_kolibri',
  KOLIBRI_GEN2: 'nomad_kolibri_2',
  CALIBREWEB: 'nomad_calibreweb',
  IT_TOOLS: 'nomad_it_tools',
  EXCALIDRAW: 'nomad_excalidraw',
  MESHTASTIC_WEB: 'nomad_meshtastic_web',
  MESHTASTICD: 'nomad_meshtasticd',
  MESHCORE_WEB: 'nomad_meshcore_web',
  HOMEBOX: 'nomad_homebox',
  VAULTWARDEN: 'nomad_vaultwarden',
  JELLYFIN: 'nomad_jellyfin',
  TRANSLATE: 'nomad_translate',
}

/**
 * Optional apps: installed and opened from Settings → Apps only. They are kept
 * off the Dashboard and navigation so the primary interface stays focused on
 * the AI workspace, and nothing in the core depends on them.
 */
export const OPTIONAL_APP_SERVICES: readonly string[] = [
  SERVICE_NAMES.STIRLING_PDF,
  SERVICE_NAMES.FILEBROWSER,
]
