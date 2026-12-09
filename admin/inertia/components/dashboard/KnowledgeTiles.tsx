import { Link } from '@inertiajs/react'
import { IconBrain, IconFileText, IconUpload } from '@tabler/icons-react'
import type { StoredFileInfo } from '../../../types/rag'
import {
  FILE_STATUS_LABEL,
  fileStatus,
  recentUploads,
  type ActiveJobs,
  type FileStatus,
  type KnowledgeBaseSummary,
} from '~/lib/dashboard_summary'
import { formatBytes } from '~/lib/util'
import classNames from '~/lib/classNames'
import DashboardTile, { StatusDot, TileSkeleton, timeAgo } from './DashboardTile'

const STATUS_CHIP: Record<FileStatus, string> = {
  ready: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  processing: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  retrying: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  queued: 'bg-surface-secondary text-text-secondary',
  needs_approval: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  not_indexed: 'bg-surface-secondary text-text-muted',
  failed: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
}

export function FileStatusChip({ status, detail }: { status: FileStatus; detail?: string }) {
  const title =
    status === 'retrying'
      ? `Trying again automatically. Last error: ${detail ?? 'unknown'}`
      : status === 'needs_approval'
        ? 'Approve it on the Knowledge Base page to let the AI read it.'
        : undefined
  return (
    <span
      title={title}
      className={classNames(
        'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
        STATUS_CHIP[status]
      )}
    >
      {FILE_STATUS_LABEL[status]}
    </span>
  )
}

export function KnowledgeBaseTile({
  summary,
  loading,
  online,
}: {
  summary: KnowledgeBaseSummary | null
  loading: boolean
  /** Search database reachable; undefined while unknown. */
  online: boolean | undefined
}) {
  return (
    <DashboardTile title="Knowledge Base" icon={IconBrain} href="/knowledge-base" linkLabel="Manage">
      {loading || !summary ? (
        <TileSkeleton />
      ) : (
        <div className="space-y-4">
          {online === false && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
              The search database is offline. Open the Knowledge Base to start it.
            </p>
          )}
          <div>
            <p className="text-3xl font-semibold text-text-primary">{summary.searchable}</p>
            <p className="text-sm text-text-secondary">
              {summary.searchable === 1 ? 'source' : 'sources'} the AI can search
            </p>
          </div>
          <ul className="space-y-1.5 text-sm">
            {summary.processing > 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="ok" label="Processing" />
                {summary.processing} being processed
              </li>
            )}
            {summary.retrying > 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="warn" label="Retrying" />
                {summary.retrying} retrying after an error
              </li>
            )}
            {summary.needsApproval > 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="warn" label="Needs approval" />
                {summary.needsApproval} waiting for your approval
              </li>
            )}
            {summary.failed > 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="error" label="Failed" />
                {summary.failed} could not be processed
              </li>
            )}
            {summary.switchedOff > 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="unknown" label="Switched off" />
                {summary.switchedOff} switched off
              </li>
            )}
            {summary.processing + summary.retrying + summary.needsApproval + summary.failed === 0 && (
              <li className="flex items-center gap-2 text-text-secondary">
                <StatusDot health="ok" label="Up to date" />
                Everything is up to date
              </li>
            )}
          </ul>
        </div>
      )}
    </DashboardTile>
  )
}

export function RecentDocumentsTile({
  files,
  jobs,
  loading,
}: {
  files: StoredFileInfo[]
  jobs: ActiveJobs
  loading: boolean
}) {
  const recent = recentUploads(files)
  return (
    <DashboardTile title="Recent documents" icon={IconFileText} href="/documents" linkLabel="All documents">
      {loading ? (
        <TileSkeleton lines={4} />
      ) : recent.length === 0 ? (
        <div className="flex h-full flex-col items-start justify-center gap-3">
          <p className="text-sm text-text-secondary">
            No documents yet. Upload PDFs, Word files or scans and the AI can answer questions
            about them.
          </p>
          <Link
            href="/knowledge-base"
            className="inline-flex items-center gap-2 rounded-lg border border-border-default px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-surface-secondary"
          >
            <IconUpload className="size-4" />
            Upload documents
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {recent.map((f) => (
            <li key={f.source} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary" title={f.fileName}>
                  {f.fileName}
                </p>
                <p className="text-xs text-text-muted">
                  {[timeAgo(f.uploadedAt), f.size != null ? formatBytes(f.size, 1) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <FileStatusChip status={fileStatus(f, jobs)} detail={jobs.get(f.source)?.error} />
            </li>
          ))}
        </ul>
      )}
    </DashboardTile>
  )
}
