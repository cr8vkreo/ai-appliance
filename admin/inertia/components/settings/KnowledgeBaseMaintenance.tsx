import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import StyledButton from '~/components/StyledButton'
import StyledModal from '~/components/StyledModal'
import { useNotifications } from '~/context/NotificationContext'
import api from '~/lib/api'

/**
 * Whole-index rebuild actions for the knowledge base. They take hours on large
 * libraries and one of them is destructive, so they live in Settings → Advanced
 * rather than next to the everyday controls on the Knowledge Base page.
 */
export default function KnowledgeBaseMaintenance() {
  const queryClient = useQueryClient()
  const { addNotification } = useNotifications()
  const [bulkMode, setBulkMode] = useState<null | 'reembed' | 'reset'>(null)
  const [resetTyped, setResetTyped] = useState('')

  const { data: storedFiles = [] } = useQuery({
    queryKey: ['storedFiles'],
    queryFn: () => api.getStoredRAGFiles(),
    select: (data) => data || [],
  })
  const { data: health } = useQuery({
    queryKey: ['qdrantHealth'],
    queryFn: () => api.checkRAGHealth(),
  })
  const qdrantOffline = health ? !health.online : false

  const reembedMutation = useMutation({
    mutationFn: () => api.reembedAllRAG(),
    onSuccess: (data) => {
      addNotification({
        type: data?.success ? 'success' : 'error',
        message: data?.message || 'Re-embed completed.',
      })
      queryClient.invalidateQueries({ queryKey: ['storedFiles'] })
      queryClient.invalidateQueries({ queryKey: ['embed-jobs'] })
      setBulkMode(null)
      setResetTyped('')
    },
    onError: () => {
      addNotification({ type: 'error', message: 'Failed to re-embed knowledge base.' })
      setBulkMode(null)
    },
  })

  const resetMutation = useMutation({
    mutationFn: () => api.resetAndRebuildRAG(),
    onSuccess: (data) => {
      addNotification({
        type: data?.success ? 'success' : 'error',
        message: data?.message || 'Reset complete.',
      })
      queryClient.invalidateQueries({ queryKey: ['storedFiles'] })
      queryClient.invalidateQueries({ queryKey: ['embed-jobs'] })
      setBulkMode(null)
      setResetTyped('')
    },
    onError: () => {
      addNotification({ type: 'error', message: 'Failed to reset knowledge base.' })
      setBulkMode(null)
    },
  })

  const bulkBusy = reembedMutation.isPending || resetMutation.isPending

  return (
    <>
      <div className="flex flex-wrap gap-3">
                <StyledButton
                  variant="danger"
                  size="md"
                  icon="IconAlertTriangle"
                  onClick={() => {
                    setResetTyped('')
                    setBulkMode('reset')
                  }}
                  disabled={qdrantOffline || bulkBusy}
                  loading={resetMutation.isPending}
                  title="Drop the entire embeddings collection and re-embed everything from scratch. Permanently removes vectors for files no longer on disk. Destructive: requires typing RESET to confirm."
                >
                  Reset & Rebuild
                </StyledButton>
                <StyledButton
                  variant="secondary"
                  size="md"
                  icon="IconRefreshAlert"
                  onClick={() => setBulkMode('reembed')}
                  disabled={qdrantOffline || bulkBusy || storedFiles.length === 0}
                  loading={reembedMutation.isPending}
                  title="Re-embed every file on disk, replacing existing vectors file-by-file. Vectors for files no longer on disk are preserved. Use this if the chunker or embedding model has changed."
                >
                  Re-embed All
                </StyledButton>
      </div>

      {bulkMode === 'reembed' && (
        <StyledModal
          title="Re-embed All Documents?"
          open={true}
          confirmText={reembedMutation.isPending ? 'Re-embedding…' : 'Re-embed All'}
          cancelText="Cancel"
          confirmVariant="primary"
          confirmLoading={reembedMutation.isPending}
          onConfirm={() => reembedMutation.mutate()}
          onCancel={() => setBulkMode(null)}
        >
          <div className="text-text-primary text-sm space-y-3 text-left">
            <p>
              This will re-process every document currently in your knowledge base — about
              <strong>
                {' '}
                {storedFiles.length} file{storedFiles.length === 1 ? '' : 's'}
              </strong>
              . For each file, the appliance will delete the existing embeddings from Qdrant and queue a
              fresh embedding job using the current chunking and embedding model.
            </p>
            <div className="rounded border border-border-subtle bg-surface-secondary p-3">
              <p className="font-semibold mb-1">What this is for</p>
              <p className="text-text-secondary">
                Use this when the embedding model or chunking logic has changed, or when you suspect
                stored vectors are stale. Files on disk are <em>not</em> deleted, and any orphan
                points whose source file is no longer present will be preserved untouched (see
                <em> Reset &amp; Rebuild </em>if you want a fully clean slate).
              </p>
            </div>
            <div className="rounded border border-amber-300 bg-amber-50 dark:bg-amber-950 dark:border-amber-800 p-3 text-amber-900 dark:text-amber-200">
              <p className="font-semibold mb-1">Heads up</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  Embedding {storedFiles.length} file{storedFiles.length === 1 ? '' : 's'} may take
                  a long time, especially for large PDFs or ZIM archives.
                </li>
                <li>
                  On systems without GPU acceleration, expect sustained high CPU usage for the
                  duration.
                </li>
                <li>
                  Knowledge Base search results may be incomplete until every file finishes
                  re-embedding.
                </li>
                <li>
                  If embed jobs are already in progress, this action will be refused — wait for the
                  queue to drain first.
                </li>
              </ul>
            </div>
          </div>
        </StyledModal>
      )}

      {bulkMode === 'reset' && (
        <StyledModal
          title="Reset & Rebuild Knowledge Base?"
          open={true}
          confirmText={resetMutation.isPending ? 'Resetting…' : 'Wipe & Rebuild'}
          cancelText="Cancel"
          confirmVariant="danger"
          confirmLoading={resetMutation.isPending}
          onConfirm={() => {
            if (resetTyped === 'RESET') resetMutation.mutate()
          }}
          onCancel={() => {
            setBulkMode(null)
            setResetTyped('')
          }}
        >
          <div className="text-text-primary text-sm space-y-3 text-left">
            <p>
              This will <strong>permanently delete every point</strong> in the
              <code> nomad_knowledge_base </code>Qdrant collection and rebuild from the
              <strong>
                {' '}
                {storedFiles.length} file{storedFiles.length === 1 ? '' : 's'}
              </strong>{' '}
              currently on disk. The collection is dropped, recreated, and every file is re-queued
              for embedding.
            </p>
            <div className="rounded border border-border-subtle bg-surface-secondary p-3">
              <p className="font-semibold mb-1">How this differs from Re-embed All</p>
              <ul className="list-disc pl-5 space-y-1 text-text-secondary">
                <li>
                  <strong>Re-embed All</strong> replaces vectors file-by-file. Any orphan points
                  (vectors whose source file was deleted from disk at some point) are preserved.
                </li>
                <li>
                  <strong>Reset &amp; Rebuild</strong> drops the entire collection. Orphan points
                  are <strong>gone forever</strong>. Only files currently on disk will exist in
                  Qdrant afterwards.
                </li>
              </ul>
            </div>
            <div className="rounded border border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800 p-3 text-red-900 dark:text-red-200">
              <p className="font-semibold mb-1">This action is destructive and cannot be undone</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  Knowledge Base search will be empty until embedding finishes (potentially hours on
                  CPU-only systems).
                </li>
                <li>
                  For a few seconds during the reset, the Qdrant collection does not exist — any
                  chat-with-RAG queries in that window may return a "collection not found" error.
                  Avoid using chat until the rebuild has begun.
                </li>
                <li>
                  If embed jobs are already in progress, this action will be refused — wait for the
                  queue to drain first.
                </li>
              </ul>
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">
                Type <code>RESET</code> to confirm:
              </label>
              <input
                type="text"
                value={resetTyped}
                onChange={(e) => setResetTyped(e.target.value)}
                placeholder="RESET"
                autoFocus
                className="w-full rounded border border-border-subtle bg-surface-primary px-3 py-2 text-text-primary focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {resetTyped.length > 0 && resetTyped !== 'RESET' && (
                <p className="text-xs text-red-600 mt-1">
                  Type RESET exactly (uppercase, no spaces) to enable the confirm button.
                </p>
              )}
            </div>
          </div>
        </StyledModal>
      )}

    </>
  )
}
