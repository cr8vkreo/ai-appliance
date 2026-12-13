import { SystemService } from '#services/system_service'
import { ZimService } from '#services/zim_service'
import { OllamaService } from '#services/ollama_service'
import { CollectionManifestService } from '#services/collection_manifest_service'
import KVStore from '#models/kv_store'
import Service from '#models/service'
import KbIngestState from '#models/kb_ingest_state'
import { DownloadModelJob } from '#jobs/download_model_job'
import { setupPlanValidator } from '#validators/setup'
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
import {
  SETUP_APPS,
  parseSetupPlan,
  type ModelJobState,
  type ServiceInstallState,
  type SetupStatus,
} from '../utils/setup_plan.js'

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
    const plan = parseSetupPlan(await KVStore.getValue('setup.plan'))
    return inertia.render('setup/progress', {
      plan,
      modelTitles: Object.fromEntries(APPLIANCE_MODELS.map((m) => [m.model, m.title])),
    })
  }

  /** Save the plan chosen in setup, or the progress page's updated copy of it. */
  async savePlan({ request }: HttpContext) {
    const plan = await request.validateUsing(setupPlanValidator)
    await KVStore.setValue('setup.plan', JSON.stringify(plan))
    return { success: true }
  }

  /**
   * Live state for the progress page: each setup app's install state, whether
   * the AI engine answers, and the download state of each planned model.
   * Read from the database and the job queue, so it survives page reloads.
   */
  async status({}: HttpContext): Promise<SetupStatus> {
    const plan = parseSetupPlan(await KVStore.getValue('setup.plan'))
    const names = [...new Set(SETUP_APPS.flatMap((a) => a.services))]
    const rows = await Service.query().whereIn('service_name', names)

    const services: Record<string, ServiceInstallState> = {}
    for (const name of names) {
      const row = rows.find((r) => r.service_name === name)
      services[name] = {
        installed: Boolean(row?.installed),
        status: (row?.installation_status as ServiceInstallState['status']) ?? 'idle',
      }
    }

    let aiReady = false
    let installedModels: string[] = []
    if (services[SERVICE_NAMES.OLLAMA]?.installed) {
      try {
        installedModels = (await this.ollamaService.getModels()).map((m) => m.name)
        aiReady = true
      } catch {
        // Not answering yet: the container is still starting.
      }
    }

    const models: SetupStatus['models'] = {}
    for (const model of plan?.models ?? []) {
      let job: ModelJobState = 'none'
      let error: string | undefined
      try {
        const record = await DownloadModelJob.getByModelName(model)
        if (record) {
          const state = await record.getState()
          job = (['waiting', 'active', 'delayed', 'failed', 'completed'] as const).includes(state as any)
            ? (state as ModelJobState)
            : state === 'prioritized' || state === 'waiting-children'
              ? 'waiting'
              : 'none'
          error = record.failedReason || undefined
        }
      } catch (e) {
        logger.warn(`[Setup] Could not read the download job for ${model}: ${(e as Error).message}`)
      }
      models[model] = { installed: installedModels.includes(model), job, error }
    }

    const documents: SetupStatus['documents'] = {}
    if (plan && plan.documents.length > 0) {
      const states = await KbIngestState.query().whereIn('file_path', plan.documents)
      for (const row of states) {
        documents[row.file_path] = { state: row.state, error: row.last_error ?? undefined }
      }
    }

    return { services, aiReady, models, documents }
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
