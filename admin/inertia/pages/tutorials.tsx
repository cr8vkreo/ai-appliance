import { Head } from '@inertiajs/react'
import { IconBook } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import ActionCard from '~/components/layout/ActionCard'

// Interim page: the Tutorial Center (guides, images, videos and PDFs stored on this
// device) is built in a later phase. The existing user guides are linked meanwhile.
export default function Tutorials() {
  return (
    <AppLayout>
      <Head title="Tutorial Center" />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Tutorial Center"
          description="Step-by-step guides, videos and reference PDFs, stored on this device and available without an internet connection."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <ActionCard
            icon={IconBook}
            title="User guides"
            description="Read the built-in guides for getting started and using each feature."
            href="/docs/home"
          />
        </div>
        <p className="mt-8 text-sm text-text-muted">
          More tutorials, including videos and PDFs, will appear here.
        </p>
      </div>
    </AppLayout>
  )
}
