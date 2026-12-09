import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { DocsService } from '#services/docs_service'
import {
  TutorialNotFoundError,
  TutorialService,
  TutorialUploadError,
} from '#services/tutorial_service'
import {
  mimeTypeOf,
  parseRangeHeader,
  sanitizeCategory,
  TUTORIAL_EXTENSIONS,
  tutorialFileUrl,
} from '../utils/tutorials.js'

/** The wildcard part of /tutorials/view/* and /tutorials/files/* as a relative path. */
function wildcardPath(params: Record<string, any>): string {
  const raw = params['*']
  const parts: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split('/') : []
  return parts
    .map((p) => {
      try {
        return decodeURIComponent(p)
      } catch {
        return p
      }
    })
    .join('/')
}

@inject()
export default class TutorialsController {
  constructor(
    private tutorialService: TutorialService,
    private docsService: DocsService
  ) {}

  async index({ inertia }: HttpContext) {
    const [tutorials, guides] = await Promise.all([
      this.tutorialService.list(),
      this.docsService.getDocs(),
    ])
    return inertia.render('tutorials/index', {
      tutorials,
      guides,
      acceptedExtensions: TUTORIAL_EXTENSIONS,
    })
  }

  async view({ params, inertia, response }: HttpContext) {
    const rel = wildcardPath(params)
    try {
      const { item, content, hasOwnHeading } = await this.tutorialService.get(rel)
      return inertia.render('tutorials/view', {
        item,
        content,
        hasOwnHeading,
        fileUrl: tutorialFileUrl(item.path),
      })
    } catch (error) {
      if (error instanceof TutorialNotFoundError) {
        return response.redirect('/tutorials')
      }
      throw error
    }
  }

  /**
   * Serves a tutorial file. Supports single byte ranges so videos can seek
   * and start playing before the whole file has loaded.
   */
  async file({ params, request, response }: HttpContext) {
    const rel = wildcardPath(params)
    let full: string
    try {
      full = await this.tutorialService.resolveFile(rel)
    } catch {
      return response.notFound({ error: 'Not found' })
    }
    const { size } = await stat(full)

    response.header('Content-Type', mimeTypeOf(rel) ?? 'application/octet-stream')
    // Only allowlisted types are served; nosniff stops a browser treating them as anything else.
    response.header('X-Content-Type-Options', 'nosniff')
    response.header('Accept-Ranges', 'bytes')
    // The PDF viewer frames these files; still refuse framing by other sites.
    response.header('X-Frame-Options', 'SAMEORIGIN')
    response.header('Cache-Control', 'private, max-age=300')

    const range = parseRangeHeader(request.header('range'), size)
    if (range === 'unsatisfiable') {
      response.header('Content-Range', `bytes */${size}`)
      return response.status(416).send('')
    }
    if (range) {
      response.status(206)
      response.header('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
      response.header('Content-Length', String(range.end - range.start + 1))
      return response.stream(createReadStream(full, { start: range.start, end: range.end }))
    }
    response.header('Content-Length', String(size))
    return response.stream(createReadStream(full))
  }

  async list({}: HttpContext) {
    return this.tutorialService.list()
  }

  /**
   * Streams uploads straight to disk (the route is excluded from the body
   * parser's 110 MB limit) so training videos of any size can be added.
   * The category comes from the query string: ?category=Onboarding.
   */
  async upload({ request, response }: HttpContext) {
    const category = sanitizeCategory(request.qs().category)
    const saved: string[] = []
    const failed: Array<{ file: string; message: string }> = []

    request.multipart.onFile('*', {}, async (part) => {
      const clientName = part.filename || 'upload'
      try {
        saved.push(await this.tutorialService.saveUpload(clientName, category, part))
      } catch (error) {
        part.resume()
        failed.push({
          file: clientName,
          message:
            error instanceof TutorialUploadError ? error.message : 'The file could not be saved.',
        })
        if (!(error instanceof TutorialUploadError)) {
          logger.error({ err: error }, `[TutorialsController] Upload of ${clientName} failed`)
        }
      }
    })

    try {
      await request.multipart.process()
    } catch (error) {
      logger.error({ err: error }, '[TutorialsController] Upload stream failed')
      return response.status(400).send({ message: 'The upload was interrupted.', saved, failed })
    }

    if (saved.length === 0 && failed.length === 0) {
      return response.status(400).send({ message: 'No file received.', saved, failed })
    }
    const status = saved.length === 0 ? (failed.some((f) => f.message.includes('already exists')) ? 409 : 422) : 201
    return response.status(status).send({
      message:
        saved.length > 0
          ? `Added ${saved.length} tutorial${saved.length === 1 ? '' : 's'}.`
          : failed[0].message,
      saved,
      failed,
    })
  }

  async destroy({ request, response }: HttpContext) {
    const rel = String(request.input('path', ''))
    try {
      await this.tutorialService.delete(rel)
      return { success: true }
    } catch (error) {
      if (error instanceof TutorialNotFoundError) return response.notFound({ error: 'Not found' })
      throw error
    }
  }
}
