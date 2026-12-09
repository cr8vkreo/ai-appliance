import { useMemo, useState } from 'react'
import { Head, Link } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import { IconDownload, IconFileText, IconSearch, IconUpload } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import { FileStatusChip } from '~/components/dashboard/KnowledgeTiles'
import { timeAgo } from '~/components/dashboard/DashboardTile'
import useEmbedJobs from '~/hooks/useEmbedJobs'
import useServiceInstalledStatus from '~/hooks/useServiceInstalledStatus'
import { activeJobsByPath, fileStatus, recentUploads } from '~/lib/dashboard_summary'
import { formatBytes } from '~/lib/util'
import api from '~/lib/api'
import { SERVICE_NAMES } from '../../constants/service_names'

/**
 * The user's own uploaded documents. Uploading, deleting and collections are
 * managed on the Knowledge Base page; this is the readable list.
 */
export default function Documents() {
  const aiAssistant = useServiceInstalledStatus(SERVICE_NAMES.OLLAMA)
  const enabled = Boolean(aiAssistant.isInstalled)
  const [search, setSearch] = useState('')

  const { data: storedFiles = [], isLoading } = useQuery({
    queryKey: ['storedFiles'],
    queryFn: () => api.getStoredRAGFiles(),
    select: (data) => data || [],
    enabled,
  })
  const { data: embedJobs = [] } = useEmbedJobs({ enabled })
  const activeJobs = useMemo(() => activeJobsByPath(embedJobs), [embedJobs])

  const documents = useMemo(() => {
    const all = recentUploads(storedFiles, Number.MAX_SAFE_INTEGER)
    const q = search.trim().toLowerCase()
    return q
      ? all.filter(
          (f) => f.fileName.toLowerCase().includes(q) || f.collection?.toLowerCase().includes(q)
        )
      : all
  }, [storedFiles, search])
  const total = storedFiles.filter((f) => f.isUserUpload).length

  const uploadButton = (
    <Link
      href="/knowledge-base"
      className="inline-flex items-center gap-2 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
    >
      <IconUpload className="size-4" />
      Upload documents
    </Link>
  )

  return (
    <AppLayout>
      <Head title="Documents" />
      <div className="mx-auto max-w-6xl px-6 py-8">
        <PageHeader
          title="Documents"
          description="Files you have uploaded for the AI Assistant to read. PDFs, scanned documents, Word files and text are supported."
          actions={enabled ? uploadButton : undefined}
        />

        {!aiAssistant.loading && !enabled ? (
          <div className="rounded-xl border border-border-subtle bg-surface-primary p-6 text-sm text-text-secondary">
            Documents are read by the AI Assistant, which is not set up yet.{' '}
            <Link href="/setup" className="font-medium text-desert-green hover:underline">
              Set it up
            </Link>{' '}
            to start uploading.
          </div>
        ) : isLoading ? (
          <p className="text-sm text-text-muted">Loading documents…</p>
        ) : total === 0 ? (
          <div className="flex flex-col items-center rounded-xl border-2 border-dashed border-border-default px-6 py-14 text-center">
            <IconFileText className="mb-3 size-10 text-text-muted" stroke={1.5} />
            <h2 className="font-semibold text-text-primary">No documents yet</h2>
            <p className="mb-5 mt-1 max-w-md text-sm text-text-secondary">
              Upload manuals, policies, contracts or reports and ask the AI Assistant questions
              about them. Everything stays on this device.
            </p>
            {uploadButton}
          </div>
        ) : (
          <>
            <div className="relative mb-4 max-w-sm">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search documents"
                aria-label="Search documents"
                className="w-full rounded-lg border border-border-default bg-surface-primary py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-desert-green"
              />
            </div>
            <div className="overflow-x-auto rounded-xl border border-border-subtle bg-surface-primary shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border-subtle bg-surface-secondary text-xs uppercase tracking-wide text-text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Collection</th>
                    <th className="px-4 py-3 font-medium">Size</th>
                    <th className="px-4 py-3 font-medium">Added</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {documents.map((f) => (
                    <tr key={f.source} className="hover:bg-surface-secondary/60">
                      <td className="max-w-xs truncate px-4 py-3 font-medium text-text-primary" title={f.fileName}>
                        {f.fileName}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">{f.collection ?? '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-text-secondary">
                        {f.size != null ? formatBytes(f.size, 1) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-text-secondary">
                        {timeAgo(f.uploadedAt) || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <FileStatusChip status={fileStatus(f, activeJobs)} detail={activeJobs.get(f.source)?.error} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <a
                          href={`/api/rag/files/download?source=${encodeURIComponent(f.source)}`}
                          className="inline-flex items-center gap-1 text-sm font-medium text-desert-green hover:text-desert-green-dark"
                          aria-label={`Download ${f.fileName}`}
                        >
                          <IconDownload className="size-4" />
                          Download
                        </a>
                      </td>
                    </tr>
                  ))}
                  {documents.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-text-muted">
                        No documents match “{search}”.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-text-muted">
              {total} {total === 1 ? 'document' : 'documents'}. To delete a document or change its
              collection, use the{' '}
              <Link href="/knowledge-base" className="text-desert-green hover:underline">
                Knowledge Base
              </Link>
              .
            </p>
          </>
        )}
      </div>
    </AppLayout>
  )
}
