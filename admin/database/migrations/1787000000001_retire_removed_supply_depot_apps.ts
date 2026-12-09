import { BaseSchema } from '@adonisjs/lucid/schema'
import { SERVICE_NAMES } from '../../constants/service_names.js'

/**
 * AI Appliance: retire the Supply Depot apps that are no longer part of the product.
 * They were removed from the seeder's DEFAULT_SERVICES; the seeder never deletes rows,
 * so existing databases would otherwise keep showing their catalog cards.
 *
 * Same policy as the earlier Kolibri / Meshtastic-daemon sunsets:
 * - never installed  → only a catalog row, no data behind it: delete the row.
 * - installed        → keep the row (it is the handle to stop/uninstall the container)
 *                      and flag it deprecated, which hides it from the catalog. The
 *                      container and everything under storage/ are left untouched.
 */
const RETIRED_SERVICES = [
  SERVICE_NAMES.CYBERCHEF,
  SERVICE_NAMES.FLATNOTES,
  SERVICE_NAMES.KOLIBRI,
  SERVICE_NAMES.KOLIBRI_GEN2,
  SERVICE_NAMES.CALIBREWEB,
  SERVICE_NAMES.IT_TOOLS,
  SERVICE_NAMES.EXCALIDRAW,
  SERVICE_NAMES.MESHTASTIC_WEB,
  SERVICE_NAMES.MESHTASTICD,
  SERVICE_NAMES.MESHCORE_WEB,
  SERVICE_NAMES.HOMEBOX,
  SERVICE_NAMES.VAULTWARDEN,
  SERVICE_NAMES.JELLYFIN,
  SERVICE_NAMES.TRANSLATE,
]

export default class extends BaseSchema {
  protected tableName = 'services'

  async up() {
    this.defer(async (db) => {
      await db
        .from(this.tableName)
        .whereIn('service_name', RETIRED_SERVICES)
        .where('installed', false)
        .delete()

      await db
        .from(this.tableName)
        .whereIn('service_name', RETIRED_SERVICES)
        .where('installed', true)
        .update({ is_deprecated: true })
    })
  }

  async down() {
    // Deleting never-installed catalog rows is one-way; re-running the old seeder would
    // recreate them. Nothing schema-level to revert.
  }
}
