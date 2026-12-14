import { parameterBillions, STRICT_RECOMMENDED_MIN_BILLIONS } from '../../../app/utils/chat_models'
import { Head, router } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconAlertTriangle, IconCheck, IconLoader2, IconX } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import StyledButton from '~/components/StyledButton'
import DynamicIcon, { DynamicIconName } from '~/components/DynamicIcon'
import { AssistantIcon } from '~/components/assistants/AssistantIcon'
import RoomLeftBar from '~/components/assistants/RoomLeftBar'
import DocumentPicker, { displayName } from '~/components/assistants/DocumentPicker'
import api from '~/lib/api'
import classNames from '~/lib/classNames'
import { useSystemSetting } from '~/hooks/useSystemSetting'
import { ASSISTANT_ICONS, DEFAULT_ASSISTANT_ICON } from '../../../constants/assistant_icons'
import { ASSISTANT_TEMPLATES, type AssistantTemplate } from '../../../constants/assistant_templates'
import type {
  AssistantSearchMode,
  AssistantSummary,
  AssistantWarning,
  PinnedBudget,
} from '../../../types/assistant'

type Props = { assistant: AssistantSummary | null; template: AssistantTemplate | null }

type PinRow = { source: string; fileName: string; charCount: number | null; reading: boolean }

const SEARCH_MODES: Array<{ value: AssistantSearchMode; title: string; text: string }> = [
  { value: 'all', title: 'All documents', text: 'Searches the whole Knowledge Base, like a normal chat.' },
  {
    value: 'scoped',
    title: 'Only these collections or files',
    text: 'Never uses anything outside what you choose below.',
  },
  { value: 'none', title: 'None', text: 'No searching: it uses only its instructions and pinned documents.' },
]

export default function AssistantEditor({ assistant, template }: Props) {
  const isNew = !assistant
  const [name, setName] = useState(assistant?.name ?? template?.name ?? '')
  const [icon, setIcon] = useState<string>(assistant?.icon ?? template?.icon ?? DEFAULT_ASSISTANT_ICON)
  const [description, setDescription] = useState(assistant?.description ?? template?.description ?? '')
  const [instructions, setInstructions] = useState(assistant?.instructions ?? template?.instructions ?? '')
  const [searchMode, setSearchMode] = useState<AssistantSearchMode>(
    assistant?.searchMode ?? template?.searchMode ?? 'all'
  )
  const [scopeCollections, setScopeCollections] = useState<string[]>(assistant?.scopeCollections ?? [])
  const [scopeSources, setScopeSources] = useState<string[]>(assistant?.scopeSources ?? [])
  const [model, setModel] = useState<string>(assistant?.model ?? '')
  const [strict, setStrict] = useState<boolean>(assistant?.strict ?? template?.strict ?? false)
  const [templateKey, setTemplateKey] = useState<string | null>(template?.key ?? assistant?.templateKey ?? null)
  const [pins, setPins] = useState<PinRow[]>(
    (assistant?.pins ?? []).map((p) => ({ ...p, reading: false }))
  )
  const [pinError, setPinError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [budget, setBudget] = useState<PinnedBudget | null>(null)
  const [budgetLoading, setBudgetLoading] = useState(false)

  const { data: files = [] } = useQuery({
    queryKey: ['assistant-editor-files'],
    queryFn: async () => (await api.getStoredRAGFiles()) ?? [],
    select: (list) => list.filter((f) => !/\.zim$/i.test(f.fileName) && f.collection !== '__nomad_eval__'),
  })
  const { data: installedModels = [] } = useQuery({
    queryKey: ['installedModels'],
    queryFn: async () => (await api.getInstalledModels()) ?? [],
    // Text-completion models cannot hold a conversation, so they are never offered.
    select: (list) => list.filter((m) => m.chat !== false),
  })
  const { data: lastModelSetting } = useSystemSetting({ key: 'chat.lastModel' })
  const defaultModelName =
    (lastModelSetting?.value as string | undefined) &&
    installedModels.some((m) => m.name === lastModelSetting?.value)
      ? (lastModelSetting!.value as string)
      : installedModels[0]?.name
  const { data: warnings = [] } = useQuery<AssistantWarning[]>({
    queryKey: ['assistant-warnings', assistant?.id],
    queryFn: () => api.getAssistantWarnings(assistant!.id),
    enabled: !!assistant,
  })
  const pinWarnings = warnings.filter((w) => w.kind === 'deleted' || w.kind === 'inactive' || w.kind === 'replaced')
  const scopeWarnings = warnings.filter((w) => w.kind === 'scope_missing_file' || w.kind === 'scope_empty')

  // Room left: recomputed (debounced) whenever what goes into the prompt changes.
  const pinSources = useMemo(() => pins.filter((p) => !p.reading).map((p) => p.source), [pins])
  const budgetKey = JSON.stringify([model, instructions, pinSources])
  const budgetSeq = useRef(0)
  useEffect(() => {
    const seq = ++budgetSeq.current
    setBudgetLoading(true)
    const t = setTimeout(async () => {
      const res = await api.getAssistantBudget({
        model: model || null,
        instructions,
        pinnedSources: pinSources,
        assistantId: assistant?.id ?? null,
      })
      if (seq !== budgetSeq.current) return
      setBudgetLoading(false)
      if (res.ok) setBudget(res.budget)
    }, 500)
    return () => clearTimeout(t)
  }, [budgetKey])

  function applyTemplate(t: AssistantTemplate | null) {
    setTemplateKey(t?.key ?? null)
    setName(t?.name ?? '')
    setIcon(t?.icon ?? DEFAULT_ASSISTANT_ICON)
    setDescription(t?.description ?? '')
    setInstructions(t?.instructions ?? '')
    setSearchMode(t?.searchMode ?? 'all')
    setStrict(t?.strict ?? false)
  }

  async function togglePin(source: string) {
    setPinError(null)
    if (pins.some((p) => p.source === source)) {
      setPins((prev) => prev.filter((p) => p.source !== source))
      return
    }
    const file = files.find((f) => f.source === source)
    setPins((prev) => [...prev, { source, fileName: displayName(file?.fileName ?? source), charCount: null, reading: true }])
    // Reading a scanned PDF runs OCR, which can take a little while.
    const res = await api.previewAssistantPin(source)
    if (res.ok) {
      setPins((prev) =>
        prev.map((p) => (p.source === source ? { ...p, fileName: res.fileName, charCount: res.charCount, reading: false } : p))
      )
    } else {
      setPins((prev) => prev.filter((p) => p.source !== source))
      setPinError(res.message)
    }
  }

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  // "Answer only from my documents" with a small model: suggest 8B or larger.
  const effectiveModel = model || defaultModelName || ''
  const effectiveInfo = installedModels.find((m) => m.name === effectiveModel)
  const effectiveBillions = parameterBillions(effectiveInfo?.parameterSize ?? effectiveInfo?.details?.parameter_size, effectiveModel)
  const answerOnly = searchMode !== 'none' && (strict || templateKey === 'answer-from-documents')
  const smallModelTip =
    answerOnly && effectiveBillions !== null && effectiveBillions < STRICT_RECOMMENDED_MIN_BILLIONS ? effectiveModel : null

  const scopeEmpty = searchMode === 'scoped' && scopeCollections.length === 0 && scopeSources.length === 0
  const stillReading = pins.some((p) => p.reading)
  const canSave = name.trim().length > 0 && !scopeEmpty && !stillReading && budget?.level !== 'over' && !saving

  async function save() {
    setSaving(true)
    setSaveError(null)
    const res = await api.saveAssistant(assistant?.id ?? null, {
      name,
      icon,
      description: description || null,
      instructions: instructions || null,
      searchMode,
      scopeCollections: searchMode === 'scoped' ? scopeCollections : [],
      scopeSources: searchMode === 'scoped' ? scopeSources : [],
      model: model || null,
      templateKey,
      pinnedSources: pins.map((p) => p.source),
      strict: searchMode !== 'none' && strict,
    })
    setSaving(false)
    if (res.ok) router.visit(`/chat?assistant=${res.assistant.id}`)
    else setSaveError(res.message)
  }

  async function archive() {
    if (!assistant) return
    if (!window.confirm(`Delete "${assistant.name}"? Its past chats stay available and keep working.`)) return
    if (await api.archiveAssistant(assistant.id)) router.visit('/assistants')
  }

  return (
    <AppLayout quickChat={false}>
      <Head title={isNew ? 'Create assistant' : `Edit ${assistant!.name}`} />
      <div className="mx-auto max-w-4xl px-6 py-8">
        <PageHeader
          title={isNew ? 'Create assistant' : `Edit assistant`}
          description="An assistant is a saved chat setup: how it behaves, the documents it always reads, and what it may search."
          actions={
            <StyledButton variant="outline" size="sm" icon="IconArrowLeft" onClick={() => router.visit('/assistants')}>
              All assistants
            </StyledButton>
          }
        />

        {isNew && (
          <section className="mb-8" aria-labelledby="start-from">
            <h2 id="start-from" className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">
              Start from
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[null, ...ASSISTANT_TEMPLATES].map((t) => {
                const active = (t?.key ?? null) === templateKey
                return (
                  <button
                    key={t?.key ?? 'blank'}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    aria-pressed={active}
                    className={classNames(
                      'flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition',
                      active
                        ? 'border-desert-green bg-desert-green/5 ring-1 ring-desert-green'
                        : 'border-border-default bg-surface-primary hover:border-desert-green/60'
                    )}
                  >
                    <AssistantIcon icon={t?.icon ?? 'IconSparkles'} />
                    <span className="text-sm font-semibold text-text-primary">{t?.name ?? 'Blank assistant'}</span>
                    <span className="text-xs text-text-secondary">
                      {t?.description ?? 'Start from scratch and write your own instructions.'}
                    </span>
                    {t && <span className="text-xs font-medium text-desert-green">{t.setupHint}</span>}
                  </button>
                )
              })}
            </div>
          </section>
        )}

        <div className="space-y-6">
          <Card title="Name and look">
            <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
              <div className="space-y-4">
                <Field label="Name" htmlFor="a-name">
                  <input
                    id="a-name"
                    value={name}
                    maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Policy Helper"
                    className={inputClass}
                  />
                </Field>
                <Field label="Short description" htmlFor="a-desc" hint="Shown in the list of assistants.">
                  <input
                    id="a-desc"
                    value={description}
                    maxLength={500}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Answers questions about our HR policies"
                    className={inputClass}
                  />
                </Field>
              </div>
              <div>
                <span className="mb-1.5 block text-sm font-medium text-text-primary">Icon</span>
                <div className="grid w-64 grid-cols-6 gap-1 rounded-lg border border-border-default bg-surface-primary p-2">
                  {ASSISTANT_ICONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      title={n.replace(/^Icon/, '')}
                      aria-label={n.replace(/^Icon/, '')}
                      aria-pressed={icon === n}
                      onClick={() => setIcon(n)}
                      className={classNames(
                        'flex h-9 w-9 items-center justify-center rounded-md transition-colors',
                        icon === n ? 'bg-desert-green text-white' : 'text-text-secondary hover:bg-surface-secondary'
                      )}
                    >
                      <DynamicIcon icon={n as DynamicIconName} className="!size-5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card
            title="Instructions"
            description="How it should behave and how answers should look. Write it the way you would brief a new colleague."
          >
            <textarea
              id="a-instructions"
              aria-label="Instructions"
              value={instructions}
              maxLength={20000}
              onChange={(e) => setInstructions(e.target.value)}
              rows={9}
              placeholder={'e.g. Answer in plain English. Start with a one-line answer, then the details as a short list. Always name the policy you used.'}
              className={classNames(inputClass, 'font-mono text-[13px] leading-relaxed')}
            />
          </Card>

          <Card
            title="Pinned guidelines and examples"
            description="Documents read in full with every question: style guides, checklists, model answers, templates. Keep them short; long documents leave less room for the conversation."
          >
            {pinWarnings.length > 0 && <Warnings list={pinWarnings} />}
            {pins.length > 0 && (
              <ul className="mb-3 divide-y divide-border-subtle rounded-lg border border-border-default">
                {pins.map((p) => (
                  <li key={p.source} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <DynamicIcon icon="IconFileDescription" className="!size-4 text-text-muted" />
                    <span className="flex-1 truncate font-medium text-text-primary">{p.fileName}</span>
                    <span className="text-xs text-text-muted">
                      {p.reading ? (
                        <span className="inline-flex items-center gap-1">
                          <IconLoader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Reading (scans take longer)…
                        </span>
                      ) : (
                        (() => {
                          const info = budget?.perPin.find((x) => x.source === p.source)
                          if (!info) return null
                          const pct = (info.tokens / Math.max(1, budget!.capacity)) * 100
                          return `${info.words.toLocaleString()} words · ${pct < 1 ? 'under 1%' : `${Math.round(pct)}%`} of the room`
                        })()
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPins((prev) => prev.filter((x) => x.source !== p.source))}
                      className="rounded p-1 text-text-muted hover:bg-surface-secondary hover:text-text-primary"
                      aria-label={`Unpin ${p.fileName}`}
                    >
                      <IconX className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {pinError && <p className="mb-3 text-sm text-red-600">{pinError}</p>}
            <div className="mb-4">
              <RoomLeftBar budget={budget} loading={budgetLoading} />
            </div>
            <details className="group">
              <summary className="cursor-pointer select-none text-sm font-medium text-desert-green">
                Choose documents to pin
              </summary>
              <div className="mt-3">
                <DocumentPicker
                  idPrefix="pin"
                  mode="files"
                  files={files}
                  selectedSources={pins.map((p) => p.source)}
                  onToggleSource={togglePin}
                  emptyText="Upload documents in Documents first, then pin them here."
                />
              </div>
            </details>
          </Card>

          <Card title="Documents it can search" description="Where it looks for passages to answer from. Answers cite the documents they used.">
            {scopeWarnings.length > 0 && <Warnings list={scopeWarnings} />}
            <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Documents it can search">
              {SEARCH_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={searchMode === m.value}
                  onClick={() => setSearchMode(m.value)}
                  className={classNames(
                    'rounded-xl border p-3 text-left transition',
                    searchMode === m.value
                      ? 'border-desert-green bg-desert-green/5 ring-1 ring-desert-green'
                      : 'border-border-default hover:border-desert-green/60'
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                    <span
                      className={classNames(
                        'flex h-4 w-4 items-center justify-center rounded-full border',
                        searchMode === m.value ? 'border-desert-green bg-desert-green text-white' : 'border-border-default'
                      )}
                    >
                      {searchMode === m.value && <IconCheck className="h-3 w-3" />}
                    </span>
                    {m.title}
                  </span>
                  <span className="mt-1 block text-xs text-text-secondary">{m.text}</span>
                </button>
              ))}
            </div>
            {searchMode === 'scoped' && (
              <div className="mt-4">
                <DocumentPicker
                  idPrefix="scope"
                  mode="scope"
                  files={files}
                  selectedSources={scopeSources}
                  onToggleSource={(s) => setScopeSources((prev) => toggle(prev, s))}
                  selectedCollections={scopeCollections}
                  onToggleCollection={(c) => setScopeCollections((prev) => toggle(prev, c))}
                />
                <p className={classNames('mt-2 text-sm', scopeEmpty ? 'text-amber-700 dark:text-amber-400' : 'text-text-secondary')}>
                  {scopeEmpty
                    ? 'Choose at least one collection or file.'
                    : `Searches ${[
                        ...scopeCollections.map((c) => `the "${c}" collection`),
                        ...scopeSources
                          .filter((s) => !scopeCollections.includes(files.find((f) => f.source === s)?.collection ?? ''))
                          .map((s) => displayName(files.find((f) => f.source === s)?.fileName ?? s)),
                      ].join(', ')} only. Switched-off documents are always skipped.`}
                </p>
              </div>
            )}
            {searchMode !== 'none' && (
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg border border-border-default p-3">
                <input
                  id="a-strict"
                  type="checkbox"
                  checked={strict}
                  onChange={(e) => setStrict(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border-default"
                />
                <span>
                  <span className="block text-sm font-medium text-text-primary">
                    When nothing relevant is found: say so, don't guess
                  </span>
                  <span className="mt-0.5 block text-xs text-text-secondary">
                    Found passages are first checked for relevance. If none are relevant, the assistant replies "I
                    couldn't find that in your documents." itself; the AI model never writes an answer, so it can't
                    fill the gap from general knowledge.
                  </span>
                </span>
              </label>
            )}
            {pins.length > 0 && searchMode !== 'none' && (
              <p className="mt-3 text-xs text-text-muted">
                Pinned documents are not searched as well: they are already read in full.
              </p>
            )}
          </Card>

          <Card title="Model" description="Which AI model answers. Bigger models can read more pinned text but answer more slowly.">
            <select
              id="a-model"
              aria-label="Model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className={inputClass}
            >
              <option value="">Use the default model{defaultModelName ? ` (currently ${defaultModelName})` : ''}</option>
              {installedModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
              {model && !installedModels.some((m) => m.name === model) && (
                <option value={model}>{model} (not installed)</option>
              )}
            </select>
            {smallModelTip && (
              <p
                data-testid="small-model-tip"
                className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
              >
                Tip: {smallModelTip} is a small model. For answers strictly from your documents, an 8B or larger
                model (for example llama3.1:8b) follows the instructions much more reliably.
              </p>
            )}
          </Card>
        </div>

        {saveError && (
          <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            {saveError}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-6">
          <div>
            {!isNew && (
              <StyledButton variant="danger" size="sm" icon="IconTrash" onClick={archive}>
                Delete assistant
              </StyledButton>
            )}
          </div>
          <div className="flex items-center gap-3">
            {budget?.level === 'over' && (
              <span className="text-sm text-red-600">Too large for this model: remove a pinned document or pick a bigger model.</span>
            )}
            <StyledButton variant="outline" onClick={() => router.visit(isNew ? '/assistants' : `/chat?assistant=${assistant!.id}`)}>
              Cancel
            </StyledButton>
            <StyledButton variant="primary" icon="IconCheck" disabled={!canSave} loading={saving} onClick={save}>
              {isNew ? 'Create assistant' : 'Save changes'}
            </StyledButton>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}

const inputClass =
  'block w-full rounded-lg border border-border-default bg-surface-primary px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-desert-green'

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border-subtle bg-surface-primary p-5 shadow-sm">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {description && <p className="mt-0.5 mb-4 text-sm text-text-secondary">{description}</p>}
      {!description && <div className="mb-4" />}
      {children}
    </section>
  )
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-text-primary">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-text-muted">{hint}</p>}
    </div>
  )
}

export function Warnings({ list }: { list: AssistantWarning[] }) {
  return (
    <ul className="mb-4 space-y-2">
      {list.map((w, i) => (
        <li
          key={i}
          className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{w.message}</span>
        </li>
      ))}
    </ul>
  )
}
