import { Head, router } from '@inertiajs/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { IconAlertTriangle, IconCircleCheck, IconInfoCircle } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import StyledButton from '~/components/StyledButton'
import StyledModal from '~/components/StyledModal'
import { AssistantIcon } from '~/components/assistants/AssistantIcon'
import api from '~/lib/api'
import classNames from '~/lib/classNames'
import type { AssistantImportPreview, AssistantSummary } from '../../../types/assistant'

function searchLabel(a: AssistantSummary): string {
  if (a.searchMode === 'all') return 'Searches all documents'
  if (a.searchMode === 'none') return 'Does not search documents'
  const c = a.scopeCollections.length
  const f = a.scopeSources.length
  const parts = [
    c > 0 ? `${c} collection${c === 1 ? '' : 's'}` : null,
    f > 0 ? `${f} file${f === 1 ? '' : 's'}` : null,
  ].filter(Boolean)
  return `Searches only ${parts.join(' and ')}`
}

export default function AssistantsIndex() {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['assistants'], queryFn: () => api.listAssistants() })
  const assistants = data?.assistants ?? []
  const templates = data?.templates ?? []
  const [selected, setSelected] = useState<number[]>([])
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<AssistantImportPreview | null>(null)
  const [importChoice, setImportChoice] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  async function exportSelected(ids: number[]) {
    setBusy(true)
    const error = await api.exportAssistants(ids)
    setBusy(false)
    setNotice(
      error
        ? { tone: 'error', text: error }
        : { tone: 'ok', text: `Exported ${ids.length} assistant${ids.length === 1 ? '' : 's'}, with the documents they use. Import the file on another appliance from this page.` }
    )
  }

  async function chooseImportFile(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setNotice(null)
    const res = await api.previewAssistantImport(file)
    setBusy(false)
    if (fileInput.current) fileInput.current.value = ''
    if (!res.ok) return setNotice({ tone: 'error', text: res.message })
    if (res.preview.errors.length > 0) return setNotice({ tone: 'error', text: res.preview.errors.join(' ') })
    setImportFile(file)
    setPreview(res.preview)
    setImportChoice(
      res.preview.assistants
        .filter((a) => !a.issues.some((i) => i.message.startsWith('Skipped')))
        .map((a) => a.index)
    )
  }

  async function confirmImport() {
    if (!importFile || !preview) return
    setBusy(true)
    const res = await api.applyAssistantImport(importFile, importChoice)
    setBusy(false)
    setPreview(null)
    setImportFile(null)
    if (!res.ok) return setNotice({ tone: 'error', text: res.message })
    await queryClient.invalidateQueries({ queryKey: ['assistants'] })
    setNotice({
      tone: 'ok',
      text: `Imported ${res.created.map((a) => `"${a.name}"`).join(', ')}. Any documents that came with them are being added to the Knowledge Base now.`,
    })
  }

  async function archive(a: AssistantSummary) {
    if (!window.confirm(`Delete "${a.name}"? Its past chats stay available and keep working.`)) return
    if (await api.archiveAssistant(a.id)) {
      setSelected((s) => s.filter((id) => id !== a.id))
      await queryClient.invalidateQueries({ queryKey: ['assistants'] })
    }
  }

  return (
    <AppLayout quickChat={false}>
      <Head title="Assistants" />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Assistants"
          description="Saved chat setups for recurring jobs: each has its own instructions, pinned documents and search limits. A normal New chat still searches everything."
          actions={
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                className="hidden"
                aria-label="Assistants file to import"
                onChange={(e) => chooseImportFile(e.target.files?.[0])}
              />
              <StyledButton variant="outline" size="sm" icon="IconUpload" disabled={busy} onClick={() => fileInput.current?.click()}>
                Import
              </StyledButton>
              <StyledButton
                variant="outline"
                size="sm"
                icon="IconDownload"
                disabled={busy || selected.length === 0}
                onClick={() => exportSelected(selected)}
              >
                Export{selected.length ? ` (${selected.length})` : ''}
              </StyledButton>
              <StyledButton size="sm" icon="IconPlus" onClick={() => router.visit('/assistants/new')}>
                Create assistant
              </StyledButton>
            </>
          }
        />

        {notice && (
          <div
            role="status"
            className={classNames(
              'mb-6 flex items-start gap-2 rounded-lg border p-3 text-sm',
              notice.tone === 'ok'
                ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/50 dark:text-green-200'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
            )}
          >
            {notice.tone === 'ok' ? <IconCircleCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {isLoading ? (
          <p className="text-sm text-text-muted">Loading…</p>
        ) : assistants.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-default p-8 text-center">
            <p className="text-sm text-text-secondary">No assistants yet. Start from one of these:</p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="Your assistants">
            {assistants.map((a) => (
              <li key={a.id} className="flex flex-col rounded-xl border border-border-subtle bg-surface-primary p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${a.name} for export`}
                    checked={selected.includes(a.id)}
                    onChange={() =>
                      setSelected((s) => (s.includes(a.id) ? s.filter((x) => x !== a.id) : [...s, a.id]))
                    }
                    className="mt-2 h-4 w-4 rounded border-border-default accent-desert-green"
                  />
                  <AssistantIcon icon={a.icon} size="lg" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold text-text-primary">{a.name}</h2>
                    {a.description && <p className="mt-0.5 line-clamp-2 text-sm text-text-secondary">{a.description}</p>}
                    <p className="mt-1.5 text-xs text-text-muted">
                      {searchLabel(a)}
                      {a.pins.length > 0 && ` · ${a.pins.length} pinned document${a.pins.length === 1 ? '' : 's'}`}
                      {a.model && ` · ${a.model}`}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 pl-7">
                  <StyledButton size="sm" icon="IconMessage" onClick={() => router.visit(`/chat?assistant=${a.id}`)}>
                    Chat
                  </StyledButton>
                  <StyledButton size="sm" variant="outline" icon="IconPencil" onClick={() => router.visit(`/assistants/${a.id}/edit`)}>
                    Edit
                  </StyledButton>
                  <StyledButton size="sm" variant="outline" icon="IconDownload" disabled={busy} onClick={() => exportSelected([a.id])}>
                    Export
                  </StyledButton>
                  <StyledButton size="sm" variant="ghost" icon="IconTrash" onClick={() => archive(a)}>
                    Delete
                  </StyledButton>
                </div>
              </li>
            ))}
          </ul>
        )}

        <section className="mt-10" aria-labelledby="templates">
          <h2 id="templates" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">
            Starter templates
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {templates.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => router.visit(`/assistants/new?template=${t.key}`)}
                className="flex flex-col items-start gap-2 rounded-xl border border-border-default bg-surface-primary p-4 text-left transition hover:border-desert-green/60"
              >
                <AssistantIcon icon={t.icon} />
                <span className="text-sm font-semibold text-text-primary">{t.name}</span>
                <span className="text-xs text-text-secondary">{t.description}</span>
                <span className="text-xs font-medium text-desert-green">Use this template →</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {preview && (
        <StyledModal
          title="Import assistants"
          open={true}
          onCancel={() => {
            setPreview(null)
            setImportFile(null)
          }}
          onConfirm={confirmImport}
          confirmText={`Import ${importChoice.length} assistant${importChoice.length === 1 ? '' : 's'}`}
          cancelText="Cancel"
          confirmVariant="primary"
          confirmDisabled={importChoice.length === 0 || busy}
        >
          <p className="mb-4 text-sm text-text-secondary">This is what will be created. Nothing changes until you click Import.</p>
          <ul className="space-y-3" aria-label="Assistants in the file">
            {preview.assistants.map((a) => {
              const skipped = a.issues.some((i) => i.message.startsWith('Skipped'))
              return (
                <li key={a.index} className="rounded-lg border border-border-default p-3">
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      disabled={skipped}
                      checked={importChoice.includes(a.index)}
                      onChange={() =>
                        setImportChoice((c) => (c.includes(a.index) ? c.filter((x) => x !== a.index) : [...c, a.index]))
                      }
                      className="mt-1.5 h-4 w-4 rounded border-border-default accent-desert-green"
                      aria-label={`Import ${a.createAs}`}
                    />
                    <AssistantIcon icon={a.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-text-primary">{a.createAs}</span>
                      <span className="block text-xs text-text-muted">
                        Searches: {a.searchSummary}
                        {a.pins.length > 0 && ` · pinned: ${a.pins.map((p) => p.fileName).join(', ')}`}
                      </span>
                    </span>
                  </label>
                  {a.issues.length > 0 && (
                    <ul className="mt-2 space-y-1 pl-7">
                      {a.issues.map((i, n) => (
                        <li
                          key={n}
                          className={classNames(
                            'flex gap-1.5 text-xs',
                            i.level === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-text-secondary'
                          )}
                        >
                          {i.level === 'warn' ? (
                            <IconAlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <IconInfoCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{i.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </StyledModal>
      )}
    </AppLayout>
  )
}
