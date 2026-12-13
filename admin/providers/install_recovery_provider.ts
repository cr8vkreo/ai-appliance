import logger from '@adonisjs/core/services/logger'
import type { ApplicationService } from '@adonisjs/core/types'

const CHECK_EVERY_MS = 60_000
const FIRST_CHECK_MS = 20_000

/**
 * Keeps app installs from getting stuck after a restart.
 *
 * Every minute, an app left on "installing" by a process that is no longer
 * working on it (no live install lease) is marked failed, so the user sees
 * Retry instead of a spinner forever. It also restarts the first-run setup
 * runner if a setup plan is unfinished and no runner is queued.
 */
export default class InstallRecoveryProvider {
  private timer: NodeJS.Timeout | null = null

  constructor(protected app: ApplicationService) {}

  async ready() {
    if (this.app.getEnvironment() !== 'web') return

    const check = async () => {
      try {
        const { DockerService } = await import('#services/docker_service')
        await new DockerService().recoverInterruptedInstalls()
        const { SetupJob } = await import('#jobs/setup_job')
        await SetupJob.ensureRunningIfPending()
      } catch (error) {
        logger.error(`[InstallRecoveryProvider] Check failed: ${(error as Error).message}`)
      }
    }
    setTimeout(check, FIRST_CHECK_MS).unref()
    this.timer = setInterval(check, CHECK_EVERY_MS)
    this.timer.unref()
  }

  async shutdown() {
    if (this.timer) clearInterval(this.timer)
  }
}
