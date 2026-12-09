/**
 * Decides which built-in guides (admin/docs/*.md) the AI must (re)learn and
 * which stale copies it must forget. Pure, so the rules are unit-tested.
 *
 * Chunk ids are random, so embedding a guide again without first deleting its
 * old chunks would leave duplicates. Each guide's content hash is remembered in
 * a manifest; a guide is embedded again only when its text changed, it is new,
 * or its chunks are missing from the index (for example after a reset).
 */

/** Guides the AI should not learn: the changelog would fill answers with version history. */
export const BUILTIN_DOCS_NOT_INDEXED = new Set(['release-notes.md'])

export type BuiltinDocsPlan = {
  /** Sources to embed (any old chunks are purged first). */
  embed: string[]
  /** Sources whose chunks must be removed from the index. */
  purge: string[]
}

export function planBuiltinDocsSync(input: {
  /** Guides on disk: source -> content hash. */
  onDisk: Record<string, string>
  /** Hashes recorded at the last sync, or null if never synced this way. */
  manifest: Record<string, string> | null
  /** Built-in guide sources currently present in the index. */
  indexed: string[]
  /** Re-embed every guide even if unchanged. */
  force?: boolean
}): BuiltinDocsPlan {
  const indexed = new Set(input.indexed)
  const embed = Object.keys(input.onDisk)
    .filter(
      (source) =>
        input.force ||
        input.manifest === null ||
        input.manifest[source] !== input.onDisk[source] ||
        !indexed.has(source)
    )
    .sort()
  const embedSet = new Set(embed)
  const purge = [...indexed]
    .filter((source) => !(source in input.onDisk) || embedSet.has(source))
    .sort()
  return { embed, purge }
}

export function parseDocsManifest(raw: string | null | undefined): Record<string, string> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return Object.fromEntries(
      Object.entries(parsed).filter(([, v]) => typeof v === 'string')
    ) as Record<string, string>
  } catch {
    return null
  }
}
