import { Head } from '@inertiajs/react'
import { useQuery } from '@tanstack/react-query'
import { IconBooks, IconDownload, IconFolder } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import ActionCard from '~/components/layout/ActionCard'
import api from '~/lib/api'
import { getServiceLink } from '~/lib/navigation'
import { ServiceSlim } from '../../types/services'
import { SERVICE_NAMES } from '../../constants/service_names'

export default function Library() {
  // Same query key as useServiceInstalledStatus, so the list is shared and cached.
  const { data: services, isLoading } = useQuery<ServiceSlim[] | undefined>({
    queryKey: ['installed-services'],
    queryFn: () => api.getSystemServices(),
  })
  const kiwix = services?.find((s) => s.service_name === SERVICE_NAMES.KIWIX && s.installed)
  const readerUrl =
    kiwix && (kiwix.ui_location || kiwix.custom_url)
      ? getServiceLink(kiwix.ui_location || '', kiwix.custom_url)
      : null

  return (
    <AppLayout>
      <Head title="Offline Library" />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Offline Library"
          description="Reference content such as Wikipedia, stored on this device and readable without an internet connection."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {readerUrl && (
            <ActionCard
              icon={IconBooks}
              title="Open the library"
              description="Browse and search everything you have downloaded."
              href={readerUrl}
              external
            />
          )}
          <ActionCard
            icon={IconDownload}
            title="Add content"
            description="Find and download encyclopedias, manuals and other reference collections."
            href="/settings/zim/remote-explorer"
          />
          <ActionCard
            icon={IconFolder}
            title="Manage downloaded content"
            description="See what is stored on this device and remove content you no longer need."
            href="/settings/zim"
          />
        </div>
        {!isLoading && !readerUrl && (
          <p className="mt-6 text-sm text-text-muted">
            The library reader is not installed yet. Install it from Settings → Apps to read downloaded
            content.
          </p>
        )}
      </div>
    </AppLayout>
  )
}
