import { SystemService } from '#services/system_service'
import { ZimService } from '#services/zim_service'
import { OllamaService } from '#services/ollama_service'
import { CollectionManifestService } from '#services/collection_manifest_service'
import KVStore from '#models/kv_store'
import { createSetupPlanValidator, setupRetryValidator } from '#validators/setup'
import { SetupService } from '#services/setup_service'
import { SetupJob } from '#jobs/setup_job'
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
import { parseSetupPlan, type RetryTarget } from '../utils/setup_plan.js'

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
        // Chat models only: text-completion models are never offered or kept as the default.
        installedModels = (await this.ollamaService.getChatModels()).map((m) => m.name)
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
    const plan = parseSetupPlan(await KVStore.getValue('setup.plan'))
    return inertia.render('setup/progress', {
      plan,
      modelTitles: Object.fromEntries(APPLIANCE_MODELS.map((m) => [m.model, m.title])),
    })
  }

  /** Finish in the setup page: store the plan and start the server-side runner. */
  async createPlan({ request }: HttpContext) {
    const choices = await request.validateUsing(createSetupPlanValidator)
    const plan = await new SetupService().createPlan(choices)
    await SetupJob.ensureRunning()
    return { success: true, plan }
  }

  /** Retry a failed step from the progress page. */
  async retry({ request, response }: HttpContext) {
    const target = await request.validateUsing(setupRetryValidator)
    const plan = await new SetupService().retry(target as RetryTarget)
    if (!plan) return response.status(404).send({ success: false, message: 'There is no setup in progress.' })
    await SetupJob.ensureRunning()
    return { success: true }
  }

  /**
   * Live state for the progress page, which only displays it: the plan with
   * what has started and any errors, each app's install state, whether the AI
   * engine answers, and each model's and document's progress. All read from the
   * database, Redis and the job queue, so it survives reloads and restarts.
   */
  async status({}: HttpContext) {
    const setup = new SetupService()
    const plan = await setup.getPlan()
    const status = await setup.getStatus(plan)
    let runnerActive = await SetupJob.isRunning()
    // Self-healing: an unfinished plan always has a runner.
    if (plan && !plan.finishedAt && !runnerActive) {
      await SetupJob.ensureRunning()
      runnerActive = true
    }
    return { plan, status, runnerActive }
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
