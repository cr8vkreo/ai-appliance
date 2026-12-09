import { useRef, useState } from 'react'
import { router } from '@inertiajs/react'
import { IconUpload, IconX } from '@tabler/icons-react'
import api from '~/lib/api'
import { formatBytes } from '~/lib/util'

/**
 * Add tutorials: pick files and a category (a folder under storage/tutorials).
 * Uploads stream to disk, so long training videos are fine.
 */
export default function TutorialUploadPanel({
  categories,
  acceptedExtensions,
  onClose,
}: {
  categories: string[]
  acceptedExtensions: string[]
  onClose: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [category, setCategory] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: string | null; errors: string[] } | null>(null)

  const uploading = progress !== null
  const accept = acceptedExtensions.map((e) => `.${e}`).join(',')

  const upload = async () => {
    if (files.length === 0) return
    setResult(null)
    setProgress(0)
    const res = await api.uploadTutorials(files, category.trim() || null, setProgress)
    setProgress(null)
    setResult({
      ok: res.saved.length > 0 ? res.message : null,
      errors: res.failed.length > 0 ? res.failed.map((f) => `${f.file}: ${f.message}`) : res.saved.length === 0 ? [res.message] : [],
    })
    if (res.saved.length > 0) {
      setFiles([])
      if (inputRef.current) inputRef.current.value = ''
      router.reload({ only: ['tutorials'] })
    }
  }

  return (
    <section className="mb-8 rounded-xl border border-border-subtle bg-surface-primary p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold text-text-primary">Add tutorials</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Markdown guides, PDFs, MP4 or WebM videos and pictures. Start a file name with a
            number (for example “01 Welcome.md”) to set the order within a category.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg p-1.5 text-text-muted hover:bg-surface-secondary"
        >
          <IconX className="size-5" />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_16rem]">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-text-primary">Files</span>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={accept}
            disabled={uploading}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="block w-full rounded-lg border border-border-default bg-surface-secondary text-sm text-text-secondary file:mr-3 file:rounded-l-lg file:border-0 file:bg-desert-green file:px-3 file:py-2 file:text-white"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-text-primary">Category</span>
          <input
            type="text"
            list="tutorial-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="General"
            disabled={uploading}
            maxLength={60}
            className="w-full rounded-lg border border-border-default bg-surface-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-desert-green"
          />
          <datalist id="tutorial-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
      </div>

      {files.length > 0 && (
        <p className="mt-3 text-xs text-text-muted">
          {files.length} file{files.length === 1 ? '' : 's'} selected (
          {formatBytes(files.reduce((s, f) => s + f.size, 0), 1)})
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={upload}
          disabled={files.length === 0 || uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          <IconUpload className="size-4" />
          {uploading ? `Uploading… ${progress}%` : 'Upload'}
        </button>
        {uploading && (
          <div className="h-2 w-48 overflow-hidden rounded-full bg-surface-secondary" aria-hidden="true">
            <div className="h-full bg-desert-green transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {result?.ok && <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400">{result.ok}</p>}
      {result && result.errors.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-red-700 dark:text-red-400">
          {result.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
