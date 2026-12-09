import type { EmbedJobWithProgress, StoredFileInfo } from '../../types/rag.js'

/**
 * Plain-language status of one knowledge base file, as the Dashboard and the
 * Documents page show it. "processing" wins over the stored state because a
 * file being indexed still reads `pending_decision` until its last batch lands.
 */
export type FileStatus = 'ready' | 'processing' | 'waiting' | 'not_indexed' | 'failed'

export function fileStatus(
  file: Pick<StoredFileInfo, 'source' | 'state'>,
  processingPaths: ReadonlySet<string>
): FileStatus {
  if (processingPaths.has(file.source)) return 'processing'
  switch (file.state) {
    case 'indexed':
      return 'ready'
    case 'failed':
    case 'stalled':
      return 'failed'
    case 'browse_only':
      return 'not_indexed'
    // pending_decision, or no state row yet (queued but not started).
    default:
      return 'waiting'
  }
}

export const FILE_STATUS_LABEL: Record<FileStatus, string> = {
  ready: 'Ready',
  processing: 'Processing',
  waiting: 'Waiting',
  not_indexed: 'Not indexed',
  failed: 'Failed',
}

export type KnowledgeBaseSummary = {
  /** Files the AI can search right now (indexed and switched on). */
  searchable: number
  processing: number
  /** Indexed for the AI but switched off by the user. */
  switchedOff: number
  waiting: number
  failed: number
  /** User-uploaded documents only (not guides or library content). */
  documents: number
}

export function summarizeKnowledgeBase(
  files: StoredFileInfo[],
  activeJobs: Pick<EmbedJobWithProgress, 'filePath'>[]
): KnowledgeBaseSummary {
  const processingPaths = new Set(activeJobs.map((j) => j.filePath))
  const summary: KnowledgeBaseSummary = {
    searchable: 0,
    processing: 0,
    switchedOff: 0,
    waiting: 0,
    failed: 0,
    documents: 0,
  }
  for (const file of files) {
    if (file.isUserUpload) summary.documents++
    const status = fileStatus(file, processingPaths)
    if (status === 'ready') {
      if (file.active) summary.searchable++
      else summary.switchedOff++
    } else if (status === 'processing') summary.processing++
    else if (status === 'waiting') summary.waiting++
    else if (status === 'failed') summary.failed++
  }
  // A job can be running for a file whose state row is not listed yet.
  const listed = new Set(files.map((f) => f.source))
  for (const path of processingPaths) if (!listed.has(path)) summary.processing++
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
