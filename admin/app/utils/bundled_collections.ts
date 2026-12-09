import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Catalogs ship with each release (owner's decision: no live catalog fetch).
 * The image copies the repository's collections/ folder to /app/collections;
 * in development the app runs from admin/, so the folder is one level up.
 */
export async function readBundledCollection(fileName: 'kiwix-categories.json' | 'wikipedia.json') {
  const candidates = [
    join(process.cwd(), 'collections', fileName),
    join(process.cwd(), '..', 'collections', fileName),
  ]
  for (const path of candidates) {
    try {
      return JSON.parse(await readFile(path, 'utf-8')) as unknown
    } catch (error: any) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  throw new Error(`Bundled catalog ${fileName} not found (looked in ${candidates.join(', ')})`)
}
