import { randomUUID } from 'node:crypto'
import type { Redis } from 'ioredis'
import logger from '@adonisjs/core/services/logger'
import queueConfig from '#config/queue'

/**
 * Bookkeeping for app installs, shared by every process (web server and queue
 * workers) through Redis.
 *
 * - Attempt id: each install attempt gets one, and every container it creates
 *   carries it as a label. Cleanup after a failure removes a container only if
 *   it carries that attempt's id, so an existing container that merely has the
 *   same name (a working app, or one made by someone else) is never deleted.
 * - Lease: renewed every few seconds while the install runs. An app stuck on
 *   "installing" with no live lease was interrupted (the process died or the
 *   appliance restarted) and can be recovered.
 * - Last error: the friendly failure message, so any process or page can show it.
 */

export const INSTALL_ATTEMPT_LABEL = 'io.ai-appliance.install-attempt'

const LEASE_MS = 60_000
const RENEW_MS = 15_000
const ATTEMPT_TTL_S = 7 * 24 * 3600
const ERROR_TTL_S = 30 * 24 * 3600

const key = (kind: 'attempt' | 'lease' | 'error', service: string) => `nomad:install:${kind}:${service}`
const redis = () => queueConfig.connection as unknown as Redis

export class InstallAttempt {
  private timer: NodeJS.Timeout | null

  constructor(
    readonly service: string,
    readonly id: string
  ) {
    this.timer = setInterval(() => {
      redis()
        .set(key('lease', service), id, 'PX', LEASE_MS)
        .catch((e) => logger.warn(`[InstallTracker] Could not renew the lease for ${service}: ${e.message}`))
    }, RENEW_MS)
    this.timer.unref?.()
  }

  /** Labels to put on every container this attempt creates. */
  get labels(): Record<string, string> {
    return { [INSTALL_ATTEMPT_LABEL]: this.id }
  }

  /** Stop renewing and forget the attempt (after success, or once cleanup is done). */
  async end(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await quietly(() => redis().del(key('lease', this.service), key('attempt', this.service)))
  }
}

async function quietly<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (e: any) {
    logger.warn(`[InstallTracker] Redis call failed: ${e.message}`)
    return null
  }
}

export const InstallTracker = {
  async begin(service: string): Promise<InstallAttempt> {
    const id = randomUUID()
    await quietly(() =>
      redis()
        .multi()
        .set(key('attempt', service), id, 'EX', ATTEMPT_TTL_S)
        .set(key('lease', service), id, 'PX', LEASE_MS)
        .del(key('error', service))
        .exec()
    )
    return new InstallAttempt(service, id)
  },

  /** The id of the attempt in progress (or interrupted) for this app, if any. */
  async currentAttempt(service: string): Promise<string | null> {
    return quietly(() => redis().get(key('attempt', service)))
  },

  async forgetAttempt(service: string): Promise<void> {
    await quietly(() => redis().del(key('attempt', service), key('lease', service)))
  },

  /** True while some process is actively working on this app's install. */
  async hasLease(service: string): Promise<boolean> {
    return Boolean(await quietly(() => redis().exists(key('lease', service))))
  },

  async setError(service: string, message: string): Promise<void> {
    await quietly(() => redis().set(key('error', service), message, 'EX', ERROR_TTL_S))
  },

  async getErrors(services: string[]): Promise<Record<string, string | undefined>> {
    if (services.length === 0) return {}
    const values = (await quietly(() => redis().mget(...services.map((s) => key('error', s))))) ?? []
    return Object.fromEntries(services.map((s, i) => [s, values[i] ?? undefined]))
  },

  async clearError(service: string): Promise<void> {
    await quietly(() => redis().del(key('error', service)))
  },
}
