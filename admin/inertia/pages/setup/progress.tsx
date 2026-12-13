import { useState } from 'react'
import { Head, Link } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCircleCheck,
  IconClock,
  IconLoader2,
  IconRefresh,
} from '@tabler/icons-react'
import classNames from 'classnames'
import AppLayout from '~/layouts/AppLayout'
import Alert from '~/components/Alert'
import InstallActivityFeed from '~/components/InstallActivityFeed'
import ActiveDownloads from '~/components/ActiveDownloads'
import useInternetStatus from '~/hooks/useInternetStatus'
import useServiceInstallationActivity from '~/hooks/useServiceInstallationActivity'
import useOllamaModelDownloads from '~/hooks/useOllamaModelDownloads'
import api from '~/lib/api'
import { SERVICE_NAMES } from '../../../constants/service_names'
import {
  LIBRARY_KEY,
  SETUP_APPS,
  appRows,
  docKey,
  documentsRow,
  isSetupDone,
  libraryRow,
  modelKey,
  modelRows,
  svcKey,
  type RetryTarget,
  type ItemState,
  type SetupPlan,
} from '../../../app/utils/setup_plan'

type Props = {
  plan: SetupPlan | null
  modelTitles: Record<string, string>
}

const SERVICE_LABELS: Record<string, string> = {
  [SERVICE_NAMES.QDRANT]: 'Installing the document search index…',
  [SERVICE_NAMES.OLLAMA]: 'Installing the AI engine…',
  [SERVICE_NAMES.KIWIX]: 'Installing the library reader…',
  [SERVICE_NAMES.FILEBROWSER]: 'Installing File Browser…',
  [SERVICE_NAMES.STIRLING_PDF]: 'Installing PDF Tools…',
}

/**
 * After first-run setup: shows the appliance working through the plan. The
 * work itself runs on the server (SetupJob), one app at a time, and carries on
 * whether or not this page is open. This page only displays the status and
 * sends Retry clicks.
 */
export default function SetupProgress({ plan: initialPlan, modelTitles }: Props) {
  const { isOnline } = useInternetStatus()
  const installActivity = useServiceInstallationActivity()
  const { downloads: modelDownloads } = useOllamaModelDownloads()
  const [retryError, setRetryError] = useState(false)

  const { data, refetch } = useQuery({
    queryKey: ['setup-status'],
    queryFn: async () => (await api.getSetupStatus()) ?? null,
    refetchInterval: 3000,
  })
  // The plan is updated on the server as steps start; before the first poll,
  // show the copy the page was rendered with.
  const plan: SetupPlan | null = data ? data.plan : initialPlan
  const status = data?.status

  const retry = async (target: RetryTarget) => {
    setRetryError(!(await api.retrySetupStep(target)))
    refetch()
  }

  if (!plan) {
    return (
      <Shell isOnline={isOnline}>
        <section className="mt-6 rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-sm">
          <p className="text-text-secondary">
            There is no setup in progress. Apps can be added any time in{' '}
            <Link href="/settings/apps" className="underline">Settings → Apps</Link>, and models in
            Settings → AI Assistant.
          </p>
          <ActiveDownloads withHeader />
        </section>
        <DashboardLink primary />
      </Shell>
    )
  }

  const apps = status ? appRows(plan, status) : []
  const models = status ? modelRows(plan, status) : []
  const libraryState = status ? libraryRow(plan, status) : null
  const docs = status ? documentsRow(plan, status) : null
  const done = status ? isSetupDone(plan, status) : false
  const anyFailed =
    apps.some((r) => r.state === 'failed') ||
    models.some((r) => r.state === 'failed') ||
    docs?.state === 'failed' ||
    libraryState?.state === 'failed'

  // Why a step failed: an error from starting it (stored in the plan), else the
  // install's own failure message (stored on the server by the installer).
  const serviceError = (service: string) =>
    plan.errors[svcKey(service)] || status?.services[service]?.error

  return (
    <Shell isOnline={isOnline}>
      {retryError && (
        <Alert
          type="warning"
          title="Retry did not reach the appliance"
          message="Check that the appliance is running, then click Retry again."
          className="mt-6"
        />
      )}
      {done && (
        <Alert
          type={anyFailed ? 'warning' : 'success'}
          title={anyFailed ? 'Setup finished, with problems' : 'Setup finished'}
          message={
            anyFailed
              ? 'Some items failed. Use Retry next to them, or add them later from Settings.'
              : 'Everything you chose is installed. Library downloads may still be running below.'
          }
          className="mt-6"
        />
      )}

      <section className="mt-6 rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-sm">
        <h2 className="mb-1 font-semibold text-text-primary">Apps</h2>
        <p className="mb-4 text-sm text-text-secondary">Installed one at a time, in this order.</p>
        {!status && <p className="text-sm text-text-muted">Checking…</p>}
        <ul className="space-y-2">
          {apps.map((row) => {
            const app = SETUP_APPS.find((a) => a.key === row.key)!
            const active = row.services.find((s) => s.state === 'installing')
            const failed = row.services.find((s) => s.state === 'failed')
            const error = failed
              ? serviceError(failed.name) || 'The install stopped before finishing.'
              : undefined
            const detail =
              row.state === 'installing'
                ? row.starting
                  ? 'Starting the AI engine…'
                  : active
                    ? SERVICE_LABELS[active.name]
                    : 'Installing…'
                : row.state === 'waiting'
                  ? 'Waiting for the apps before it'
                  : row.state === 'ready'
                    ? app.key === 'ai' && plan.remoteAi
                      ? 'Ready. The AI runs on your AI server.'
                      : 'Ready'
                    : undefined
            return (
              <StatusRow
                key={row.key}
                title={app.title}
                state={row.state}
                detail={detail}
                error={error}
                onRetry={() => retry({ kind: 'app', app: row.key })}
              />
            )
          })}
        </ul>

        {plan.models.length > 0 && (
          <>
            <h2 className="mb-1 mt-8 font-semibold text-text-primary">AI models</h2>
            <p className="mb-4 text-sm text-text-secondary">
              Downloads start as soon as the AI engine is ready.
            </p>
            <ul className="space-y-2">
              {models.map((row) => {
                const progress = modelDownloads.find((d) => d.model === row.model)
                const percent = progress && progress.percent >= 0 ? Math.min(100, Math.round(progress.percent)) : null
                const error = plan.errors[modelKey(row.model)] || row.error || progress?.error
                return (
                  <StatusRow
                    key={row.model}
                    title={modelTitles[row.model] ?? row.model}
                    state={row.state}
                    detail={
                      row.state === 'waiting'
                        ? 'Waiting for the AI engine'
                        : row.state === 'installing'
                          ? row.retrying
                            ? 'The last attempt failed; trying again automatically…'
                            : percent !== null
                              ? `Downloading… ${percent}%`
                              : 'Downloading…'
                          : row.state === 'ready'
                            ? 'Ready'
                            : undefined
                    }
                    percent={row.state === 'installing' ? percent : null}
                    labels={{ installing: 'Downloading' }}
                    error={row.state === 'failed' ? error || 'The download did not finish.' : undefined}
                    onRetry={() => retry({ kind: 'model', model: row.model })}
                  />
                )
              })}
            </ul>
          </>
        )}

        {libraryState && (
          <>
            <h2 className="mb-1 mt-8 font-semibold text-text-primary">Offline library content</h2>
            <ul className="space-y-2">
              <StatusRow
                title="Library downloads"
                state={libraryState.state}
                labels={{ ready: 'Started' }}
                detail={
                  libraryState.state === 'ready'
                    ? 'Started. Large downloads continue in the background; progress is below.'
                    : 'Waiting for the Offline Library app'
                }
                error={plan.errors[LIBRARY_KEY] ?? 'The Offline Library app did not install.'}
                onRetry={() => retry({ kind: 'library' })}
              />
            </ul>
            <ActiveDownloads filetype="zim" withHeader />
          </>
        )}

        {(docs || plan.uploadFailures.length > 0) && (
          <>
            <h2 className="mb-1 mt-8 font-semibold text-text-primary">Your documents</h2>
            <p className="mb-4 text-sm text-text-secondary">
              The AI reads them once the AI Assistant is ready, so it can answer questions about them.
            </p>
            {docs && (
              <ul className="space-y-2">
                <StatusRow
                  title={`${docs.total} document${docs.total === 1 ? '' : 's'}`}
                  state={docs.state}
                  detail={
                    docs.state === 'waiting'
                      ? 'Waiting for the AI Assistant'
                      : docs.state === 'installing'
                        ? `The AI is reading them… ${docs.ready} of ${docs.total} done`
                        : docs.state === 'ready'
                          ? 'Ready: the AI can answer questions about them'
                          : undefined
                  }
                  error={
                    docs.failed.map((source) => plan.errors[docKey(source)]).find(Boolean) ||
                    docs.error ||
                    'The AI could not read them.'
                  }
                  labels={{ installing: 'Reading' }}
                  onRetry={() => retry({ kind: 'documents' })}
                />
              </ul>
            )}
            {plan.uploadFailures.length > 0 && (
              <p className="mt-2 text-sm text-red-600 dark:text-red-400">
                Could not upload: {plan.uploadFailures.join(', ')}. Add{' '}
                {plan.uploadFailures.length === 1 ? 'it' : 'them'} again on the{' '}
                <Link href="/knowledge-base" className="underline">Knowledge Base</Link> page.
              </p>
            )}
          </>
        )}

        {installActivity.length > 0 && (
          <details className="mt-8">
            <summary className="cursor-pointer text-sm font-medium text-text-secondary hover:text-text-primary">
              Technical details
            </summary>
            <InstallActivityFeed activity={installActivity} className="!shadow-none mt-3 border border-border-subtle" />
          </details>
        )}
      </section>

      <DashboardLink primary={done} />
    </Shell>
  )
}

function Shell({ isOnline, children }: { isOnline: boolean; children: React.ReactNode }) {
  return (
    <AppLayout quickChat={false}>
      <Head title="Setting up" />
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold text-text-primary">Setting up your appliance</h1>
        <p className="mt-1 text-text-secondary">
          Setup runs on the appliance itself: you can close this page or the browser, and it
          carries on. Come back any time to see progress or retry anything that failed.
        </p>
        {!isOnline && (
          <Alert
            type="warning"
            title="No internet connection"
            message="Installs and downloads pause until the connection is back."
            className="mt-6"
          />
        )}
        {children}
      </div>
    </AppLayout>
  )
}

function DashboardLink({ primary }: { primary: boolean }) {
  return (
    <div className="mt-6 flex justify-end">
      <Link
        href="/home"
        className={classNames(
          'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium',
          primary
            ? 'bg-desert-green text-white hover:bg-desert-green-dark'
            : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary'
        )}
      >
        Go to the Dashboard <IconArrowRight className="size-4" />
      </Link>
    </div>
  )
}

const STATE_STYLE: Record<ItemState, { label: string; icon: React.ElementType; className: string }> = {
  waiting: { label: 'Waiting', icon: IconClock, className: 'text-text-muted' },
  installing: { label: 'Installing', icon: IconLoader2, className: 'text-desert-green' },
  ready: { label: 'Ready', icon: IconCircleCheck, className: 'text-emerald-600 dark:text-emerald-400' },
  failed: { label: 'Failed', icon: IconAlertTriangle, className: 'text-red-600 dark:text-red-400' },
}

function StatusRow({
  title,
  state,
  detail,
  error,
  percent = null,
  labels,
  onRetry,
}: {
  title: string
  state: ItemState
  detail?: string
  error?: string
  percent?: number | null
  /** Replaces the default state names, e.g. "Started" for downloads that carry on in the background. */
  labels?: Partial<Record<ItemState, string>>
  onRetry: () => void
}) {
  const style = STATE_STYLE[state]
  const Icon = style.icon
  return (
    <li className="rounded-lg border border-border-subtle p-3" data-state={state}>
      <div className="flex items-center gap-3">
        <Icon className={classNames('size-5 shrink-0', style.className, state === 'installing' && 'animate-spin')} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-text-primary">{title}</span>
            <span className={classNames('text-xs font-semibold uppercase tracking-wide', style.className)}>
              {labels?.[state] ?? style.label}
            </span>
          </div>
          {state === 'failed' ? (
            <p className="mt-0.5 text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : (
            detail && <p className="mt-0.5 text-sm text-text-secondary">{detail}</p>
          )}
        </div>
        {state === 'failed' && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-default px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-surface-secondary"
          >
            <IconRefresh className="size-4" /> Retry
          </button>
        )}
      </div>
      {percent !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-secondary">
          <div className="h-full rounded-full bg-desert-green transition-all" style={{ width: `${percent}%` }} />
        </div>
      )}
    </li>
  )
}
