import { useEffect, useMemo, useRef, useState } from 'react'
import { Head, Link, router } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import {
  IconApps,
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
import { SETUP_APPS, type SetupAppKey, type SetupPlan } from '../../../app/utils/setup_plan'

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

type Step = 'apps' | 'ai' | 'documents' | 'library' | 'review'
const ALL_STEPS: Array<{ id: Step; label: string }> = [
  { id: 'apps', label: 'Apps' },
  { id: 'ai', label: 'AI models' },
  { id: 'documents', label: 'Your documents' },
  { id: 'library', label: 'Offline library' },
  { id: 'review', label: 'Review' },
]

// Same types the Knowledge Base accepts (see determineFileType on the server).
const DOCUMENT_ACCEPT =
  '.pdf,.docx,.txt,.md,.rtf,.epub,.png,.jpg,.jpeg,.gif,.bmp,.tiff,.webp'

const GB = 1024 ** 3
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024
/** The embedding model the knowledge base downloads with the AI engine. */
const EMBEDDING_MODEL_BYTES = 0.3 * GB

/**
 * First-run setup: choose apps, AI models, documents and optional library
 * content. Nothing is installed here: Finish saves the plan, uploads the
 * documents and hands over to the progress page, which installs the apps one
 * at a time and reports each result.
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
  const appInstalled = (key: SetupAppKey) =>
    SETUP_APPS.find((a) => a.key === key)!.services.every((name) => isInstalled(name))

  // Apps: the required AI Assistant and anything already installed are fixed on.
  const [apps, setApps] = useState<Set<SetupAppKey>>(
    () => new Set(SETUP_APPS.filter((a) => a.required || a.defaultOn || appInstalled(a.key)).map((a) => a.key))
  )
  const toggleApp = (key: SetupAppKey) =>
    setApps((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const libraryApp = apps.has('library')

  const steps = ALL_STEPS.filter((s) => s.id !== 'library' || libraryApp)
  const [step, setStep] = useState<Step>('apps')

  // AI models: several can be chosen; the first one chosen is the default.
  // Start from the model in use, else an installed one, else the recommendation.
  const otherInstalled = installedModels.filter((m) => !models.some((o) => o.model === m))
  const [selected, setSelected] = useState<string[]>(() => {
    const initial =
      currentModel ?? models.find((m) => m.installed)?.model ?? models.find((m) => m.recommended)?.model
    return initial ? [initial] : []
  })
  const toggleModel = (name: string) =>
    setSelected((prev) => (prev.includes(name) ? prev.filter((m) => m !== name) : [...prev, name]))
  const makeDefault = (name: string) => setSelected((prev) => [name, ...prev.filter((m) => m !== name)])
  const defaultModel = selected[0] ?? null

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

  // Models that need downloading (none with a remote AI server: it has its own).
  const modelsToDownload = useRemote
    ? []
    : selected
        .map((name) => models.find((m) => m.model === name))
        .filter((m): m is ModelOption => Boolean(m && !m.installed))
  const modelDownloadBytes = modelsToDownload.reduce((sum, m) => sum + m.sizeGb * GB, 0)

  const wikipediaOption =
    libraryApp && wikipedia && wikipedia !== 'none' && wikipedia !== wikipediaState?.currentSelection?.optionId
      ? wikipediaState?.options.find((o) => o.id === wikipedia)
      : undefined
  const chosenTiers = libraryApp ? [...tiers] : []
  const libraryChosen = Boolean(wikipediaOption) || chosenTiers.length > 0

  const aiInstalled = isInstalled(SERVICE_NAMES.OLLAMA)
  const appsToInstall = SETUP_APPS.filter((a) => apps.has(a.key) && !appInstalled(a.key))

  const projectedBytes = useMemo(() => {
    let total = modelDownloadBytes
    if (!aiInstalled && !useRemote) total += EMBEDDING_MODEL_BYTES
    total += files.reduce((s, f) => s + f.size, 0)
    if (wikipediaOption) total += wikipediaOption.size_mb * 1024 * 1024
    chosenTiers.forEach(([slug, tier]) => {
      const category = categories.find((c) => c.slug === slug)
      if (!category) return
      total += resolveTierResources(tier, category.tiers).reduce(
        (s, r) => s + (r.size_mb ?? 0) * 1024 * 1024,
        0
      )
    })
    return total
  }, [modelDownloadBytes, aiInstalled, useRemote, files, wikipediaOption, chosenTiers, categories])

  const needsInternet = appsToInstall.length > 0 || modelsToDownload.length > 0 || libraryChosen
  const storage = getPrimaryDiskInfo(systemInfo?.disk, systemInfo?.fsSize)
  const freeBytes = storage ? Math.max(0, storage.totalSize - storage.totalUsed) : null
  const modelsTooBig = freeBytes !== null && modelDownloadBytes + (aiInstalled ? 0 : EMBEDDING_MODEL_BYTES) > freeBytes
  const stepIndex = steps.findIndex((s) => s.id === step)

  const defaultBadge = (name: string) =>
    name === defaultModel ? (
      <span className={classNames('rounded-full px-2 py-0.5 text-xs font-medium', BADGE_TONES.brand)}>
        Default
      </span>
    ) : (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          makeDefault(name)
        }}
        className="rounded-full border border-border-default px-2 py-0.5 text-xs font-medium text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
      >
        Make default
      </button>
    )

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
      }

      setFinishing('Saving your choices…')
      if (defaultModel) await api.updateSetting('chat.lastModel', defaultModel)
      await api.updateSetting('rag.defaultIngestPolicy', autoIndexLibrary ? 'Always' : 'Manual')

      // Documents are uploaded now (the browser holds them); the AI reads them
      // once it is installed. A failed upload is reported, not fatal.
      const uploadFailures: string[] = []
      const documents: string[] = []
      for (const [i, file] of files.entries()) {
        setFinishing(`Uploading documents (${i + 1} of ${files.length})…`)
        const res = await api.uploadDocument(file)
        if (res?.source) documents.push(res.source)
        else uploadFailures.push(file.name)
      }

      const plan: SetupPlan = {
        version: 1,
        apps: SETUP_APPS.filter((a) => apps.has(a.key)).map((a) => a.key),
        remoteAi: useRemote,
        models: modelsToDownload.map((m) => m.model),
        library: {
          wikipedia: wikipediaOption?.id ?? null,
          tiers: chosenTiers.map(([category, tier]) => ({ category, tier: tier.slug })),
        },
        started: [],
        documents,
        uploadFailures,
        createdAt: new Date().toISOString(),
      }
      if (!(await api.saveSetupPlan(plan))) {
        setFinishError('Your choices could not be saved. Check that the appliance is running and try again.')
        return
      }

      await markDone()
      router.visit('/setup/progress')
    } catch (error) {
      console.error('Setup failed', error)
      setFinishError('Something went wrong while starting setup. Please try again.')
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
              A few short steps. You can change everything later in Settings.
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

        <ol
          className="mb-8 grid gap-2"
          style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
          aria-label="Setup progress"
        >
          {steps.map((s, i) => (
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
            message="Installing apps and downloading models or library content needs an internet connection. Documents can still be added offline."
            className="mb-6"
          />
        )}

        <section className="rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-sm">
          {step === 'apps' && (
            <div>
              <StepHeading
                icon={IconApps}
                title="Choose your apps"
                text="The AI Assistant is always installed. Add the others now or any time later in Settings → Apps. Apps install one after another after you click Finish."
              />
              <div className="grid gap-3">
                {SETUP_APPS.map((app) => {
                  const installed = appInstalled(app.key)
                  const locked = app.required || installed
                  return (
                    <ChoiceCard
                      key={app.key}
                      selected={apps.has(app.key)}
                      disabled={locked}
                      onSelect={() => !locked && toggleApp(app.key)}
                      title={app.title}
                      description={app.description}
                      badges={[
                        ...(app.required ? [{ label: 'Required', tone: 'brand' as const }] : []),
                        ...(installed ? [{ label: 'Installed', tone: 'ok' as const }] : []),
                        ...(!app.required && !installed ? [{ label: 'Optional', tone: 'muted' as const }] : []),
                      ]}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {step === 'ai' && (
            <div>
              <StepHeading
                icon={IconSparkles}
                title="Choose AI models"
                text="The model is the AI's “brain”. Bigger models give better answers but need more memory and are slower without a graphics card. You can pick more than one and switch between them in the AI Assistant."
              />
              <p className="mb-4 flex flex-wrap items-center gap-2 rounded-lg bg-surface-secondary px-3 py-2 text-sm text-text-secondary">
                <IconCpu className="size-4 shrink-0" />
                This machine: {formatBytes(hardware.memoryBytes, 0)} memory,{' '}
                {hardware.gpu
                  ? `${hardware.gpu.name}${hardware.gpu.vramBytes ? ` (${formatBytes(hardware.gpu.vramBytes, 0)})` : ''}`
                  : 'no graphics card the AI can use (answers come from the processor)'}
              </p>

              <div className="grid gap-3" role="group" aria-label="AI models">
                {otherInstalled.map((name) => (
                  <ChoiceCard
                    key={name}
                    selected={selected.includes(name)}
                    onSelect={() => toggleModel(name)}
                    title={name}
                    description={
                      name === currentModel
                        ? 'The model the AI Assistant uses now.'
                        : 'A model already downloaded to this appliance.'
                    }
                    meta="Already downloaded"
                    badges={[
                      { label: 'Installed', tone: 'ok' },
                      ...(/-text/.test(name)
                        ? [{ label: 'Not tuned for chat: answers may be odd', tone: 'warn' as const }]
                        : []),
                    ]}
                    defaultControl={defaultBadge(name)}
                  />
                ))}
                {models.map((m) => (
                  <ChoiceCard
                    key={m.model}
                    selected={selected.includes(m.model)}
                    onSelect={() => toggleModel(m.model)}
                    title={m.title}
                    description={m.description}
                    meta={`${m.installed ? 'Already downloaded' : `${m.sizeGb} GB download`} · ${m.speed} · ${m.quality} answers`}
                    badges={[
                      ...(m.recommended ? [{ label: 'Recommended for this machine', tone: 'brand' as const }] : []),
                      ...(m.installed ? [{ label: 'Installed', tone: 'ok' as const }] : []),
                      ...(!m.fits ? [{ label: 'May be slow here', tone: 'warn' as const }] : []),
                    ]}
                    defaultControl={defaultBadge(m.model)}
                  />
                ))}
              </div>

              <div
                className={classNames(
                  'mt-4 rounded-lg px-3 py-2 text-sm',
                  modelsTooBig
                    ? 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                    : 'bg-surface-secondary text-text-secondary'
                )}
                aria-live="polite"
              >
                {selected.length === 0
                  ? 'No model chosen. The AI Assistant stays off until you add one in Settings → AI Assistant.'
                  : `${selected.length} model${selected.length === 1 ? '' : 's'} chosen · ${
                      useRemote ? 'nothing to download (the AI server has its own models)' : `${formatBytes(modelDownloadBytes, 1)} to download`
                    }${freeBytes !== null ? ` · ${formatBytes(freeBytes, 1)} free on this appliance` : ''}`}
                {modelsTooBig && (
                  <span className="mt-1 block font-medium">
                    Not enough free space for these models. Untick one or choose smaller models.
                  </span>
                )}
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
                        {f.size > MAX_UPLOAD_BYTES && (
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
              {selected.length === 0 && files.length > 0 && (
                <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
                  The AI answers questions about your documents once it has a model. Choose one in
                  the AI models step, or add one later in Settings → AI Assistant.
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
              {(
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
                <ReviewRow done label="Apps">
                  {appsToInstall.length > 0
                    ? `Install ${appsToInstall.map((a) => a.title).join(', ')}, one after another`
                    : 'All chosen apps are already installed'}
                  {useRemote && ' (the AI itself runs on the server you entered)'}
                </ReviewRow>
                <ReviewRow done={selected.length > 0} label="AI models">
                  {selected.length === 0
                    ? 'None now: the AI Assistant stays off until you choose a model'
                    : selected
                        .map((name) => {
                          const m = models.find((o) => o.model === name)
                          const label = m?.title ?? name
                          const download = !useRemote && m && !m.installed ? ` (download ${m.sizeGb} GB)` : ''
                          return `${label}${download}${name === defaultModel ? ', the default' : ''}`
                        })
                        .join(' · ')}
                </ReviewRow>
                <ReviewRow done={files.length > 0} label="Documents">
                  {files.length > 0
                    ? `Add ${files.length} document${files.length === 1 ? '' : 's'} to the knowledge base`
                    : 'None now'}
                </ReviewRow>
                {libraryApp && (
                <ReviewRow done={libraryChosen} label="Offline library content">
                  {libraryChosen
                    ? [
                        wikipediaOption && `Wikipedia: ${wikipediaOption.name}`,
                        ...chosenTiers.map(([slug, tier]) => `${categories.find((c) => c.slug === slug)?.name ?? slug}: ${tier.name}`),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'None now'}
                </ReviewRow>
                )}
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
            onClick={() => setStep(steps[stepIndex - 1].id)}
            disabled={stepIndex === 0 || finishing !== null}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-text-secondary hover:bg-surface-secondary disabled:invisible"
          >
            <IconArrowLeft className="size-4" /> Back
          </button>
          {step !== 'review' ? (
            <button
              type="button"
              onClick={() => setStep(steps[stepIndex + 1].id)}
              disabled={step === 'ai' && modelsTooBig}
              className="inline-flex items-center gap-1.5 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {step === 'ai' && selected.length === 0 ? 'Choose later' : 'Continue'} <IconArrowRight className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              disabled={finishing !== null || (needsInternet && !isOnline) || modelsTooBig || files.some((f) => f.size > MAX_UPLOAD_BYTES)}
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
  muted: 'bg-surface-secondary text-text-secondary',
}

/** A tickable card: the setup's apps and models are checkboxes. */
function ChoiceCard({
  selected,
  disabled = false,
  onSelect,
  title,
  description,
  meta,
  badges,
  defaultControl,
}: {
  selected: boolean
  disabled?: boolean
  onSelect: () => void
  title: string
  description: string
  meta?: string
  badges: Array<{ label: string; tone: keyof typeof BADGE_TONES }>
  /** "Default" badge or "Make default" button, shown on ticked models. */
  defaultControl?: React.ReactNode
}) {
  // A div rather than a button: the card can hold a "Make default" button, and
  // interactive elements cannot be nested inside a button.
  return (
    <div
      role="checkbox"
      tabIndex={disabled ? -1 : 0}
      aria-checked={selected}
      aria-disabled={disabled}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={classNames(
        'flex w-full items-start gap-3 rounded-xl border p-4 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-desert-green',
        disabled ? 'cursor-default' : 'cursor-pointer',
        selected
          ? 'border-desert-green bg-desert-green-lighter/40 ring-1 ring-desert-green'
          : 'border-border-subtle hover:border-border-default'
      )}
    >
      <span
        className={classNames(
          'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md border-2',
          selected ? 'border-desert-green bg-desert-green text-white' : 'border-border-default',
          disabled && 'opacity-70'
        )}
      >
        {selected && <IconCheck className="size-3.5" stroke={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-text-primary">{title}</span>
          {badges.map((b) => (
            <span key={b.label} className={classNames('rounded-full px-2 py-0.5 text-xs font-medium', BADGE_TONES[b.tone])}>
              {b.label}
            </span>
          ))}
          {selected && defaultControl}
        </span>
        <span className="mt-1 block text-sm text-text-secondary">{description}</span>
        {meta && <span className="mt-1 block text-xs text-text-muted">{meta}</span>}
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
