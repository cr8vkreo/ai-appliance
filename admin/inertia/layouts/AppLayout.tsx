import { useState } from 'react'
import AppShell from '~/layouts/AppShell'
import ChatButton from '~/components/chat/ChatButton'
import ChatModal from '~/components/chat/ChatModal'
import useServiceInstalledStatus from '~/hooks/useServiceInstalledStatus'
import { SERVICE_NAMES } from '../../constants/service_names'

/**
 * Standard page layout: the app shell (sidebar navigation) plus the floating
 * quick-chat button, which opens the AI Assistant over the current page.
 */
export default function AppLayout({
  children,
  quickChat = true,
}: {
  children: React.ReactNode
  /** Show the floating quick-chat button. Off on pages that have their own ask box. */
  quickChat?: boolean
  /** @deprecated No longer has an effect; kept so existing pages compile. */
  compact?: boolean
}) {
  const [isChatOpen, setIsChatOpen] = useState(false)
  const aiAssistantInstalled = useServiceInstalledStatus(SERVICE_NAMES.OLLAMA)

  return (
    <AppShell>
      {children}
      {quickChat && aiAssistantInstalled.isInstalled && (
        <>
          <ChatButton onClick={() => setIsChatOpen(true)} />
          <ChatModal open={isChatOpen} onClose={() => setIsChatOpen(false)} />
        </>
      )}
    </AppShell>
  )
}
