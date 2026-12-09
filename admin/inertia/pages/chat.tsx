import { Head, usePage } from '@inertiajs/react'
import ChatComponent from '~/components/chat'
import AppShell from '~/layouts/AppShell'

export default function Chat(props: { settings: { chatSuggestionsEnabled: boolean } }) {
  const { aiAssistantName } = usePage<{ aiAssistantName: string }>().props
  return (
    <AppShell fullHeight>
      <Head title={aiAssistantName} />
      <ChatComponent
        enabled={true}
        suggestionsEnabled={props.settings.chatSuggestionsEnabled}
        initialPrompt={new URLSearchParams(window.location.search).get('q') ?? undefined}
      />
    </AppShell>
  )
}
