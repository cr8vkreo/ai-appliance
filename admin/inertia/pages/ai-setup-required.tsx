import { Head } from '@inertiajs/react'
import { IconBox, IconSparkles } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import ActionCard from '~/components/layout/ActionCard'

/** Shown for AI Assistant / Knowledge Base pages while the local AI engine is not installed. */
export default function AiSetupRequired() {
  return (
    <AppLayout>
      <Head title="Set up the AI Assistant" />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader
          title="The AI Assistant is not set up yet"
          description="The assistant runs entirely on this device. Install the AI engine and choose a model to start asking questions and searching your documents."
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <ActionCard
            icon={IconSparkles}
            title="Run setup"
            description="A short guided setup that installs the AI engine and a recommended model."
            href="/easy-setup"
          />
          <ActionCard
            icon={IconBox}
            title="Install from Apps"
            description="Install the AI Assistant manually from Settings → Apps."
            href="/supply-depot"
          />
        </div>
      </div>
    </AppLayout>
  )
}
