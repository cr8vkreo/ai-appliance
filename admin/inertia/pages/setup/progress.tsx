import { Head, Link } from '@inertiajs/react'
import { IconArrowRight, IconLoader2 } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import Alert from '~/components/Alert'
import InstallActivityFeed from '~/components/InstallActivityFeed'
import ActiveDownloads from '~/components/ActiveDownloads'
import ActiveModelDownloads from '~/components/ActiveModelDownloads'
import useInternetStatus from '~/hooks/useInternetStatus'
import useServiceInstallationActivity from '~/hooks/useServiceInstallationActivity'
import useEmbedJobs from '~/hooks/useEmbedJobs'

/** Shown after first-run setup: installs and downloads running in the background. */
export default function SetupProgress() {
  const { isOnline } = useInternetStatus()
  const installActivity = useServiceInstallationActivity()
  const { data: embedJobs = [] } = useEmbedJobs({ enabled: true })

  return (
    <AppLayout quickChat={false}>
      <Head title="Setting up" />
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-semibold text-text-primary">Setting up your appliance</h1>
        <p className="mt-1 text-text-secondary">
          Installs and downloads continue in the background. You can leave this page at any time;
          the Dashboard shows when the AI is ready.
        </p>

        {!isOnline && (
          <Alert
            type="warning"
            title="No internet connection"
            message="Downloads pause until the connection is back."
            className="mt-6"
          />
        )}

        <section className="mt-6 rounded-xl border border-border-subtle bg-surface-primary p-6 shadow-sm">
          <h2 className="mb-3 font-semibold text-text-primary">Apps</h2>
          {installActivity.length > 0 ? (
            <InstallActivityFeed activity={installActivity} className="!shadow-none border border-border-subtle" />
          ) : (
            <p className="text-sm text-text-muted">No app installs running.</p>
          )}
          <ActiveModelDownloads withHeader />
          <ActiveDownloads withHeader />
          {embedJobs.length > 0 && (
            <div className="mt-8">
              <h2 className="mb-3 font-semibold text-text-primary">Documents</h2>
              <p className="flex items-center gap-2 text-sm text-text-secondary">
                <IconLoader2 className="size-4 animate-spin" />
                {embedJobs.length} document{embedJobs.length === 1 ? '' : 's'} being prepared for
                the AI. They start once the AI engine is ready.
              </p>
            </div>
          )}
        </section>

        <div className="mt-6 flex justify-end">
          <Link
            href="/home"
            className="inline-flex items-center gap-1.5 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
          >
            Go to the Dashboard <IconArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </AppLayout>
  )
}
