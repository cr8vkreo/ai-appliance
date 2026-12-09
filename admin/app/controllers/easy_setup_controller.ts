import { SystemService } from '#services/system_service'
import { ZimService } from '#services/zim_service'
import { OllamaService } from '#services/ollama_service'
import { CollectionManifestService } from '#services/collection_manifest_service'
import KVStore from '#models/kv_store'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { APPLIANCE_MODELS } from '../../constants/appliance_models.js'
import { SERVICE_NAMES } from '../../constants/service_names.js'
import {
  detectUsableGpu,
  modelFits,
  recommendModel,
  type HardwareProfile,
} from '../utils/model_recommendation.js'

/** First-run setup: choose an AI model, add documents, optionally add library content. */
@inject()
export default class EasySetupController {
  constructor(
    private systemService: SystemService,
    private zimService: ZimService,
    private ollamaService: OllamaService
  ) {}

  async index({ inertia }: HttpContext) {
    const [services, remoteOllamaUrl, info, lastModel] = await Promise.all([
      this.systemService.getServices({ installedOnly: false }),
      KVStore.getValue('ai.remoteOllamaUrl'),
      this.systemService.getSystemInfo(),
      KVStore.getValue('chat.lastModel'),
    ])

    const aiInstalled = services.some((s) => s.service_name === SERVICE_NAMES.OLLAMA && s.installed)
    let installedModels: string[] = []
    if (aiInstalled || remoteOllamaUrl) {
      try {
        // getModels() leaves out the embedding model the knowledge base uses.
        installedModels = (await this.ollamaService.getModels()).map((m) => m.name)
      } catch (error) {
        logger.warn(`[Setup] Could not list installed models: ${(error as Error).message}`)
      }
    }

    const hardware: HardwareProfile = {
      memoryBytes: info?.mem?.total ?? 0,
      gpu: detectUsableGpu({
        hasNvidiaRuntime: info?.gpuHealth?.hasNvidiaRuntime,
        hasRocmRuntime: info?.gpuHealth?.hasRocmRuntime,
        controllers: info?.graphics?.controllers,
      }),
    }
    const recommended = recommendModel(APPLIANCE_MODELS, hardware)

    return inertia.render('setup/index', {
      services,
      remoteOllamaUrl: remoteOllamaUrl ?? '',
      hardware,
      installedModels,
      currentModel: lastModel && installedModels.includes(lastModel) ? lastModel : null,
      models: APPLIANCE_MODELS.map((m) => ({
        ...m,
        recommended: m.model === recommended,
        fits: modelFits(m, hardware),
        installed: installedModels.includes(m.model),
      })),
    })
  }

  async progress({ inertia }: HttpContext) {
    return inertia.render('setup/progress')
  }

  async listCuratedCategories({}: HttpContext) {
    return await this.zimService.listCuratedCategories()
  }

  async refreshManifests({}: HttpContext) {
    const manifestService = new CollectionManifestService()
    const [zimChanged, wikiChanged] = await Promise.all([
      manifestService.fetchAndCacheSpec('zim_categories'),
      manifestService.fetchAndCacheSpec('wikipedia'),
    ])

    return {
      success: true,
      changed: {
        zim_categories: zimChanged,
        wikipedia: wikiChanged,
      },
    }
  }
}
