/**
 * Preloaded by `npm run test:unit` (node --test) before any spec file.
 *
 * Many services import Adonis singletons such as the logger at module scope. Those only
 * exist once an Adonis app has been created and booted, so without this every spec that
 * touches such a service crashed on import ("Cannot read properties of undefined (reading
 * 'booted')"). Booting here makes those specs runnable under plain node:test.
 *
 * It also pins the environment the specs assume, so results don't depend on the
 * developer's own .env (for example a dev NOMAD_STORAGE_PATH): values already in
 * process.env take precedence over .env when Adonis loads it.
 */
import 'reflect-metadata'
import { after } from 'node:test'
import { Ignitor } from '@adonisjs/core'

process.env.NODE_ENV = 'test'
process.env.NOMAD_STORAGE_PATH = '/opt/project-nomad/storage'
process.env.LOG_LEVEL = process.env.LOG_LEVEL_TEST ?? 'silent'

const APP_ROOT = new URL('../../', import.meta.url)

const app = new Ignitor(APP_ROOT, {
  importer: (filePath: string) =>
    filePath.startsWith('./') || filePath.startsWith('../')
      ? import(new URL(filePath, APP_ROOT).href)
      : import(filePath),
}).createApp('test')

// The framework providers from adonisrc.ts, minus the ones that do work at startup: the
// Vite dev server (every spec process would try to bind the same port) and our own
// providers in #providers/* (Docker, catalogs, docs sync). Transmit is replaced by a
// no-op stand-in below: the real one connects to Redis at boot. Keep this in step with
// adonisrc.ts when a framework provider is added there.
app.rcContents({
  providers: [
    () => import('@adonisjs/core/providers/app_provider'),
    () => import('@adonisjs/core/providers/hash_provider'),
    () => import('@adonisjs/core/providers/vinejs_provider'),
    () => import('@adonisjs/core/providers/edge_provider'),
    () => import('@adonisjs/session/session_provider'),
    () => import('@adonisjs/shield/shield_provider'),
    () => import('@adonisjs/static/static_provider'),
    () => import('@adonisjs/cors/cors_provider'),
    () => import('@adonisjs/lucid/database_provider'),
    () => import('@adonisjs/inertia/inertia_provider'),
  ],
  preloads: [],
})

app.booting(async () => {
  await import('#start/env')
  // Services broadcast progress through Transmit; in unit tests those messages go nowhere.
  app.container.singleton('transmit' as any, () => ({
    broadcast() {},
    broadcastExcept() {},
    authorize() {},
    registerRoutes() {},
    on() {},
    getManager() {},
  }))
})
await app.init()
await app.boot()

// Booted providers hold open handles (connections, timers); without this each spec
// process would finish its tests and then never exit.
after(() => app.terminate())
