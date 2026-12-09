import { Head, usePage } from '@inertiajs/react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import KnowledgeBaseModal from '~/components/chat/KnowledgeBaseModal'

/**
 * Knowledge Base as a full page. It reuses the panel that used to open only as a
 * pop-up from the chat, rendered inline, so both behave identically.
 */
export default function KnowledgeBase() {
  const { aiAssistantName } = usePage<{ aiAssistantName: string }>().props
  return (
    <AppLayout quickChat={false}>
      <Head title="Knowledge Base" />
      <div className="mx-auto max-w-7xl px-6 py-8">
        <PageHeader
          title="Knowledge Base"
          description={`Everything ${aiAssistantName || 'the AI Assistant'} can search when it answers: your uploaded documents, the built-in guides and any offline library content you choose to index.`}
        />
        <KnowledgeBaseModal aiAssistantName={aiAssistantName} variant="page" />
      </div>
    </AppLayout>
  )
}
