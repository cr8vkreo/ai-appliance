/**
 * Where this appliance's own software comes from. Every update check, image
 * pull and link to the project reads these, so moving the project to another
 * GitHub account means changing this file, install/install_nomad.sh, the
 * compose file and the updater sidecar (search for "cr8vkreo").
 *
 * Images are built by .github/workflows/release.yml and published publicly on
 * GitHub Container Registry. Internal container names (nomad_*) and storage
 * paths are unchanged so installs that started as Project NOMAD keep their data.
 */
export const GITHUB_REPO = 'cr8vkreo/ai-appliance'
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases`

export const ADMIN_IMAGE_REPO = 'ghcr.io/cr8vkreo/ai-appliance'
export const UPDATER_IMAGE_REPO = 'ghcr.io/cr8vkreo/ai-appliance-updater'
export const DISK_COLLECTOR_IMAGE_REPO = 'ghcr.io/cr8vkreo/ai-appliance-disk-collector'

/** Raw files in the repository (used only by the installer and the starter library). */
export const GITHUB_RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_REPO}/refs/heads/main`

/** Sent with downloads so content hosts can identify the client. */
export const HTTP_USER_AGENT = `AIAppliance/1.0 (+${GITHUB_URL})`
