import { BaseCommand, flags } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { Worker } from 'bullmq'
import queueConfig from '#config/queue'
import { RunDownloadJob } from '#jobs/run_download_job'
import { DownloadModelJob } from '#jobs/download_model_job'
import { EmbedFileJob } from '#jobs/embed_file_job'
import { CheckUpdateJob } from '#jobs/check_update_job'
import { CheckServiceUpdatesJob } from '#jobs/check_service_updates_job'
import { AutoUpdateJob } from '#jobs/auto_update_job'
import { AppAutoUpdateJob } from '#jobs/app_auto_update_job'
import { ContentAutoUpdateJob } from '#jobs/content_auto_update_job'
import { SetupJob } from '#jobs/setup_job'
import { stallOptionsForQueue, type StallOptions } from '../../app/utils/queue_stall_options.js'

export default class QueueWork extends BaseCommand {
  static commandName = 'queue:work'
  static description = 'Start processing jobs from the queue'

  @flags.string({ description: 'Queue name to process' })
  declare queue: string

  @flags.boolean({ description: 'Process all queues automatically' })
  declare all: boolean

  static options: CommandOptions = {
    startApp: true,
    staysAlive: true,
  }

  async run() {
    // Validate that either --queue or --all is provided
    if (!this.queue && !this.all) {
      this.logger.error('You must specify either --queue=<name> or --all')
      process.exit(1)
    }

    if (this.queue && this.all) {
      this.logger.error('Cannot specify both --queue and --all flags')
      process.exit(1)
    }

    const [jobHandlers, allQueues] = await this.loadJobHandlers()

    // Determine which queues to process
    const queuesToProcess = this.all ? Array.from(allQueues.values()) : [this.queue]

    this.logger.info(`Starting workers for queues: ${queuesToProcess.join(', ')}`)

    const workers: Worker[] = []

    // Create a worker for each queue
    for (const queueName of queuesToProcess) {
      const stall = this.getStallOptionsForQueue(queueName)
      const worker = new Worker(
        queueName,
        async (job) => {
          this.logger.info(`[${queueName}] Processing job: ${job.id} of type: ${job.name}`)
          const jobHandler = jobHandlers.get(job.name)
          if (!jobHandler) {
            throw new Error(`No handler found for job: ${job.name}`)
          }

          return await jobHandler.handle(job)
        },
        {
          connection: queueConfig.connection,
          concurrency: this.getConcurrencyForQueue(queueName),
          // lockDuration/maxStalledCount are per-queue — see
          // getStallOptionsForQueue for which queues override the default
          // (300000, BullMQ's default maxStalledCount) and why. Queues without
          // an entry there are unaffected.
          lockDuration: stall.lockDuration,
          ...(stall.maxStalledCount !== undefined
            ? { maxStalledCount: stall.maxStalledCount }
            : {}),
          autorun: true,
        }
      )

      // Required to prevent Node from treating BullMQ internal errors as unhandled
      // EventEmitter errors that crash the process.
      worker.on('error', (err) => {
        this.logger.error(`[${queueName}] Worker error: ${err.message}`)
      })

      worker.on('failed', async (job, err) => {
        this.logger.error(`[${queueName}] Job failed: ${job?.id}, Error: ${err.message}`)

        // BullMQ emits `failed` on every attempt. `finishedOn` is set only when the job moved to
        // the failed set for good: retries exhausted OR an UnrecoverableError (disk full, gated
        // auth, cancel) that skipped them. Comparing attemptsMade to opts.attempts misses the
        // second case, since an UnrecoverableError on attempt 1 of 10 leaves attemptsMade at 1.
        const isTerminalFailure = !!job?.finishedOn

        // If this was a Wikipedia download, mark it as failed in the DB — only on terminal
        // failure, otherwise a transient error shows "failed" while the next attempt runs
        if (
          isTerminalFailure &&
          job?.data?.filetype === 'zim' &&
          job?.data?.url?.includes('wikipedia_en_')
        ) {
          try {
            const { DockerService } = await import('#services/docker_service')
            const { ZimService } = await import('#services/zim_service')
            const dockerService = new DockerService()
            const zimService = new ZimService(dockerService)
            await zimService.onWikipediaDownloadComplete(job.data.url, false)
          } catch (e: any) {
            this.logger.error(
              `[${queueName}] Failed to update Wikipedia status: ${e.message}`
            )
          }
        }

        // Terminal failure of an AUTO content update → advance that resource's
        // backoff (self-disables after MAX_CONSECUTIVE_FAILURES). Gated on terminal
        // failure so each doomed download counts once, not once per retry. Manual
        // downloads (auto !== true) are deliberately excluded, and so are user cancels:
        // they are terminal too now, and must not count toward self-disabling the update.
        const meta = job?.data?.resourceMetadata
        const userCancelled = err?.message?.startsWith(RunDownloadJob.CANCELLED_PREFIX) ?? false
        if (
          job?.name === RunDownloadJob.key &&
          meta?.auto === true &&
          isTerminalFailure &&
          !userCancelled
        ) {
          try {
            const { default: InstalledResource } = await import('#models/installed_resource')
            const { recordResourceUpdateFailure } = await import(
              '../../app/utils/content_auto_update_backoff.js'
            )
            const resource = await InstalledResource.query()
              .where('resource_id', meta.resource_id)
              .where('resource_type', job.data.filetype)
              .first()
            if (resource) {
              await recordResourceUpdateFailure(
                resource,
                err instanceof Error ? err.message : String(err)
              )
            }
          } catch (e: any) {
            this.logger.error(
              `[${queueName}] Failed to record content auto-update backoff: ${e.message}`
            )
          }
        }
      })

      worker.on('completed', (job) => {
        this.logger.info(`[${queueName}] Job completed: ${job.id}`)
      })

      workers.push(worker)
      this.logger.info(`Worker started for queue: ${queueName}`)
    }

    // Schedule nightly update checks (idempotent, will persist over restarts)
    await CheckUpdateJob.scheduleNightly()
    await CheckServiceUpdatesJob.scheduleNightly()
    await AutoUpdateJob.schedule()
    await AppAutoUpdateJob.schedule()
    await ContentAutoUpdateJob.schedule()

    // Carry on an unfinished first-run setup (e.g. after a restart).
    await SetupJob.ensureRunningIfPending().catch((error) =>
      this.logger.error(`Could not resume first-run setup: ${error.message}`)
    )

    // Safety net: log unhandled rejections instead of crashing the worker process.
    // Individual job errors are already caught by BullMQ; this catches anything that
    // escapes (e.g. a fire-and-forget promise in a callback that rejects unexpectedly).
    process.on('unhandledRejection', (reason) => {
      this.logger.error(
        `Unhandled promise rejection in worker process: ${reason instanceof Error ? reason.message : String(reason)}`
      )
    })

    // Graceful shutdown for all workers
    process.on('SIGTERM', async () => {
      this.logger.info('SIGTERM received. Shutting down workers...')
      await Promise.all(workers.map((worker) => worker.close()))
      this.logger.info('All workers shut down gracefully.')
      process.exit(0)
    })
  }

  private async loadJobHandlers(): Promise<[Map<string, any>, Map<string, string>]> {
    const handlers = new Map<string, any>()
    const queues = new Map<string, string>()

    handlers.set(RunDownloadJob.key, new RunDownloadJob())
    handlers.set(DownloadModelJob.key, new DownloadModelJob())
    handlers.set(EmbedFileJob.key, new EmbedFileJob())
    handlers.set(CheckUpdateJob.key, new CheckUpdateJob())
    handlers.set(CheckServiceUpdatesJob.key, new CheckServiceUpdatesJob())
    handlers.set(AutoUpdateJob.key, new AutoUpdateJob())
    handlers.set(AppAutoUpdateJob.key, new AppAutoUpdateJob())
    handlers.set(ContentAutoUpdateJob.key, new ContentAutoUpdateJob())
    handlers.set(SetupJob.key, new SetupJob())

    queues.set(RunDownloadJob.key, RunDownloadJob.queue)
    queues.set(DownloadModelJob.key, DownloadModelJob.queue)
    queues.set(EmbedFileJob.key, EmbedFileJob.queue)
    queues.set(CheckUpdateJob.key, CheckUpdateJob.queue)
    queues.set(CheckServiceUpdatesJob.key, CheckServiceUpdatesJob.queue)
    queues.set(AutoUpdateJob.key, AutoUpdateJob.queue)
    queues.set(AppAutoUpdateJob.key, AppAutoUpdateJob.queue)
    queues.set(ContentAutoUpdateJob.key, ContentAutoUpdateJob.queue)
    queues.set(SetupJob.key, SetupJob.queue)

    return [handlers, queues]
  }

  /**
   * Per-queue BullMQ stall-recovery options. See `queue_stall_options.ts` for
   * the reasoning behind each queue's entry; the decision itself is kept pure
   * and unit-tested there.
   */
  private getStallOptionsForQueue(queueName: string): StallOptions {
    return stallOptionsForQueue(queueName, {
      embedFile: EmbedFileJob.queue,
      download: RunDownloadJob.queue,
      setup: SetupJob.queue,
    })
  }

  /**
   * Get concurrency setting for a specific queue
   * Can be customized per queue based on workload characteristics
   */
  private getConcurrencyForQueue(queueName: string): number {
    const concurrencyMap: Record<string, number> = {
      [RunDownloadJob.queue]: 3,
      [DownloadModelJob.queue]: 2, // Lower concurrency for resource-intensive model downloads
      [EmbedFileJob.queue]: 2, // Lower concurrency for embedding jobs, can be resource intensive
      [CheckUpdateJob.queue]: 1, // No need to run more than one update check at a time
      [SetupJob.queue]: 1, // One setup runner; it installs apps one at a time
      default: 3,
    }

    return concurrencyMap[queueName] || concurrencyMap.default
  }
}
