import { useMemo, useState } from 'react'
import { IconFolder, IconFileText, IconSearch } from '@tabler/icons-react'
import classNames from '~/lib/classNames'
import type { StoredFileInfo } from '../../../types/rag'

export type PickerFile = Pick<StoredFileInfo, 'source' | 'fileName' | 'collection' | 'active' | 'state'>

/** "policy.txt-5e94a5553431.txt" → "policy.txt" (upload suffix removed). */
export function displayName(fileName: string): string {
  return fileName.replace(/^(.*\.[A-Za-z0-9]{1,8})-[0-9a-f]{12}\.[A-Za-z0-9]{1,8}$/, '$1')
}

const UNCATEGORIZED = '__uncategorized__'

/**
 * A searchable list of Knowledge Base documents, grouped by collection.
 *
 * - mode "files": pick individual documents (pinned guidelines).
 * - mode "scope": pick whole collections and/or individual documents (what an
 *   assistant may search). A collection choice is live: documents added to it
 *   later are included, which the list says plainly.
 */
export default function DocumentPicker({
  files,
  mode,
  selectedSources,
  onToggleSource,
  selectedCollections = [],
  onToggleCollection,
  emptyText = 'No documents in the Knowledge Base yet.',
  idPrefix,
}: {
  files: PickerFile[]
  mode: 'files' | 'scope'
  selectedSources: string[]
  onToggleSource: (source: string) => void
  selectedCollections?: string[]
  onToggleCollection?: (collection: string) => void
  emptyText?: string
  idPrefix: string
}) {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const map = new Map<string, PickerFile[]>()
    for (const f of files) {
      const key = f.collection ?? UNCATEGORIZED
      const matches =
        !q || displayName(f.fileName).toLowerCase().includes(q) || (f.collection ?? '').toLowerCase().includes(q)
      if (!matches) continue
      map.set(key, [...(map.get(key) ?? []), f])
    }
    return [...map.entries()].sort(([a], [b]) =>
      a === UNCATEGORIZED ? 1 : b === UNCATEGORIZED ? -1 : a.localeCompare(b)
    )
  }, [files, query])

  if (files.length === 0) {
    return <p className="rounded-lg border border-dashed border-border-default p-4 text-sm text-text-muted">{emptyText}</p>
  }

  return (
    <div className="rounded-lg border border-border-default bg-surface-primary">
      <div className="flex items-center gap-2 border-b border-border-subtle px-3 py-2">
        <IconSearch className="h-4 w-4 text-text-muted" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a document or collection"
          aria-label="Find a document or collection"
          className="w-full bg-transparent text-sm text-text-primary placeholder:text-text-muted focus:outline-none"
        />
      </div>
      <div className="max-h-72 overflow-y-auto p-2">
        {groups.length === 0 && <p className="p-2 text-sm text-text-muted">Nothing matches “{query}”.</p>}
        {groups.map(([collection, list]) => {
          const isUncategorized = collection === UNCATEGORIZED
          const collectionChosen = !isUncategorized && selectedCollections.includes(collection)
          return (
            <div key={collection} className="mb-2 last:mb-0">
              <div className="flex items-center gap-2 px-2 py-1.5">
                {mode === 'scope' && !isUncategorized && onToggleCollection ? (
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-text-primary">
                    <input
                      id={`${idPrefix}-col-${collection}`}
                      type="checkbox"
                      checked={collectionChosen}
                      onChange={() => onToggleCollection(collection)}
                      className="h-4 w-4 rounded border-border-default accent-desert-green"
                    />
                    <IconFolder className="h-4 w-4 text-text-muted" aria-hidden="true" />
                    {collection}
                    <span className="font-normal text-text-muted">
                      · whole collection ({list.length} file{list.length === 1 ? '' : 's'}
                      {collectionChosen ? ', plus any added later' : ''})
                    </span>
                  </label>
                ) : (
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
                    <IconFolder className="h-4 w-4" aria-hidden="true" />
                    {isUncategorized ? 'Not in a collection' : collection}
                  </span>
                )}
              </div>
              <ul className="space-y-0.5 pl-2">
                {list.map((f) => {
                  const checked = collectionChosen || selectedSources.includes(f.source)
                  return (
                    <li key={f.source}>
                      <label
                        className={classNames(
                          'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                          collectionChosen ? 'cursor-default opacity-70' : 'cursor-pointer hover:bg-surface-secondary'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={collectionChosen}
                          onChange={() => onToggleSource(f.source)}
                          className="h-4 w-4 rounded border-border-default accent-desert-green"
                          aria-label={displayName(f.fileName)}
                        />
                        <IconFileText className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                        <span className="truncate text-text-primary">{displayName(f.fileName)}</span>
                        {!f.active && (
                          <span className="shrink-0 rounded bg-surface-secondary px-1.5 text-xs text-text-muted">
                            switched off
                          </span>
                        )}
                        {f.state && f.state !== 'indexed' && (
                          <span className="shrink-0 rounded bg-surface-secondary px-1.5 text-xs text-text-muted">
                            {f.state === 'failed'
                              ? 'could not be read'
                              : f.state === 'browse_only'
                                ? 'not searchable'
                                : 'still being read'}
                          </span>
                        )}
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}
