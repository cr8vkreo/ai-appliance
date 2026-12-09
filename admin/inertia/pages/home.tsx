import { useMemo } from 'react'
import { Head, Link, router, usePage } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import { IconBolt } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import Alert from '~/components/Alert'
import AskAssistantCard from '~/components/dashboard/AskAssistantCard'
import { KnowledgeBaseTile, RecentDocumentsTile } from '~/components/dashboard/KnowledgeTiles'
import {
  OfflineLibraryTile,
  SystemHealthTile,
  TutorialsTile,
} from '~/components/dashboard/OverviewTiles'
import ShortcutsSection from '~/components/dashboard/ShortcutsSection'
import { useUpdateAvailable } from '~/hooks/useUpdateAvailable'
import { useSystemSetting } from '~/hooks/useSystemSetting'
import { useSystemInfo } from '~/hooks/useSystemInfo'
import useEmbedJobs from '~/hooks/useEmbedJobs'
import { recentUploads, summarizeKnowledgeBase } from '~/lib/dashboard_summary'
import { getServiceLink } from '~/lib/navigation'
import api from '~/lib/api'
import { BRAND } from '~/lib/brand'
import type { ServiceSlim } from '../../types/services'
import type { ZimFileWithMetadata } from '../../types/zim'
import { SERVICE_NAMES } from '../../constants/service_names'

function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function Home(props: { system: { services: ServiceSlim[] } }) {
  const { aiAssistantName } = usePage<{ aiAssistantName: string }>().props
  const assistantName = aiAssistantName || 'AI Assistant'
  const services = props.system.services
  const ollama = services.find((s) => s.service_name === SERVICE_NAMES.OLLAMA && s.installed)
  const kiwix = services.find((s) => s.service_name === SERVICE_NAMES.KIWIX && s.installed)
  const aiInstalled = Boolean(ollama)
  const linkTiles = services.filter((s) => s.is_link_tile && s.custom_url)

  const updateInfo = useUpdateAvailable()
  const { data: setupVisited } = useSystemSetting({ key: 'ui.hasVisitedEasySetup' })
  const setupPending =
    setupVisited !== undefined && String(setupVisited?.value ?? '') !== 'true'

  // Each tile loads on its own, so a slow or offline part only affects its tile.
  // Query keys match the Knowledge Base and library pages so the data is shared.
  const { data: storedFiles = [], isLoading: filesLoading } = useQuery({
    queryKey: ['storedFiles'],
    queryFn: () => api.getStoredRAGFiles(),
    select: (data) => data || [],
    enabled: aiInstalled,
  })
  const { data: embedJobs = [] } = useEmbedJobs({ enabled: aiInstalled })
  const { data: searchHealth } = useQuery({
    queryKey: ['qdrantHealth'],
    queryFn: () => api.checkRAGHealth(),
    refetchInterval: 30_000,
    enabled: aiInstalled,
  })
  const { data: zimFiles = [], isLoading: zimLoading } = useQuery<ZimFileWithMetadata[]>({
    queryKey: ['zim-files'],
    queryFn: async () => (await api.listZimFiles())?.data.files ?? [],
    refetchOnWindowFocus: false,
    enabled: Boolean(kiwix),
  })
  const { data: docs = [], isLoading: docsLoading } = useQuery({
    queryKey: ['docs'],
    queryFn: async () => (await api.listDocs()) ?? [],
  })
  const { data: tutorials = [], isLoading: tutorialsLoading } = useQuery({
    queryKey: ['tutorials'],
    queryFn: async () => (await api.listTutorials()) ?? [],
    refetchOnWindowFocus: false,
  })
  const { data: systemInfo } = useSystemInfo({ enabled: true })

  const processingPaths = useMemo(
    () => new Set(embedJobs.map((j) => j.filePath)),
    [embedJobs]
  )
  const summary = useMemo(
    () => (aiInstalled ? summarizeKnowledgeBase(storedFiles, embedJobs) : null),
    [aiInstalled, storedFiles, embedJobs]
  )

  const suggestions = useMemo(() => {
    const latest = recentUploads(storedFiles, 1)[0]
    return [
      latest ? `Summarize the document "${latest.fileName}"` : null,
      'What topics does my knowledge base cover?',
      'Draft a short, professional email to a customer',
    ].filter((s): s is string => Boolean(s))
  }, [storedFiles])

  const readerUrl =
    kiwix && (kiwix.ui_location || kiwix.custom_url)
      ? getServiceLink(kiwix.ui_location || '', kiwix.custom_url)
      : null

  return (
    <AppLayout quickChat={false}>
      <Head title="Dashboard" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
            {greeting()}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Welcome to {BRAND.name}. Everything here runs on this device.
          </p>
        </header>

        {updateInfo?.updateAvailable && (
          <Alert
            title="An update is available"
            type="info-inverted"
            variant="solid"
            className="w-full"
            buttonProps={{
              variant: 'primary',
              children: 'View update',
              icon: 'IconSettings',
              onClick: () => router.visit('/settings/update'),
            }}
          />
        )}

        {setupPending && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-desert-green/40 bg-desert-green-lighter px-4 py-3">
            <p className="flex items-center gap-2 text-sm text-text-primary">
              <IconBolt className="size-5 text-desert-green-dark" />
              Finish setting up your appliance: choose an AI model and add content.
            </p>
            <Link
              href="/easy-setup"
              className="rounded-lg bg-desert-green px-3 py-1.5 text-sm font-medium text-white hover:bg-desert-green-dark"
            >
              Continue setup
            </Link>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <AskAssistantCard
              aiAssistantName={assistantName}
              aiInstalled={aiInstalled}
              suggestions={suggestions}
            />
          </div>
          <SystemHealthTile
            ai={{ installed: aiInstalled, status: ollama?.status }}
            library={{ installed: Boolean(kiwix), status: kiwix?.status }}
            searchOnline={searchHealth?.online}
            aiInstalled={aiInstalled}
            info={systemInfo}
          />
        </div>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {aiInstalled && (
            <>
              <KnowledgeBaseTile
                summary={summary}
                loading={filesLoading}
                online={searchHealth?.online}
              />
              <RecentDocumentsTile
                files={storedFiles}
                processingPaths={processingPaths}
                loading={filesLoading}
              />
            </>
          )}
          <OfflineLibraryTile
            installed={Boolean(kiwix)}
            readerUrl={readerUrl}
            files={zimFiles}
            loading={zimLoading}
          />
          <TutorialsTile docs={docs} tutorials={tutorials} loading={docsLoading || tutorialsLoading} />
        </div>

        <ShortcutsSection tiles={linkTiles} />
      </div>
    </AppLayout>
  )
}
