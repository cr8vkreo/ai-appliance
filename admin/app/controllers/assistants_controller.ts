import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import { readFile } from 'node:fs/promises'
import { AssistantError, AssistantService } from '#services/assistant_service'
import {
  assistantBudgetValidator,
  assistantExportValidator,
  assistantPinPreviewValidator,
  assistantValidator,
} from '#validators/assistant'
import { ASSISTANT_TEMPLATES } from '../../constants/assistant_templates.js'

@inject()
export default class AssistantsController {
  constructor(private assistants: AssistantService) {}

  /** Turns a plain-language AssistantError into a JSON error the page can show. */
  private async run<T>(response: HttpContext['response'], fn: () => Promise<T>) {
    try {
      return await fn()
    } catch (error) {
      if (error instanceof AssistantError) {
        return response.status(error.status).json({ message: error.message })
      }
      throw error
    }
  }

  // ---- Pages ---------------------------------------------------------------

  async pageIndex({ inertia }: HttpContext) {
    return inertia.render('assistants/index')
  }

  async pageNew({ inertia, request }: HttpContext) {
    const key = String(request.input('template', ''))
    const template = ASSISTANT_TEMPLATES.find((t) => t.key === key) ?? null
    return inertia.render('assistants/edit', { assistant: null, template })
  }

  async pageEdit({ inertia, params, response }: HttpContext) {
    const a = await this.assistants.find(Number(params.id))
    if (!a || a.type !== 'assistant') return response.redirect('/assistants')
    return inertia.render('assistants/edit', { assistant: this.assistants.toSummary(a), template: null })
  }

  // ---- API -----------------------------------------------------------------

  async index({ request }: HttpContext) {
    const includeArchived = request.input('archived') === 'true'
    return { assistants: await this.assistants.list(includeArchived), templates: ASSISTANT_TEMPLATES }
  }

  async show({ params, response }: HttpContext) {
    return this.run(response, async () =>
      this.assistants.toSummary(await this.assistants.findOrFail(Number(params.id)))
    )
  }

  async store({ request, response }: HttpContext) {
    const input = await request.validateUsing(assistantValidator)
    return this.run(response, async () => {
      const a = await this.assistants.create(input)
      return response.status(201).json(this.assistants.toSummary(a))
    })
  }

  async update({ params, request, response }: HttpContext) {
    const input = await request.validateUsing(assistantValidator)
    return this.run(response, async () =>
      this.assistants.toSummary(await this.assistants.update(Number(params.id), input))
    )
  }

  /** Archives: hidden from the list, its chats keep working. */
  async destroy({ params, response }: HttpContext) {
    return this.run(response, async () => {
      await this.assistants.archive(Number(params.id))
      return response.status(204)
    })
  }

  async status({ params, request, response }: HttpContext) {
    return this.run(response, async () =>
      this.assistants.status(Number(params.id), request.input('model', null))
    )
  }

  async warnings({ params, response }: HttpContext) {
    return this.run(response, async () => {
      const a = await this.assistants.findOrFail(Number(params.id))
      return { warnings: await this.assistants.warningsFor(a) }
    })
  }

  async budget({ request, response }: HttpContext) {
    const input = await request.validateUsing(assistantBudgetValidator)
    return this.run(response, async () => this.assistants.previewBudget(input))
  }

  /** Extract (OCR if needed) one document so the form can show its size. */
  async previewPin({ request, response }: HttpContext) {
    const { source } = await request.validateUsing(assistantPinPreviewValidator)
    return this.run(response, async () => {
      const pin = await this.assistants.extractPin(source)
      return { source: pin.source, fileName: pin.fileName, charCount: pin.content.length }
    })
  }

  async export({ request, response }: HttpContext) {
    const { ids } = await request.validateUsing(assistantExportValidator)
    return this.run(response, async () => {
      const file = await this.assistants.exportFile(ids)
      const stamp = new Date().toISOString().slice(0, 10)
      const name = ids.length === 1 ? slug(file.assistants[0].name) : 'assistants'
      response.header('Content-Type', 'application/json')
      response.header('Content-Disposition', `attachment; filename="${name}-${stamp}.assistants.json"`)
      return JSON.stringify(file)
    })
  }

  private async readImportFile(request: HttpContext['request']): Promise<unknown> {
    const upload = request.file('file', { size: '100mb', extnames: ['json'] })
    if (!upload || !upload.isValid || !upload.tmpPath) {
      throw new AssistantError(
        upload?.errors?.[0]?.message ?? 'Choose an assistants file (.assistants.json) to import.'
      )
    }
    try {
      return JSON.parse(await readFile(upload.tmpPath, 'utf-8'))
    } catch {
      throw new AssistantError('This file could not be read. It may be damaged or not an assistants file.')
    }
  }

  async importPreview({ request, response }: HttpContext) {
    return this.run(response, async () => this.assistants.previewImport(await this.readImportFile(request)))
  }

  async importApply({ request, response }: HttpContext) {
    return this.run(response, async () => {
      const raw = await this.readImportFile(request)
      const only = request.input('indexes')
      const indexes =
        typeof only === 'string' && only.trim()
          ? only.split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0)
          : undefined
      const created = await this.assistants.applyImport(raw, indexes)
      return response.status(201).json({ created })
    })
  }
}

function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'assistant'
}
