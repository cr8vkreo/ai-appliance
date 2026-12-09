import { useEffect, useMemo, useRef, useState } from 'react'
import { Head, Link, router } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowLeft,
  IconArrowRight,
  IconBooks,
  IconCheck,
  IconCpu,
  IconFileText,
  IconSparkles,
  IconUpload,
  IconX,
} from '@tabler/icons-react'
import classNames from 'classnames'
import AppLayout from '~/layouts/AppLayout'
import Alert from '~/components/Alert'
import CategoryCard from '~/components/CategoryCard'
import TierSelectionModal from '~/components/TierSelectionModal'
import WikipediaSelector from '~/components/WikipediaSelector'
import StorageProjectionBar from '~/components/StorageProjectionBar'
import Switch from '~/components/inputs/Switch'
import useInternetStatus from '~/hooks/useInternetStatus'
import { useSystemInfo } from '~/hooks/useSystemInfo'
import { getPrimaryDiskInfo } from '~/hooks/useDiskDisplayData'
import { resolveTierResources } from '~/lib/collections'
import { formatBytes } from '~/lib/util'
import api from '~/lib/api'
import { SERVICE_NAMES } from '../../../constants/service_names'
import type { ApplianceModel } from '../../../constants/appliance_models'
import type { ServiceSlim } from '../../../types/services'
import type { CategoryWithStatus, SpecTier } from '../../../types/collections'

type ModelOption = ApplianceModel & { recommended: boolean; fits: boolean; installed: boolean }

type Props = {
  services: ServiceSlim[]
  remoteOllamaUrl: string
  hardware: { memoryBytes: number; gpu: { name: string; vramBytes: number | null } | null }
  installedModels: string[]
  /** The model the AI Assistant uses now, if it is installed. */
  currentModel: string | null
  models: ModelOption[]
}

type Step = 'ai' | 'documents' | 'library' | 'review'
const STEPS: Array<{ id: Step; label: string }> = [
  { id: 'ai', label: 'AI model' },
  { id: 'documents', label: 'Your documents' },
  { id: 'library', label: 'Offline library' },
  { id: 'review', label: 'Review' },
]

// Same types the Knowledge Base accepts (see determineFileType on the server).
const DOCUMENT_ACCEPT =
  '.pdf,.docx,.txt,.md,.rtf,.epub,.png,.jpg,.jpeg,.gif,.bmp,.tiff,.webp'

const GB = 1024 ** 3

/**
 * First-run setup: choose an AI model, add documents, optionally add offline
 * library content. Nothing is installed or downloaded until Finish.
 */
export default function Setup({
  services,
  remoteOllamaUrl,
  hardware,
  installedModels,
  currentModel,
  models,
}: Props) {
  const { isOnline } = useInternetStatus()
  const { data: systemInfo } = useSystemInfo({ enabled: true })

  const isInstalled = (name: string) => services.some((s) => s.service_name === name && s.installed)
  const aiInstalled = isInstalled(SERVICE_NAMES.OLLAMA)
  const libraryInstalled = isInstalled(SERVICE_NAMES.KIWIX)

  const [step, setStep] = useState<Step>('ai')

  // AI: keep the model in use if there is one; otherwise the recommendation.
  // Installed models outside the list share one "keep" card with a dropdown.
  const otherInstalled = installedModels.filter((m) => !models.some((o) => o.model === m))
  const [keepModel, setKeepModel] = useState(
    currentModel && otherInstalled.includes(currentModel) ? currentModel : (otherInstalled[0] ?? '')
  )
  const [model, setModel] = useState<string | null>(
    currentModel ?? models.find((m) => m.installed)?.model ?? models.find((m) => m.recommended)?.model ?? null
  )
  const [showRemote, setShowRemote] = useState(Boolean(remoteOllamaUrl))
  const [remoteUrl, setRemoteUrl] = useState(remoteOllamaUrl)
  const [remoteError, setRemoteError] = useState<string | null>(null)
  const useRemote = showRemote && remoteUrl.trim() !== ''

  // Documents
  const fileInput = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])

  // Library
  const [wikipedia, setWikipedia] = useState<string | null>(null)
  const [tiers, setTiers] = useState<Map<string, SpecTier>>(new Map())
  const [tierCategory, setTierCategory] = useState<CategoryWithStatus | null>(null)
  const [autoIndexLibrary, setAutoIndexLibrary] = useState(false)

  const [finishing, setFinishing] = useState<string | null>(null)
  const [finishError, setFinishError] = useState<string | null>(null)

  const { data: categories = [] } = useQuery({
    queryKey: ['curated-categories'],
    queryFn: async () => (await api.listCuratedCategories()) ?? [],
    refetchOnWindowFocus: false,
  })
  const { data: wikipediaState } = useQuery({
    queryKey: ['wikipedia-state'],
    queryFn: () => api.getWikipediaState(),
    refetchOnWindowFocus: false,
  })
  // Pick up the latest catalog once; failures (offline) leave the cached one.
  useEffect(() => {
    api.refreshManifests().catch(() => {})
  }, [])

  const selectedModel = models.find((m) => m.model === model)
  const modelToDownload = !useRemote && selectedModel && !selectedModel.installed ? selectedModel : null
  const wikipediaOption =
    wikipedia && wikipedia !== 'none' && wikipedia !== wikipediaState?.currentSelection?.optionId
      ? wikipediaState?.options.find((o) => o.id === wikipedia)
      : undefined
  const libraryChosen = Boolean(wikipediaOption) || tiers.size > 0
  const aiChosen = Boolean(model) || useRemote

  const projectedBytes = useMemo(() => {
    let total = (modelToDownload?.sizeGb ?? 0) * GB
    if (!aiInstalled && aiChosen && !useRemote) total += 0.3 * GB // embedding model
    total += files.reduce((s, f) => s + f.size, 0)
    if (wikipediaOption) total += wikipediaOption.size_mb * 1024 * 1024
    tiers.forEach((tier, slug) => {
      const category = categories.find((c) => c.slug === slug)
      if (!category) return
      total += resolveTierResources(tier, category.tiers).reduce(
        (s, r) => s + (r.size_mb ?? 0) * 1024 * 1024,
        0
      )
    })
    return total
  }, [modelToDownload, aiInstalled, aiChosen, useRemote, files, wikipediaOption, tiers, categories])

  const needsInternet =
    Boolean(modelToDownload) || (aiChosen && !aiInstalled && !useRemote) || libraryChosen
  const storage = getPrimaryDiskInfo(systemInfo?.disk, systemInfo?.fsSize)
  const stepIndex = STEPS.findIndex((s) => s.id === step)

  const markDone = () => api.updateSetting('ui.hasVisitedEasySetup', true)

  const skip = async () => {
    await markDone()
    router.visit('/home')
  }

  const finish = async () => {
    setFinishError(null)
    try {
      if (useRemote) {
        setFinishing('Connecting to the AI server…')
        const res = await api.configureRemoteOllama(remoteUrl.trim())
        if (!res?.success) {
          setRemoteError(res?.message || 'Could not connect to that AI server.')
          setStep('ai')
          return
        }
      } else if (aiChosen && !aiInstalled) {
        setFinishing('Installing the AI engine…')
        await api.installService(SERVICE_NAMES.OLLAMA)
      }

      if (modelToDownload) {
        setFinishing(`Starting the ${modelToDownload.title} download…`)
        await api.downloadModel(modelToDownload.model)
      }
      if (model) await api.updateSetting('chat.lastModel', model)
      if (aiChosen) {
        await api.updateSetting('rag.defaultIngestPolicy', autoIndexLibrary ? 'Always' : 'Manual')
      }

      if (libraryChosen) {
        if (!libraryInstalled) {
          setFinishing('Installing the offline library…')
          await api.installService(SERVICE_NAMES.KIWIX)
        }
        setFinishing('Starting library downloads…')
        if (wikipediaOption) await api.selectWikipedia(wikipediaOption.id)
        for (const [slug, tier] of tiers) await api.downloadCategoryTier(slug, tier.slug)
      }

      for (const [i, file] of files.entries()) {
        setFinishing(`Uploading documents (${i + 1} of ${files.length})…`)
        await api.uploadDocument(file)
      }

      await markDone()
      router.visit('/setup/progress')
    } catch (error) {
      console.error('Setup failed', error)
      setFinishError(
        'Something went wrong while starting setup. Anything already started keeps running; you can finish the rest from Settings.'
      )
    } finally {
      setFinishing(null)
    }
  }

  return (
    <AppLayout quickChat={false}>
      <Head title="Set up your AI Appliance" />
      <div className="mx-auto max-w-4xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-text-primary">Set up your AI Appliance</h1>
            <p className="mt-1 text-text-secondary">
              Three short steps. You can change everything later in Settings.
            </p>
          </div>
          <button
            type="button"
            onClick={skip}
            className="text-sm font-medium text-text-secondary hover:text-text-primary hover:underline"
          >
            Skip setup
          </button>
        </div>

        <ol className="mb-8 grid grid-cols-4 gap-2" aria-label="Setup progress">
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => i < stepIndex && setStep(s.id)}
                disabled={i >= stepIndex}
                aria-current={s.id === step ? 'step' : undefined}
                className="w-full text-left disabled:cursor-default"
              >
                <span
                  className={classNames(
                    'block h-1.5 rounded-full',
                    i <= stepIndex ? 'bg-desert-green' : 'bg-surface-secondary'
                  )}
                />
                <span
                  className={classNames(
                    'mt-2 flex items-center gap-1.5 text-xs font-medium sm:text-sm',
                    s.id === step ? 'text-text-primary' : 'text-text-muted'
                  )}
                >
                  {i < stepIndex && <IconCheck className="size-4 text-desert-green" />}
                  {s.label}
                </span>
              </button>
            </li>
          ))}
        </ol>

        {!isOnline && needsInternet && (
          <Alert
            type="warning"
            title="No internet connection"
            message="Installing the AI and downloading models or library content needs an internet connection. Documents can still be added offline."
            className="mb-6"
          />
        )}

        <section className="rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-sm">
          {step === 'ai' && (
            <div>
              <StepHeading
                icon={IconSparkles}
                title="Choose an AI model"
                text="The model is the AI's “brain”. Bigger models give better answers but need more memory and are slower without a graphics card."
              />
              <p className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-surface-secondary px-3 py-2 text-sm text-text-secondary">
                <IconCpu className="size-4 shrink-0" />
                This machine: {formatBytes(hardware.memoryBytes, 0)} memory,{' '}
                {hardware.gpu
                  ? `${hardware.gpu.name}${hardware.gpu.vramBytes ? ` (${formatBytes(hardware.gpu.vramBytes, 0)})` : ''}`
                  : 'no graphics card the AI can use (answers come from the processor)'}
              </p>

              <div className="grid gap-3" role="radiogroup" aria-label="AI model">
                {otherInstalled.length > 0 && (
                  <ModelCard
                    selected={model !== null && otherInstalled.includes(model)}
                    onSelect={() => setModel(keepModel)}
                    title="Keep an installed model"
                    description={
                      keepModel === currentModel
                        ? 'The model the AI Assistant uses now.'
                        : 'A model already downloaded to this appliance.'
                    }
                    badges={[
                      { label: 'Installed', tone: 'ok' },
                      ...(/-text/.test(keepModel)
                        ? [{ label: 'Not tuned for chat: answers may be odd', tone: 'warn' as const }]
                        : []),
                    ]}
                  >
                    {otherInstalled.length > 1 && (
                      <select
                        value={keepModel}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          setKeepModel(e.target.value)
                          setModel(e.target.value)
                        }}
                        aria-label="Installed model"
                        className="mt-2 rounded-lg border border-border-default bg-surface-primary px-2 py-1 text-sm text-text-primary"
                      >
                        {otherInstalled.map((name) => (
                          <option key={name} value={name}>
                            {name}
                            {name === currentModel ? ' (in use)' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    {otherInstalled.length === 1 && (
                      <span className="mt-1 block text-xs text-text-muted">{keepModel}</span>
                    )}
                  </ModelCard>
                )}
                {models.map((m) => (
                  <ModelCard
                    key={m.model}
                    selected={model === m.model}
                    onSelect={() => setModel(m.model)}
                    title={m.title}
                    description={m.description}
                    meta={`${m.sizeGb} GB download · ${m.speed} · ${m.quality} answers`}
                    badges={[
                      ...(m.recommended ? [{ label: 'Recommended for this machine', tone: 'brand' as const }] : []),
                      ...(m.installed ? [{ label: 'Installed', tone: 'ok' as const }] : []),
                      ...(!m.fits ? [{ label: 'May be slow here', tone: 'warn' as const }] : []),
                    ]}
                  />
                ))}
              </div>

              <div className="mt-6 border-t border-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => setShowRemote((v) => !v)}
                  className="text-sm font-medium text-text-secondary hover:text-text-primary"
                >
                  {showRemote ? '− ' : '+ '}Use an AI server elsewhere on your network (advanced)
                </button>
                {showRemote && (
                  <div className="mt-3">
                    <label className="block text-sm text-text-secondary" htmlFor="remote-url">
                      Address of an Ollama-compatible server. The AI engine is then not installed
                      on this machine.
                    </label>
                    <input
                      id="remote-url"
                      type="url"
                      value={remoteUrl}
                      onChange={(e) => {
                        setRemoteUrl(e.target.value)
                        setRemoteError(null)
                      }}
                      placeholder="http://192.168.1.20:11434"
                      className="mt-2 w-full max-w-md rounded-lg border border-border-default bg-surface-primary px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-desert-green"
                    />
                    {remoteError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{remoteError}</p>}
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'documents' && (
            <div>
              <StepHeading
                icon={IconFileText}
                title="Add your documents"
                text="Policies, manuals, price lists, contracts or notes. The AI reads them and uses them to answer questions, and shows which document it used. Optional; you can add more any time on the Knowledge Base page."
              />
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={DOCUMENT_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? [])
                  setFiles((prev) => [
                    ...prev,
                    ...picked.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size)),
                  ])
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border-default px-6 py-8 text-text-secondary hover:border-desert-green hover:text-text-primary"
              >
                <IconUpload className="size-8" stroke={1.5} />
                <span className="font-medium">Choose files</span>
                <span className="text-xs text-text-muted">
                  PDF, Word, text, Markdown, RTF, EPUB or pictures · up to 100 MB each
                </span>
              </button>
              {files.length > 0 && (
                <ul className="mt-4 divide-y divide-border-subtle rounded-lg border border-border-subtle">
                  {files.map((f) => (
                    <li key={f.name + f.size} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="truncate text-text-primary">{f.name}</span>
                      <span className="flex shrink-0 items-center gap-3 text-text-muted">
                        {formatBytes(f.size, 1)}
                        {f.size > 100 * 1024 * 1024 && (
                          <span className="text-red-600 dark:text-red-400">Too large</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setFiles((prev) => prev.filter((p) => p !== f))}
                          aria-label={`Remove ${f.name}`}
                          className="rounded p-1 hover:bg-surface-secondary"
                        >
                          <IconX className="size-4" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {!aiChosen && files.length > 0 && (
                <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
                  Documents are read by the AI. Choose a model in step 1 so they can be processed.
                </p>
              )}
            </div>
          )}

          {step === 'library' && (
            <div>
              <StepHeading
                icon={IconBooks}
                title="Offline library (optional)"
                text="Complete reference collections, readable without internet, such as Wikipedia. Large downloads; skip this step if you don't need them. More is available later in Settings → Content Explorer."
              />
              {wikipediaState && wikipediaState.options.length > 0 && (
                <div className="mb-8">
                  <WikipediaSelector
                    options={wikipediaState.options}
                    currentSelection={wikipediaState.currentSelection}
                    selectedOptionId={wikipedia}
                    onSelect={(id) => isOnline && setWikipedia(id)}
                    disabled={!isOnline}
                  />
                </div>
              )}
              {categories.length > 0 && (
                <div className="mb-8">
                  <h3 className="mb-3 font-medium text-text-primary">Reference collections</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {categories.map((category) => (
                      <CategoryCard
                        key={category.slug}
                        category={category}
                        selectedTier={tiers.get(category.slug) || null}
                        onClick={(c) => isOnline && setTierCategory(c)}
                      />
                    ))}
                  </div>
                  <TierSelectionModal
                    isOpen={tierCategory !== null}
                    onClose={() => setTierCategory(null)}
                    category={tierCategory}
                    selectedTierSlug={
                      tierCategory
                        ? tiers.get(tierCategory.slug)?.slug || tierCategory.installedTierSlug
                        : null
                    }
                    onSelectTier={(category, tier) =>
                      setTiers((prev) => {
                        const next = new Map(prev)
                        if (prev.get(category.slug)?.slug === tier.slug) next.delete(category.slug)
                        else next.set(category.slug, tier)
                        return next
                      })
                    }
                  />
                </div>
              )}
              {aiChosen && (
                <div className="flex items-start justify-between gap-4 rounded-lg border border-border-subtle p-4">
                  <div>
                    <p className="font-medium text-text-primary">Let the AI read new library content automatically</p>
                    <p className="mt-1 text-sm text-text-secondary">
                      Makes library content searchable by the AI. Indexing a large library can take
                      many hours without a graphics card. When off, you approve each library on the
                      Knowledge Base page.
                    </p>
                  </div>
                  <Switch checked={autoIndexLibrary} onChange={setAutoIndexLibrary} label="" />
                </div>
              )}
            </div>
          )}

          {step === 'review' && (
            <div>
              <StepHeading icon={IconCheck} title="Ready to finish" text="Here is what happens when you click Finish. Downloads continue in the background." />
              <ul className="space-y-3 text-sm">
                <ReviewRow done={aiChosen} label="AI">
                  {useRemote
                    ? `Use the AI server at ${remoteUrl.trim()}`
                    : selectedModel
                      ? `${aiInstalled ? '' : 'Install the AI engine and '}${selectedModel.installed ? `keep ${selectedModel.title}` : `download ${selectedModel.title} (${selectedModel.sizeGb} GB)`}`
                      : model
                        ? `Keep ${model}`
                        : 'Not now: the AI Assistant stays off until you choose a model'}
                </ReviewRow>
                <ReviewRow done={files.length > 0} label="Documents">
                  {files.length > 0
                    ? `Add ${files.length} document${files.length === 1 ? '' : 's'} to the knowledge base`
                    : 'None now'}
                </ReviewRow>
                <ReviewRow done={libraryChosen} label="Offline library">
                  {libraryChosen
                    ? [
                        wikipediaOption && `Wikipedia: ${wikipediaOption.name}`,
                        ...[...tiers].map(([slug, tier]) => `${categories.find((c) => c.slug === slug)?.name ?? slug}: ${tier.name}`),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'None now'}
                </ReviewRow>
              </ul>
              {storage && (
                <div className="mt-6">
                  <StorageProjectionBar
                    totalSize={storage.totalSize}
                    currentUsed={storage.totalUsed}
                    projectedAddition={projectedBytes}
                  />
                </div>
              )}
              {finishError && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{finishError}</p>}
            </div>
          )}
        </section>

        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setStep(STEPS[stepIndex - 1].id)}
            disabled={stepIndex === 0 || finishing !== null}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-text-secondary hover:bg-surface-secondary disabled:invisible"
          >
            <IconArrowLeft className="size-4" /> Back
          </button>
          {step !== 'review' ? (
            <button
              type="button"
              onClick={() => setStep(STEPS[stepIndex + 1].id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
            >
              {step === 'ai' && !aiChosen ? 'Choose later' : 'Continue'} <IconArrowRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              disabled={finishing !== null || (needsInternet && !isOnline) || files.some((f) => f.size > 100 * 1024 * 1024)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-desert-green px-5 py-2 text-sm font-medium text-white hover:bg-desert-green-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {finishing ?? 'Finish'}
            </button>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-text-muted">
          Already set up? <Link href="/home" className="underline">Go to the Dashboard</Link>
        </p>
      </div>
    </AppLayout>
  )
}

function StepHeading({ icon: Icon, title, text }: { icon: React.ElementType; title: string; text: string }) {
  return (
    <div className="mb-5 flex gap-3">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-desert-green-lighter text-desert-green-dark">
        <Icon className="size-5" />
      </span>
      <div>
        <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
        <p className="mt-1 text-sm text-text-secondary">{text}</p>
      </div>
    </div>
  )
}

const BADGE_TONES = {
  brand: 'bg-desert-green-lighter text-desert-green-dark',
  ok: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
}

function ModelCard({
  selected,
  onSelect,
  title,
  description,
  meta,
  badges,
  children,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  description: string
  meta?: string
  badges: Array<{ label: string; tone: keyof typeof BADGE_TONES }>
  children?: React.ReactNode
}) {
  // A div rather than a button: the "keep" card holds a dropdown, and
  // interactive elements cannot be nested inside a button.
  return (
    <div
      role="radio"
      tabIndex={0}
      aria-checked={selected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={classNames(
        'flex w-full cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-desert-green',
        selected
          ? 'border-desert-green bg-desert-green-lighter/40 ring-1 ring-desert-green'
          : 'border-border-subtle hover:border-border-default'
      )}
    >
      <span
        className={classNames(
          'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2',
          selected ? 'border-desert-green bg-desert-green' : 'border-border-default'
        )}
      >
        {selected && <span className="size-2 rounded-full bg-white" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-text-primary">{title}</span>
          {badges.map((b) => (
            <span key={b.label} className={classNames('rounded-full px-2 py-0.5 text-xs font-medium', BADGE_TONES[b.tone])}>
              {b.label}
            </span>
          ))}
        </span>
        <span className="mt-1 block text-sm text-text-secondary">{description}</span>
        {meta && <span className="mt-1 block text-xs text-text-muted">{meta}</span>}
        {children}
      </span>
    </div>
  )
}

function ReviewRow({ done, label, children }: { done: boolean; label: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 rounded-lg border border-border-subtle p-3">
      <span
        className={classNames(
          'inline-flex size-6 shrink-0 items-center justify-center rounded-full',
          done ? 'bg-desert-green text-white' : 'bg-surface-secondary text-text-muted'
        )}
      >
        {done ? <IconCheck className="size-4" /> : '–'}
      </span>
      <span>
        <span className="block font-medium text-text-primary">{label}</span>
        <span className="text-text-secondary">{children}</span>
      </span>
    </li>
  )
}
