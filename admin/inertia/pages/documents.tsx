import { Head } from '@inertiajs/react'
import { IconBrain, IconUpload } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import ActionCard from '~/components/layout/ActionCard'

// Interim page: the full document library view is built in a later phase. Until then
// it points to the existing Knowledge Base manager, where documents are uploaded today.
export default function Documents() {
  return (
    <AppLayout>
      <Head title="Documents" />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="Documents"
          description="Upload files so the AI Assistant can read and answer questions about them. PDFs, scanned documents, Word files and text are supported."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <ActionCard
            icon={IconUpload}
            title="Upload and manage documents"
            description="Add new files, see processing status and remove documents you no longer need."
            href="/knowledge-base"
          />
          <ActionCard
            icon={IconBrain}
            title="Ask about your documents"
            description="Open the AI Assistant and ask questions; answers draw on the documents you uploaded."
            href="/chat"
          />
        </div>
      </div>
    </AppLayout>
  )
}
