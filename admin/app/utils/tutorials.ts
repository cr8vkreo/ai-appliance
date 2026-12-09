import { posix, resolve, sep } from 'node:path'
import type { TutorialType } from '../../types/tutorials.js'

/**
 * Pure helpers for the Tutorial Center: what counts as a tutorial, how it is
 * titled and grouped, and how its files are served safely. Kept free of I/O so
 * the rules can be unit-tested.
 *
 * Tutorials live under storage/tutorials. A first-level folder is a category
 * ("Onboarding/01 Welcome.md"); files at the top level go under "General".
 * Folders named assets/images, or starting with "." or "_", hold supporting
 * files (pictures an article uses) and are served but not listed.
 */

export type { TutorialType }

const EXTENSIONS: Record<string, { type: TutorialType; mime: string }> = {
  md: { type: 'article', mime: 'text/markdown; charset=utf-8' },
  pdf: { type: 'pdf', mime: 'application/pdf' },
  mp4: { type: 'video', mime: 'video/mp4' },
  m4v: { type: 'video', mime: 'video/mp4' },
  webm: { type: 'video', mime: 'video/webm' },
  ogv: { type: 'video', mime: 'video/ogg' },
  png: { type: 'image', mime: 'image/png' },
  jpg: { type: 'image', mime: 'image/jpeg' },
  jpeg: { type: 'image', mime: 'image/jpeg' },
  gif: { type: 'image', mime: 'image/gif' },
  webp: { type: 'image', mime: 'image/webp' },
}

/** Upload allowlist, shown in the picker. SVG and HTML are left out on purpose: served from this origin they could run scripts. */
export const TUTORIAL_EXTENSIONS = Object.keys(EXTENSIONS)

export const DEFAULT_CATEGORY = 'General'

const SUPPORT_FOLDERS = new Set(['assets', 'images', 'img', 'media'])

export function extensionOf(relPath: string): string {
  const base = posix.basename(relPath)
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
}

export function tutorialTypeOf(relPath: string): TutorialType | null {
  return EXTENSIONS[extensionOf(relPath)]?.type ?? null
}

export function mimeTypeOf(relPath: string): string | null {
  return EXTENSIONS[extensionOf(relPath)]?.mime ?? null
}

/** Supporting files (and anything hidden) are served but not listed as tutorials. */
export function isListedPath(relPath: string): boolean {
  const parts = relPath.split('/')
  const folders = parts.slice(0, -1)
  const file = parts.at(-1) ?? ''
  if (file.startsWith('.') || file.startsWith('_')) return false
  return !folders.some(
    (f) => f.startsWith('.') || f.startsWith('_') || SUPPORT_FOLDERS.has(f.toLowerCase())
  )
}

/** Leading "01 ", "2-", "03_" etc. set the order and are not part of the title. */
const ORDER_PREFIX = /^(\d+)[\s._-]+/

export function orderOf(name: string): number {
  const m = name.match(ORDER_PREFIX)
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER
}

/** Display title for a file name or, with isFolder, a folder name (which has no extension). */
export function prettyName(name: string, isFolder = false): string {
  const withoutExt = isFolder ? name : name.replace(/\.[^.]+$/, '')
  const cleaned = withoutExt.replace(ORDER_PREFIX, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const text = cleaned || withoutExt
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function categoryOf(relPath: string): string {
  const parts = relPath.split('/')
  return parts.length > 1 ? prettyName(parts[0], true) : DEFAULT_CATEGORY
}

/**
 * Resolves a user-supplied relative path inside `root`, or null if it would
 * escape it (.., absolute paths, backslashes, NUL). Always returns an absolute path.
 */
export function resolveInside(root: string, relPath: string): string | null {
  if (!relPath || relPath.includes('\0') || relPath.includes('\\')) return null
  if (relPath.startsWith('/')) return null
  const base = resolve(root)
  const full = resolve(base, relPath)
  return full.startsWith(base + sep) ? full : null
}

/** Category folder names users type: letters, digits, spaces and - _ only. */
export function sanitizeCategory(input: string | null | undefined): string | null {
  if (!input) return null
  const cleaned = input.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!cleaned || cleaned.startsWith('_') || cleaned.startsWith('.')) return null
  return cleaned
}

export type ByteRange = { start: number; end: number }

/**
 * Parses a single-range "Range: bytes=..." header for a file of `size` bytes.
 * Returns null when there is no usable range (serve the whole file), or
 * 'unsatisfiable' when the range lies outside the file (HTTP 416).
 */
export function parseRangeHeader(
  header: string | undefined,
  size: number
): ByteRange | 'unsatisfiable' | null {
  if (!header) return null
  const m = header.trim().match(/^bytes=(\d*)-(\d*)$/)
  if (!m) return null // multi-range or malformed: fall back to a full response
  const [, startRaw, endRaw] = m
  if (startRaw === '' && endRaw === '') return null
  let start: number
  let end: number
  if (startRaw === '') {
    const suffix = Number(endRaw)
    if (suffix === 0) return 'unsatisfiable'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(startRaw)
    end = endRaw === '' ? size - 1 : Math.min(Number(endRaw), size - 1)
  }
  if (start >= size || start > end) return 'unsatisfiable'
  return { start, end }
}

/** Public URL of a tutorial file (each path segment encoded). */
export function tutorialFileUrl(relPath: string): string {
  return '/tutorials/files/' + relPath.split('/').map(encodeURIComponent).join('/')
}

/** Public URL of a tutorial's viewer page. */
export function tutorialViewUrl(relPath: string): string {
  return '/tutorials/view/' + relPath.split('/').map(encodeURIComponent).join('/')
}

/**
 * Rewrites an image/link target found in an article at `articleRelPath`:
 * relative paths point at the article's folder (links to a tutorial open its
 * viewer, pictures load the file), script URLs are neutralized,
 * everything else (http, mailto, in-app /paths, #anchors) is left alone.
 */
export function resolveArticleUrl(
  url: string,
  articleRelPath: string,
  kind: 'link' | 'image' = 'link'
): string {
  const trimmed = url.trim()
  if (/^(javascript|vbscript|data):/i.test(trimmed.replace(/\s+/g, ''))) {
    // data: images are harmless in <img>, but not worth the special case.
    return '#'
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('#')) {
    return trimmed
  }
  const [pathPart, ...rest] = trimmed.split(/(?=[?#])/)
  const dir = posix.dirname(articleRelPath)
  const joined = posix.normalize(posix.join(dir === '.' ? '' : dir, decodeURISafe(pathPart)))
  if (joined.startsWith('..') || joined.startsWith('/')) return '#'
  // Pictures load the file itself; links open the tutorial's viewer page.
  const target =
    kind === 'link' && tutorialTypeOf(joined) ? tutorialViewUrl(joined) : tutorialFileUrl(joined)
  return target + rest.join('')
}

function decodeURISafe(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Reads `title:` and `description:` from simple YAML-style front matter. */
export function parseFrontmatter(raw: string | undefined): { title?: string; description?: string } {
  if (!raw) return {}
  const out: { title?: string; description?: string } = {}
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^(title|description)\s*:\s*(.+?)\s*$/i)
    if (m) {
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2')
      out[m[1].toLowerCase() as 'title' | 'description'] = value
    }
  }
  return out
}
