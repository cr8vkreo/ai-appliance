import { Job } from 'bullmq'
import logger from '@adonisjs/core/services/logger'
import { QueueService } from '#services/queue_service'

const PASS_INTERVAL_MS = 3000
const MAX_RUNTIME_MS = 12 * 3600 * 1000

/**
 * Works through the first-run setup plan on the server, so installs carry on
 * whether or not anyone keeps the progress page open.
 *
 * One job at a time (fixed job id, its own queue with concurrency 1). It loops
 * over SetupService.runPass() until every step is ready or failed. If the worker
 * process dies, BullMQ's stall check puts the job back in the queue and a new
 * worker picks it up; the queue worker and the web server also start it again
 * whenever a plan is unfinished and no runner exists.
 */
export class SetupJob {
  static get queue() {
    return 'setup'
  }

  static get key() {
    return 'run-setup'
  }

  static readonly jobId = 'setup-runner'

  async handle(_job: Job) {
    const { SetupService } = await import('#services/setup_service')
    const setup = new SetupService()
    const deadline = Date.now() + MAX_RUNTIME_MS
    // Stop only after two passes in a row find nothing to do, so a Retry clicked
    // during the last pass is still picked up by this runner.
    let idlePasses = 0
    while (Date.now() < deadline) {
      let done = false
      try {
        done = (await setup.runPass()).done
      } catch (error) {
        logger.error(`[SetupJob] Pass failed, trying again: ${(error as Error).message}`)
      }
      idlePasses = done ? idlePasses + 1 : 0
      if (idlePasses >= 2) return { finished: true }
      await new Promise((resolve) => setTimeout(resolve, PASS_INTERVAL_MS))
    }
    logger.warn('[SetupJob] Stopped after the maximum runtime; it restarts when needed.')
    return { finished: false }
  }

  /** True while a runner is queued or running. */
  static async isRunning(): Promise<boolean> {
    const job = await QueueService.getInstance().getQueue(this.queue).getJob(this.jobId)
    if (!job) return false
    const state = await job.getState()
    return state === 'active' || state === 'waiting' || state === 'delayed' || state === 'prioritized'
  }

  /** Queue the runner unless one is already queued or running. */
  static async ensureRunning(): Promise<void> {
    const queue = QueueService.getInstance().getQueue(this.queue)
    const existing = await queue.getJob(this.jobId)
    if (existing) {
      const state = await existing.getState()
      if (state === 'active' || state === 'waiting' || state === 'delayed' || state === 'prioritized') return
      await existing.remove().catch(() => {})
    }
    await queue.add(
      this.key,
      {},
      {
        jobId: this.jobId,
        attempts: 5,
        backoff: { type: 'fixed', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: true,
      }
    )
    logger.info('[SetupJob] Setup runner queued.')
  }

  /** Start the runner if a setup plan is unfinished (used at startup). */
  static async ensureRunningIfPending(): Promise<void> {
    const { SetupService } = await import('#services/setup_service')
    const plan = await new SetupService().getPlan()
    if (plan && !plan.finishedAt) await this.ensureRunning()
  }
}
