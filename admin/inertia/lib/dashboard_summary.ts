import type { EmbedJobWithProgress, StoredFileInfo } from '../../types/rag.js'

/**
 * Plain-language status of one knowledge base file, as the Dashboard and the
 * Documents page show it. A running job wins over the stored state because a
 * file being indexed still reads `pending_decision` until its last batch lands.
 */
export type FileStatus =
  | 'ready'
  | 'processing'
  | 'retrying'
  | 'queued'
  | 'needs_approval'
  | 'not_indexed'
  | 'failed'

/** Active embed jobs by file path, with the error of a job that is retrying. */
export type ActiveJobs = ReadonlyMap<string, { error?: string }>

export function activeJobsByPath(
  jobs: ReadonlyArray<Pick<EmbedJobWithProgress, 'filePath' | 'error'>>
): ActiveJobs {
  return new Map(jobs.map((j) => [j.filePath, { error: j.error }]))
}

export function fileStatus(
  file: Pick<StoredFileInfo, 'source' | 'state'>,
  jobs: ActiveJobs
): FileStatus {
  const job = jobs.get(file.source)
  if (job) return job.error ? 'retrying' : 'processing'
  switch (file.state) {
    case 'indexed':
      return 'ready'
    case 'failed':
    case 'stalled':
      return 'failed'
    case 'browse_only':
      return 'not_indexed'
    case 'pending_decision':
      // Library content under the "ask me first" policy.
      return 'needs_approval'
    default:
      // No state row yet: queued but not started.
      return 'queued'
  }
}

export const FILE_STATUS_LABEL: Record<FileStatus, string> = {
  ready: 'Ready',
  processing: 'Processing',
  retrying: 'Retrying',
  queued: 'Queued',
  needs_approval: 'Needs approval',
  not_indexed: 'Not indexed',
  failed: 'Failed',
}

export type KnowledgeBaseSummary = {
  /** Files the AI can search right now (indexed and switched on). */
  searchable: number
  /** Running or queued. */
  processing: number
  /** Running into errors and trying again (for example, the AI engine is not ready). */
  retrying: number
  /** Indexed for the AI but switched off by the user. */
  switchedOff: number
  /** Library content waiting for the owner's go-ahead. */
  needsApproval: number
  failed: number
  /** User-uploaded documents only (not guides or library content). */
  documents: number
}

export function summarizeKnowledgeBase(
  files: StoredFileInfo[],
  activeJobs: ReadonlyArray<Pick<EmbedJobWithProgress, 'filePath' | 'error'>>
): KnowledgeBaseSummary {
  const jobs = activeJobsByPath(activeJobs)
  const summary: KnowledgeBaseSummary = {
    searchable: 0,
    processing: 0,
    retrying: 0,
    switchedOff: 0,
    needsApproval: 0,
    failed: 0,
    documents: 0,
  }
  for (const file of files) {
    if (file.isUserUpload) summary.documents++
    const status = fileStatus(file, jobs)
    if (status === 'ready') {
      if (file.active) summary.searchable++
      else summary.switchedOff++
    } else if (status === 'processing' || status === 'queued') summary.processing++
    else if (status === 'retrying') summary.retrying++
    else if (status === 'needs_approval') summary.needsApproval++
    else if (status === 'failed') summary.failed++
  }
  // A job can be running for a file whose state row is not listed yet.
  const listed = new Set(files.map((f) => f.source))
  for (const [path, job] of jobs) {
    if (!listed.has(path)) {
      if (job.error) summary.retrying++
      else summary.processing++
    }
  }
  return summary
}

/** The user's own uploads, newest first. Files with no date sort last. */
export function recentUploads(files: StoredFileInfo[], limit = 5): StoredFileInfo[] {
  return files
    .filter((f) => f.isUserUpload)
    .sort((a, b) => (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? ''))
    .slice(0, limit)
}

/** Percentage 0-100, rounded; null when the total is unknown. */
export function percent(used: number | null | undefined, total: number | null | undefined) {
  if (!total || total <= 0 || used == null) return null
  return Math.min(100, Math.max(0, Math.round((used / total) * 100)))
}
