import logger from '@adonisjs/core/services/logger'
import type { ApplicationService } from '@adonisjs/core/types'

/**
 * After an update ships new or edited built-in guides (docs/*.md), refresh
 * what the AI knows about them: re-learn changed guides and forget removed
 * ones. Unchanged guides are skipped, so a normal restart does no work.
 *
 * Runs once per web server start, only when the AI Assistant and its
 * knowledge base are installed. The databases may still be starting, so it
 * waits and retries a few times before leaving it to the next knowledge
 * base sync.
 */
export default class BuiltinDocsSyncProvider {
  constructor(protected app: ApplicationService) {}

  async ready() {
    if (this.app.getEnvironment() !== 'web') return

    const attempt = async (n: number) => {
      try {
        const Service = (await import('#models/service')).default
        const { SERVICE_NAMES } = await import('../constants/service_names.js')
        const installed = await Service.query()
          .whereIn('service_name', [SERVICE_NAMES.OLLAMA, SERVICE_NAMES.QDRANT])
          .where('installed', true)
        if (installed.length < 2) return

        const { RagService } = await import('#services/rag_service')
        const ragService = await this.app.container.make(RagService)
        const result = await ragService.discoverNomadDocs()
        if (!result.success && n < 3) setTimeout(() => attempt(n + 1), 30_000)
      } catch (err: any) {
        logger.warn(`[BuiltinDocsSyncProvider] Guide sync attempt ${n} failed: ${err.message}`)
        if (n < 3) setTimeout(() => attempt(n + 1), 30_000)
      }
    }
    setTimeout(() => attempt(1), 10_000)
  }
}
