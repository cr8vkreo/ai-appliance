import { useState } from 'react'
import { router } from '@inertiajs/react'
import { IconExternalLink, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react'
import type { ServiceSlim } from '../../../types/services'
import DynamicIcon, { type DynamicIconName } from '~/components/DynamicIcon'
import LinkTileModal from '~/components/LinkTileModal'
import Alert from '~/components/Alert'
import api from '~/lib/api'
import { getServiceLink } from '~/lib/navigation'
import classNames from '~/lib/classNames'
import { linkTileColor } from '../../../constants/link_tile_colors'

/**
 * User-added links to other things on the network (a NAS, a printer page...).
 * The appliance does not manage these; the dashed outline and external-link
 * marker say so.
 */
export default function ShortcutsSection({ tiles }: { tiles: ServiceSlim[] }) {
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ServiceSlim | null>(null)
  // Removing is not undoable, so the trash icon arms a confirm first.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => router.reload({ only: ['system'] })

  const remove = async (serviceName: string) => {
    const result = await api.deleteLinkTile(serviceName)
    setPendingDelete(null)
    if (!result?.success) {
      setError('Failed to remove this shortcut.')
      return
    }
    refresh()
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-text-primary">Shortcuts</h2>
        <button
          type="button"
          onClick={() => {
            setEditing(null)
            setModalOpen(true)
          }}
          className="inline-flex items-center gap-1 text-sm font-medium text-desert-green hover:text-desert-green-dark"
        >
          <IconPlus className="size-4" />
          Add shortcut
        </button>
      </div>

      {tiles.length === 0 ? (
        <p className="text-sm text-text-muted">
          Add links to other tools on your network, such as a file server or printer page.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((tile) => {
            const color = linkTileColor(tile.link_color)
            const confirming = pendingDelete === tile.service_name
            return (
              <div
                key={tile.service_name}
                className={classNames(
                  'group relative rounded-xl border-2 border-dashed',
                  color.border,
                  color.bg
                )}
              >
                <a
                  href={getServiceLink('', tile.custom_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 pr-16"
                  title="A shortcut you added. The appliance does not manage this."
                >
                  <DynamicIcon
                    icon={(tile.icon || 'IconWorld') as DynamicIconName}
                    className="!size-6 shrink-0 text-text-secondary"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-text-primary">
                      {tile.friendly_name || tile.service_name}
                    </span>
                    {tile.description && (
                      <span className="block truncate text-xs text-text-muted">
                        {tile.description}
                      </span>
                    )}
                  </span>
                  <IconExternalLink className={classNames('size-4 shrink-0', color.marker)} />
                </a>
                <div
                  className={classNames(
                    'absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1',
                    confirming
                      ? undefined
                      : 'opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100'
                  )}
                >
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => remove(tile.service_name)}
                        className="rounded bg-desert-red px-2 py-1 text-xs font-medium text-white hover:brightness-110"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(null)}
                        className="rounded border border-border-default bg-surface-primary px-2 py-1 text-xs text-text-secondary hover:bg-surface-secondary"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(tile)
                          setModalOpen(true)
                        }}
                        aria-label="Edit this shortcut"
                        className="rounded p-1 text-text-muted hover:bg-surface-secondary hover:text-text-primary"
                      >
                        <IconPencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete(tile.service_name)}
                        aria-label="Remove this shortcut"
                        className="rounded p-1 text-text-muted hover:bg-surface-secondary hover:text-desert-red"
                      >
                        <IconTrash size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {error && <Alert title={error} type="error" variant="solid" className="mt-3 w-full" />}

      <LinkTileModal
        open={modalOpen}
        tile={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false)
          refresh()
        }}
        showError={(msg) => setError(msg)}
      />
    </section>
  )
}
