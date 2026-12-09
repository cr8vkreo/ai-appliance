import Markdoc from '@markdoc/markdoc'
import { readdir, readFile, rename, stat, unlink } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import type { Readable } from 'node:stream'
import logger from '@adonisjs/core/services/logger'
import { blockingFindings, markdocConfig } from '../utils/docs_markdoc.js'
import {
  ensureDirectoryExists,
  listDirectoryContentsRecursive,
  sanitizeFilename,
  TUTORIALS_STORAGE_PATH,
} from '../utils/fs.js'
import {
  categoryOf,
  DEFAULT_CATEGORY,
  isListedPath,
  orderOf,
  parseFrontmatter,
  prettyName,
  resolveArticleUrl,
  resolveInside,
  tutorialTypeOf,
} from '../utils/tutorials.js'
import type { TutorialItem } from '../../types/tutorials.js'

export type { TutorialItem }

export class TutorialNotFoundError extends Error {}
export class TutorialUploadError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message)
  }
}

/**
 * The Tutorial Center's content: guides, PDFs, videos and images that the
 * owner places under storage/tutorials (by upload here, or through File
 * Browser). Articles are Markdown rendered with the same Markdoc schema as the
 * built-in guides.
 */
export class TutorialService {
  root(): string {
    return join(process.cwd(), TUTORIALS_STORAGE_PATH)
  }

  async list(): Promise<TutorialItem[]> {
    const root = this.root()
    await ensureDirectoryExists(root)
    const entries = await listDirectoryContentsRecursive(root)

    const items = await Promise.all(
      entries
        .filter((e) => e.type === 'file')
        .map(async (entry): Promise<TutorialItem | null> => {
          const rel = relative(root, entry.key).split(sep).join('/')
          const type = tutorialTypeOf(rel)
          if (!type || !isListedPath(rel)) return null
          const stats = await stat(entry.key).catch(() => null)
          if (!stats) return null
          const name = posix.basename(rel)
          let title = prettyName(name)
          let description: string | null = null
          if (type === 'article') {
            const meta = await this._articleMeta(entry.key)
            title = meta.title ?? title
            description = meta.description ?? null
          }
          return {
            path: rel,
            title,
            description,
            category: categoryOf(rel),
            type,
            size: stats.size,
            updatedAt: stats.mtime.toISOString(),
            order: orderOf(name),
          }
        })
    )

    return items
      .filter((i): i is TutorialItem => i !== null)
      .sort((a, b) => {
        if (a.category !== b.category) {
          // "General" first, then by the folder's number prefix, then alphabetical.
          if (a.category === DEFAULT_CATEGORY) return -1
          if (b.category === DEFAULT_CATEGORY) return 1
          const byNumber = orderOf(a.path.split('/')[0]) - orderOf(b.path.split('/')[0])
          return byNumber || a.category.localeCompare(b.category)
        }
        return a.order - b.order || a.title.localeCompare(b.title)
      })
  }

  /** Absolute path of a tutorial file that exists and has an allowed type. */
  async resolveFile(relPath: string): Promise<string> {
    const full = resolveInside(this.root(), relPath)
    if (!full || !tutorialTypeOf(relPath)) throw new TutorialNotFoundError()
    const stats = await stat(full).catch(() => null)
    if (!stats?.isFile()) throw new TutorialNotFoundError()
    return full
  }

  async get(
    relPath: string
  ): Promise<{ item: TutorialItem; content: unknown | null; hasOwnHeading: boolean }> {
    const full = await this.resolveFile(relPath)
    const rel = relPath
    const type = tutorialTypeOf(rel)!
    const stats = await stat(full)
    const name = posix.basename(rel)
    const item: TutorialItem = {
      path: rel,
      title: prettyName(name),
      description: null,
      category: categoryOf(rel),
      type,
      size: stats.size,
      updatedAt: stats.mtime.toISOString(),
      order: orderOf(name),
    }
    if (type !== 'article') return { item, content: null, hasOwnHeading: false }

    const source = await readFile(full, 'utf-8')
    const ast = Markdoc.parse(source)
    const meta = this._metaFromSource(source)
    item.title = meta.title ?? item.title
    item.description = meta.description ?? null

    // Relative pictures and links point at the article's own folder.
    for (const node of ast.walk()) {
      if (node.type === 'image' && typeof node.attributes.src === 'string') {
        node.attributes.src = resolveArticleUrl(node.attributes.src, rel, 'image')
      } else if (node.type === 'link' && typeof node.attributes.href === 'string') {
        node.attributes.href = resolveArticleUrl(node.attributes.href, rel)
      }
    }
    const errors = blockingFindings(Markdoc.validate(ast, markdocConfig))
    if (errors.length > 0) {
      // An owner-written article should still show; log what Markdoc disliked.
      logger.warn(
        `[TutorialService] Markdoc findings in ${rel}: ${errors.map((e) => e.error.message).join('; ')}`
      )
    }
    return {
      item,
      content: Markdoc.transform(ast, markdocConfig),
      // The page shows its own title only when the article does not start with one.
      hasOwnHeading: /^#\s/m.test(source),
    }
  }

  /**
   * Streams one uploaded file into the category folder. Writes to a .tmp file
   * first so a broken upload never leaves a half file that looks complete.
   */
  async saveUpload(
    clientName: string,
    category: string | null,
    stream: Readable
  ): Promise<TutorialItem['path']> {
    const type = tutorialTypeOf(clientName)
    if (!type) {
      throw new TutorialUploadError(
        'That file type is not supported. Use Markdown, PDF, MP4/WebM video or PNG/JPEG/GIF/WebP images.',
        422
      )
    }
    const folder = category ? await this._folderForCategory(category) : ''
    const fileName = sanitizeFilename(clientName)
    const rel = folder ? `${folder}/${fileName}` : fileName
    const full = resolveInside(this.root(), rel)
    if (!full) throw new TutorialUploadError('Invalid file name.', 422)

    const exists = await stat(full).then(() => true).catch(() => false)
    if (exists) {
      throw new TutorialUploadError(
        `A tutorial named "${fileName}" already exists${folder ? ` in ${folder}` : ''}.`,
        409
      )
    }

    await ensureDirectoryExists(join(this.root(), folder))
    const tmp = full + '.uploading'
    try {
      await new Promise<void>((resolvePromise, reject) => {
        const ws = createWriteStream(tmp)
        ws.on('error', reject)
        ws.on('finish', resolvePromise)
        stream.on('error', reject)
        stream.pipe(ws)
      })
      await rename(tmp, full)
    } catch (error) {
      await unlink(tmp).catch(() => {})
      throw error
    }
    return rel
  }

  async delete(relPath: string): Promise<void> {
    const full = await this.resolveFile(relPath)
    await unlink(full)
  }

  /**
   * The existing folder a typed category refers to ("onboarding" finds
   * "01 Onboarding"), or the typed name as a new folder.
   */
  private async _folderForCategory(category: string): Promise<string> {
    const wanted = category.toLowerCase()
    const entries = await readdir(this.root(), { withFileTypes: true }).catch(() => [])
    const match = entries.find(
      (e) =>
        e.isDirectory() &&
        (e.name.toLowerCase() === wanted || prettyName(e.name, true).toLowerCase() === wanted)
    )
    return match?.name ?? category
  }

  private async _articleMeta(fullPath: string): Promise<{ title?: string; description?: string }> {
    try {
      return this._metaFromSource(await readFile(fullPath, 'utf-8'))
    } catch {
      return {}
    }
  }

  private _metaFromSource(source: string): { title?: string; description?: string } {
    const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    const meta = parseFrontmatter(fm?.[1])
    if (!meta.title) {
      // Fall back to the first "# Heading" so plain Markdown files get a real title.
      const h1 = source.match(/^#\s+(.+?)\s*#*\s*$/m)
      if (h1) meta.title = h1[1]
    }
    return meta
  }
}
