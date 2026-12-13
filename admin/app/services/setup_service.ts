import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import KVStore from '#models/kv_store'
import Service from '#models/service'
import KbIngestState from '#models/kb_ingest_state'
import { DownloadModelJob } from '#jobs/download_model_job'
import { DockerService } from '#services/docker_service'
import { OllamaService } from '#services/ollama_service'
import { InstallTracker } from '#services/install_tracker'
import { SERVICE_NAMES } from '../../constants/service_names.js'
import {
  LIBRARY_KEY,
  SETUP_APPS,
  applyRetry,
  docKey,
  isSetupDone,
  modelKey,
  nextActions,
  parseSetupPlan,
  svcKey,
  type ModelJobState,
  type RetryTarget,
  type ServiceInstallState,
  type SetupPlan,
  type SetupStatus,
} from '../utils/setup_plan.js'

const PLAN_KEY = 'setup.plan'

/**
 * First-run setup on the server: stores the plan, reports live status, and
 * runs one "pass" of the plan at a time (called in a loop by SetupJob).
 * Everything here is idempotent: a pass only starts what the stored plan says
 * has not been started, so a restarted runner simply carries on.
 */
export class SetupService {
  constructor(
    private dockerService = new DockerService(),
    private ollamaService = new OllamaService()
  ) {}

  async getPlan(): Promise<SetupPlan | null> {
    return parseSetupPlan(await KVStore.getValue(PLAN_KEY))
  }

  async savePlan(plan: SetupPlan): Promise<void> {
    await KVStore.setValue(PLAN_KEY, JSON.stringify(plan))
  }

  /**
   * Read-modify-write the plan under a row lock, so the runner (in the worker
   * process) and a Retry click (in the web process) cannot overwrite each other.
   */
  async updatePlan(change: (plan: SetupPlan) => SetupPlan): Promise<SetupPlan | null> {
    return db.transaction(async (trx) => {
      const row = await KVStore.query({ client: trx }).where('key', PLAN_KEY).forUpdate().first()
      const plan = parseSetupPlan(row?.value)
      if (!row || !plan) return null
      const next = change(plan)
      row.value = JSON.stringify(next)
      row.useTransaction(trx)
      await row.save()
      return next
    })
  }

  async getStatus(plan: SetupPlan | null): Promise<SetupStatus> {
    const names = [...new Set(SETUP_APPS.flatMap((a) => a.services))]
    const [rows, errors] = await Promise.all([
      Service.query().whereIn('service_name', names),
      InstallTracker.getErrors(names),
    ])

    const services: Record<string, ServiceInstallState> = {}
    for (const name of names) {
      const row = rows.find((r) => r.service_name === name)
      services[name] = {
        installed: Boolean(row?.installed),
        status: (row?.installation_status as ServiceInstallState['status']) ?? 'idle',
        error: row?.installed ? undefined : errors[name],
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

  /** Start a new plan from the setup page's choices. */
  async createPlan(
    choices: Omit<SetupPlan, 'version' | 'started' | 'errors' | 'createdAt' | 'finishedAt'>
  ): Promise<SetupPlan> {
    const plan: SetupPlan = {
      version: 1,
      ...choices,
      // The AI Assistant is required, and apps install in catalogue order.
      apps: SETUP_APPS.filter((a) => a.key === 'ai' || choices.apps.includes(a.key)).map((a) => a.key),
      started: [],
      errors: {},
      createdAt: new Date().toISOString(),
      finishedAt: null,
    }
    await this.savePlan(plan)
    return plan
  }

  async retry(target: RetryTarget): Promise<SetupPlan | null> {
    const plan = await this.getPlan()
    if (!plan) return null
    const status = await this.getStatus(plan)
    return this.updatePlan((current) => applyRetry(current, status, target))
  }

  /**
   * One pass: recover installs interrupted by a restart, then start whatever is
   * due. Returns done once every step is ready or failed (nothing left to start).
   */
  async runPass(): Promise<{ done: boolean }> {
    await this.dockerService.recoverInterruptedInstalls().catch((e) =>
      logger.error(`[Setup] Recovering interrupted installs failed: ${e.message}`)
    )

    const plan = await this.getPlan()
    if (!plan || plan.finishedAt) return { done: true }
    const status = await this.getStatus(plan)

    if (isSetupDone(plan, status)) {
      await this.updatePlan((p) => ({ ...p, finishedAt: new Date().toISOString() }))
      logger.info('[Setup] Every step is ready or failed; the setup runner is stopping.')
      return { done: true }
    }

    for (const action of nextActions(plan, status)) {
      if (action.kind === 'install') {
        logger.info(`[Setup] Installing ${action.service}`)
        const res = await this.dockerService.createContainerPreflight(action.service)
        await this.markStarted([svcKey(action.service)], res.success ? {} : { [svcKey(action.service)]: res.message })
      } else if (action.kind === 'models') {
        const errors: Record<string, string> = {}
        for (const model of action.models) {
          const res = await this.ollamaService.dispatchModelDownload(model)
          if (!res.success) errors[modelKey(model)] = res.message
        }
        await this.markStarted(action.models.map(modelKey), errors)
      } else if (action.kind === 'documents') {
        // Uploaded before the AI engine existed, so reading them was skipped.
        const { RagService } = await import('#services/rag_service')
        const rag = new RagService(this.dockerService, this.ollamaService)
        const errors: Record<string, string> = {}
        for (const source of action.sources) {
          // Clear the old "AI not installed" failure first: a later retryable
          // error does not overwrite it, so it would keep showing as failed.
          await KbIngestState.query()
            .where('file_path', source)
            .where('state', 'failed')
            .update({ state: 'pending_decision', last_error: null })
          const res = await rag.embedSingleFile(source)
          if (!res.success && res.code !== 'inflight') errors[docKey(source)] = res.message
        }
        await this.markStarted(action.sources.map(docKey), errors)
      } else if (action.kind === 'library') {
        const error = await this.startLibraryDownloads(plan)
        if (error) await this.updatePlan((p) => ({ ...p, errors: { ...p.errors, [LIBRARY_KEY]: error } }))
        else await this.markStarted([LIBRARY_KEY], {})
      }
    }
    return { done: false }
  }

  private async markStarted(keys: string[], errors: Record<string, string>) {
    await this.updatePlan((p) => {
      const kept = Object.fromEntries(Object.entries(p.errors).filter(([k]) => !keys.includes(k)))
      return { ...p, started: [...new Set([...p.started, ...keys])], errors: { ...kept, ...errors } }
    })
  }

  private async startLibraryDownloads(plan: SetupPlan): Promise<string | null> {
    const { ZimService } = await import('#services/zim_service')
    const zim = new ZimService(this.dockerService)
    const failures: string[] = []
    if (plan.library.wikipedia) {
      try {
        const res = await zim.selectWikipedia(plan.library.wikipedia)
        if (!res.success) failures.push(res.message || 'Wikipedia')
      } catch (e) {
        failures.push(`Wikipedia (${(e as Error).message})`)
      }
    }
    for (const { category, tier } of plan.library.tiers) {
      try {
        await zim.downloadCategoryTier(category, tier)
      } catch (e) {
        failures.push(`${category} (${(e as Error).message})`)
      }
    }
    return failures.length > 0 ? `Some downloads could not be started: ${failures.join(', ')}.` : null
  }
}
