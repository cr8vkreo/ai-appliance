import axios from 'axios'
import vine from '@vinejs/vine'
import logger from '@adonisjs/core/services/logger'
import { DateTime } from 'luxon'
import { join } from 'path'
import CollectionManifest from '#models/collection_manifest'
import InstalledResource from '#models/installed_resource'
import WikipediaSelection from '#models/wikipedia_selection'
import { QueueService } from './queue_service.js'
import { RunDownloadJob } from '#jobs/run_download_job'
import { zimCategoriesSpecSchema, wikipediaSpecSchema, creatorPacksSpecSchema } from '#validators/curated_collections'
import { isGatedResource } from '../utils/hosted_content.js'
import { buildPreviousIdMap, currentResourceId } from '../utils/resource_aliases.js'
import {
  ensureDirectoryExists,
  listDirectoryContents,
  getFileStatsIfExists,
  ZIM_STORAGE_PATH,
} from '../utils/fs.js'
import type {
  ManifestType,
  ZimCategoriesSpec,
  CreatorPacksSpec,
  CategoryWithStatus,
  CreatorPackWithStatus,
  SpecResource,
  SpecTier,
} from '../../types/collections.js'

const SPEC_URLS: Record<ManifestType, string> = {
  zim_categories: 'https://raw.githubusercontent.com/Crosstalk-Solutions/project-nomad/refs/heads/main/collections/kiwix-categories.json',
  wikipedia: 'https://raw.githubusercontent.com/Crosstalk-Solutions/project-nomad/refs/heads/main/collections/wikipedia.json',
  creator_packs: 'https://raw.githubusercontent.com/Crosstalk-Solutions/project-nomad/refs/heads/main/collections/creator-packs.json',
}

const VALIDATORS: Record<ManifestType, any> = {
  zim_categories: zimCategoriesSpecSchema,
  wikipedia: wikipediaSpecSchema,
  creator_packs: creatorPacksSpecSchema,
}

export class CollectionManifestService {
  // ---- Spec management ----

  async fetchAndCacheSpec(type: ManifestType): Promise<boolean> {
    try {
      const response = await axios.get(SPEC_URLS[type], { timeout: 15000 })

      const validated = await vine.validate({
        schema: VALIDATORS[type],
        data: response.data,
      })

      const existing = await CollectionManifest.find(type)
      const specVersion = validated.spec_version
      let changed = true

      if (existing) {
        changed = existing.spec_version !== specVersion
        existing.spec_version = specVersion
        existing.spec_data = validated
        existing.fetched_at = DateTime.now()
        await existing.save()
      } else {
        await CollectionManifest.create({
          type,
          spec_version: specVersion,
          spec_data: validated,
          fetched_at: DateTime.now(),
        })
      }

      // Move install rows off renamed ids now, not at the next boot: the cache an
      // older version wrote has `previous_ids` stripped, so reconcile alone would
      // only catch up one reboot later.
      if (type === 'zim_categories') {
        await this.migrateRenamedResources(validated as ZimCategoriesSpec)
      }

      return changed
    } catch (error) {
      logger.error(`[CollectionManifestService] Failed to fetch spec for ${type}:`, error?.message || error)
      return false
    }
  }

  async getCachedSpec<T>(type: ManifestType): Promise<T | null> {
    const manifest = await CollectionManifest.find(type)
    if (!manifest) return null
    return manifest.spec_data as T
  }

  async getSpecWithFallback<T>(type: ManifestType): Promise<T | null> {
    try {
      await this.fetchAndCacheSpec(type)
    } catch {
      // Fetch failed, will fall back to cache
    }
    return this.getCachedSpec<T>(type)
  }

  // ---- Status computation ----

  async getCategoriesWithStatus(): Promise<CategoryWithStatus[]> {
    const spec = await this.getSpecWithFallback<ZimCategoriesSpec>('zim_categories')
    if (!spec) return []

    const installedResources = await InstalledResource.query().where('resource_type', 'zim')
    const installedMap = new Map(installedResources.map((r) => [r.resource_id, r]))

    // In-flight ZIM download resource IDs from the BullMQ queues. Used
    // to surface the user's tier intent immediately on submit, before any single
    // file has finished downloading. Failed jobs are excluded so a stuck queue
    // entry doesn't keep claiming the user's pick forever.
    const inFlightIds = await this.getInFlightZimResourceIds()

    return spec.categories.map((category) => {
      const installedTierSlug = this.getInstalledTierForCategory(category.tiers, installedMap)
      const downloadingTierSlug = this.getDownloadingTierForCategory(
        category.tiers,
        installedMap,
        inFlightIds,
        installedTierSlug
      )
      return { ...category, installedTierSlug, downloadingTierSlug }
    })
  }

  private async getInFlightZimResourceIds(): Promise<Set<string>> {
    const ids = new Set<string>()
    try {
      const queue = QueueService.getInstance().getQueue(RunDownloadJob.queue)
      const jobs = await queue.getJobs(['waiting', 'active', 'delayed'])
      for (const job of jobs) {
        if (job.data?.filetype !== 'zim') continue
        const resourceId = job.data?.resourceMetadata?.resource_id
        if (typeof resourceId === 'string') ids.add(resourceId)
      }
    } catch (error) {
      // Don't fail the whole categories endpoint if the queue is briefly
      // unreachable — just report no in-flight downloads.
      logger.warn('[CollectionManifestService] Could not read download queue:', error?.message || error)
    }

    return ids
  }

  /**
   * Highest tier whose every resource is installed OR has an in-flight
   * download. Returns undefined when there are no in-flight downloads for this
   * category, or when the result would just duplicate installedTierSlug (i.e.
   * everything that's downloading is already installed — nothing new to show).
   */
  getDownloadingTierForCategory(
    tiers: SpecTier[],
    installedMap: Map<string, InstalledResource>,
    inFlightIds: Set<string>,
    installedTierSlug: string | undefined
  ): string | undefined {
    if (inFlightIds.size === 0) return undefined

    // Cheap pre-check: any of this category's resources actually in flight?
    const anyInFlight = tiers.some((tier) =>
      CollectionManifestService.resolveTierResources(tier, tiers).some((r) => inFlightIds.has(r.id))
    )
    if (!anyInFlight) return undefined

    const reversedTiers = [...tiers].reverse()
    for (const tier of reversedTiers) {
      const resolved = CollectionManifestService.resolveTierResources(tier, tiers)
      if (resolved.length === 0) continue
      const allAccountedFor = resolved.every(
        (r) => installedMap.has(r.id) || inFlightIds.has(r.id)
      )
      if (allAccountedFor) {
        return tier.slug === installedTierSlug ? undefined : tier.slug
      }
    }
    return undefined
  }

  /**
   * Per-pack install status for Creator Packs. Packs are single ZIMs, so this is
   * a one-resource-per-pack join (simpler than the tiered category logic):
   * catalog ⋈ InstalledResource (resource_type 'zim', matched on resource_id) ⋈
   * the in-flight download queue. `available_update_version` is set when an
   * installed pack's version trails the catalog (a creator published a rebuild).
   */
  async getCreatorPacksWithStatus(): Promise<CreatorPackWithStatus[]> {
    const spec = await this.getSpecWithFallback<CreatorPacksSpec>('creator_packs')
    if (!spec) return []

    const installedResources = await InstalledResource.query().where('resource_type', 'zim')
    const installedMap = new Map(installedResources.map((r) => [r.resource_id, r]))
    const inFlightIds = await this.getInFlightZimResourceIds()

    return spec.packs.map((pack) => {
      const installed = installedMap.get(pack.resource_id)
      if (installed) {
        const hasUpdate = installed.version !== pack.version
        return {
          ...pack,
          status: 'installed' as const,
          installed_version: installed.version,
          ...(hasUpdate ? { available_update_version: pack.version } : {}),
        }
      }
      if (inFlightIds.has(pack.resource_id)) {
        return { ...pack, status: 'downloading' as const }
      }
      return { ...pack, status: 'available' as const }
    })
  }

  /**
   * Resource ids in the ZIM manifest that we host ourselves behind the
   * entitlement Worker (`auth: 'nomad_app_key'`).
   *
   * Used to keep gated content out of the Kiwix-catalog update path. Those
   * resources are not in the openzim catalog, so they can never legitimately
   * match there — but a resource-id collision would otherwise let a third-party
   * mirror present itself as a newer version and overwrite our content. Their
   * versions come from the manifest instead.
   *
   * Reads the CACHED spec rather than refetching: this sits on the scheduled
   * update-check path and does not need a network round-trip. A gated resource
   * cannot be installed without the manifest having been fetched first, so the
   * cache is always populated by the time it matters.
   *
   * Returns an empty set if the manifest has never been cached, which correctly
   * degrades to current behaviour rather than skipping every update.
   */
  async getGatedZimResourceIds(): Promise<Set<string>> {
    const ids = new Set<string>()
    const spec = await this.getCachedSpec<ZimCategoriesSpec>('zim_categories')
    if (!spec) return ids

    for (const category of spec.categories) {
      for (const tier of category.tiers) {
        for (const resource of tier.resources) {
          if (isGatedResource(resource)) ids.add(resource.id)
        }
      }
    }
    return ids
  }

  // ---- Tier resolution ----

  static resolveTierResources(tier: SpecTier, allTiers: SpecTier[]): SpecResource[] {
    const visited = new Set<string>()
    return CollectionManifestService._resolveTierResourcesInner(tier, allTiers, visited)
  }

  private static _resolveTierResourcesInner(
    tier: SpecTier,
    allTiers: SpecTier[],
    visited: Set<string>
  ): SpecResource[] {
    if (visited.has(tier.slug)) return [] // cycle detection
    visited.add(tier.slug)

    const resources: SpecResource[] = []

    if (tier.includesTier) {
      const included = allTiers.find((t) => t.slug === tier.includesTier)
      if (included) {
        resources.push(...CollectionManifestService._resolveTierResourcesInner(included, allTiers, visited))
      }
    }

    // 'dataset' resources (the removed FDA drug reference) may still appear in older or
    // remote catalogs. They are not installable here, so they are left out of every tier.
    resources.push(...tier.resources.filter((r) => r.type !== 'dataset'))
    return resources
  }

  getInstalledTierForCategory(
    tiers: SpecTier[],
    installedMap: Map<string, InstalledResource>
  ): string | undefined {
    // Check from highest tier to lowest (tiers are ordered low to high in spec)
    const reversedTiers = [...tiers].reverse()

    for (const tier of reversedTiers) {
      const resolved = CollectionManifestService.resolveTierResources(tier, tiers)
      if (resolved.length === 0) continue

      const allInstalled = resolved.every((r) => installedMap.has(r.id))
      if (allInstalled) {
        return tier.slug
      }
    }

    return undefined
  }

  // ---- Filename parsing ----

  static parseZimFilename(filename: string): { resource_id: string; version: string } | null {
    const name = filename.replace(/\.zim$/, '')
    const match = name.match(/^(.+)_(\d{4}-\d{2})$/)
    if (!match) return null
    return { resource_id: match[1], version: match[2] }
  }

  // ---- Renamed resources (#1171) ----

  /**
   * Re-key install rows recorded under a renamed resource's former id onto its
   * current id, so the existing file counts as installed and the updater looks
   * up the name that still exists upstream. Never overwrites: if a row for the
   * current id already exists, the old row is left for reconcile to settle.
   */
  async migrateRenamedResources(spec: ZimCategoriesSpec): Promise<number> {
    let migrated = 0
    try {
      const previousIdMap = buildPreviousIdMap(spec)
      for (const [previousId, currentId] of previousIdMap) {
        const oldRow = await InstalledResource.query()
          .where('resource_id', previousId)
          .where('resource_type', 'zim')
          .first()
        if (!oldRow) continue
        const currentRow = await InstalledResource.query()
          .where('resource_id', currentId)
          .where('resource_type', 'zim')
          .first()
        if (currentRow) continue
        oldRow.resource_id = currentId
        await oldRow.save()
        migrated++
        logger.info(`[CollectionManifestService] Renamed resource ${previousId} -> ${currentId}`)
      }
    } catch (error) {
      logger.error(
        '[CollectionManifestService] Failed to migrate renamed resources:',
        error instanceof Error ? error.message : error
      )
    }
    return migrated
  }

  // ---- Filesystem reconciliation ----

  async reconcileFromFilesystem(): Promise<{ zim: number }> {
    let zimCount = 0

    console.log("RECONCILING FILESYSTEM MANIFESTS...")

    // Reconcile ZIM files
    try {
      const zimDir = join(process.cwd(), ZIM_STORAGE_PATH)
      await ensureDirectoryExists(zimDir)
      const zimItems = await listDirectoryContents(zimDir)
      const zimFiles = zimItems.filter((f) => f.name.endsWith('.zim'))

      console.log(`Found ${zimFiles.length} ZIM files on disk. Reconciling with database...`)

      // Get spec for URL lookup
      const zimSpec = await this.getCachedSpec<ZimCategoriesSpec>('zim_categories')
      const specResourceMap = new Map<string, SpecResource>()
      if (zimSpec) {
        for (const cat of zimSpec.categories) {
          for (const tier of cat.tiers) {
            for (const res of tier.resources) {
              specResourceMap.set(res.id, res)
            }
          }
        }
      }

      const seenZimIds = new Set<string>()
      // A file named under a renamed resource's former id belongs to its current
      // id (#1171). Without this, boot would recreate the old-id row and then drop
      // the migrated one as "not on disk".
      const previousIdMap = buildPreviousIdMap(zimSpec)
      // Newest version recorded per id this pass. Two files can now resolve to one
      // id (old name + new name both on disk), so keep the row on the newer file.
      const recordedVersion = new Map<string, string>()

      // Only skip the single Wikipedia file tracked by WikipediaSelection — not every file
      // starting with `wikipedia_en_`. Curated category tiers (e.g. Medicine → Comprehensive)
      // ship Wikipedia-themed ZIMs like `wikipedia_en_medicine_maxi` that must reconcile
      // normally; otherwise their InstalledResource row gets wiped on every restart and the
      // tier detection silently downgrades.
      const wikipediaSelection = await WikipediaSelection.query().first()
      const managedWikipediaFilename = wikipediaSelection?.filename ?? null

      for (const file of zimFiles) {
        console.log(`Processing ZIM file: ${file.name}`)
        if (managedWikipediaFilename && file.name === managedWikipediaFilename) continue

        const parsed = CollectionManifestService.parseZimFilename(file.name)
        console.log(`Parsed ZIM filename:`, parsed)
        if (!parsed) continue

        const resourceId = currentResourceId(parsed.resource_id, previousIdMap)
        seenZimIds.add(resourceId)

        const recorded = recordedVersion.get(resourceId)
        if (recorded && recorded >= parsed.version) continue
        recordedVersion.set(resourceId, parsed.version)

        const specRes = specResourceMap.get(resourceId)
        const filePath = join(zimDir, file.name)
        const stats = await getFileStatsIfExists(filePath)

        await InstalledResource.updateOrCreate(
          { resource_id: resourceId, resource_type: 'zim' },
          {
            version: parsed.version,
            url: specRes?.url || '',
            file_path: filePath,
            file_size_bytes: stats ? Number(stats.size) : null,
            installed_at: DateTime.now(),
          }
        )
        zimCount++
      }

      // Remove entries for ZIM files no longer on disk
      const existingZim = await InstalledResource.query().where('resource_type', 'zim')
      for (const entry of existingZim) {
        if (!seenZimIds.has(entry.resource_id)) {
          await entry.delete()
        }
      }
    } catch (error) {
      logger.error('[CollectionManifestService] Error reconciling ZIM files:', error)
    }

    // Map files (storage/maps) are no longer reconciled: the maps feature was removed.
    // Existing files and their install rows are left untouched.
    logger.info(`[CollectionManifestService] Reconciled ${zimCount} ZIM files`)
    return { zim: zimCount }
  }
}
