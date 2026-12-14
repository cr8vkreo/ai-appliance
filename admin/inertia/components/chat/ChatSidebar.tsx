import classNames from '~/lib/classNames'
import StyledButton from '../StyledButton'
import { router, usePage } from '@inertiajs/react'
import { ChatSession } from '../../../types/chat'
import { IconMessage, IconPlus, IconSettings } from '@tabler/icons-react'
import { AssistantIcon } from '../assistants/AssistantIcon'
import type { AssistantSummary } from '../../../types/assistant'
import { useState } from 'react'
import KnowledgeBaseModal from './KnowledgeBaseModal'
import NomadMdModal from './NomadMdModal'

interface ChatSidebarProps {
  sessions: ChatSession[]
  activeSessionId: string | null
  onSessionSelect: (id: string) => void
  onNewChat: () => void
  onClearHistory: () => void
  /** Saved assistants, shown between New Chat and Recent chats. */
  assistants?: AssistantSummary[]
  /** The assistant of the chat on screen (a new, unsent assistant chat included). */
  activeAssistantId?: number | null
  onStartAssistantChat?: (assistantId: number) => void
  isInModal?: boolean
  isMobileOpen?: boolean
  onMobileClose?: () => void
}

export default function ChatSidebar({
  sessions,
  activeSessionId,
  onSessionSelect,
  onNewChat,
  onClearHistory,
  assistants = [],
  activeAssistantId = null,
  onStartAssistantChat,
  isInModal = false,
  isMobileOpen = false,
  onMobileClose,
}: ChatSidebarProps) {
  const { aiAssistantName } = usePage<{ aiAssistantName: string }>().props
  const [isKnowledgeBaseModalOpen, setIsKnowledgeBaseModalOpen] = useState(
    () => new URLSearchParams(window.location.search).get('knowledge_base') === 'true'
  )
  const [isNomadMdModalOpen, setIsNomadMdModalOpen] = useState(false)

  function handleCloseKnowledgeBase() {
    setIsKnowledgeBaseModalOpen(false)
    const params = new URLSearchParams(window.location.search)
    if (params.has('knowledge_base')) {
      params.delete('knowledge_base')
      const newUrl = [window.location.pathname, params.toString()].filter(Boolean).join('?')
      window.history.replaceState(window.history.state, '', newUrl)
    }
  }

  return (
    <aside
      id="chat-sidebar"
      className={classNames(
        'w-64 bg-surface-secondary border-r border-border-subtle flex-col h-full shrink-0',
        'fixed inset-y-0 left-0 z-50 md:static md:z-auto md:flex',
        isMobileOpen ? 'flex' : 'hidden'
      )}
      aria-label="Chat conversations"
    >
      <div className="p-4 border-b border-border-subtle h-[75px] flex items-center justify-center">
        <StyledButton
          onClick={() => {
            onNewChat()
            onMobileClose?.()
          }}
          icon="IconPlus"
          variant="primary"
          fullWidth
        >
          New Chat
        </StyledButton>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!isInModal && (
          <div className="px-2 pt-3" aria-labelledby="sidebar-assistants">
            <div className="flex items-center justify-between px-2 pb-1">
              <h3 id="sidebar-assistants" className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                Assistants
              </h3>
              <button
                type="button"
                onClick={() => router.visit('/assistants')}
                className="rounded p-1 text-text-muted hover:bg-surface-primary hover:text-text-primary"
                aria-label="Manage assistants"
                title="Manage assistants"
              >
                <IconSettings className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-0.5">
              {assistants.map((a) => {
                const isActive = activeAssistantId === a.id && !activeSessionId
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onStartAssistantChat?.(a.id)
                        onMobileClose?.()
                      }}
                      title={a.description ?? `Start a chat with ${a.name}`}
                      className={classNames(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors',
                        isActive ? 'bg-desert-green/15 text-text-primary font-medium' : 'text-text-primary hover:bg-surface-primary'
                      )}
                    >
                      <AssistantIcon icon={a.icon} size="sm" />
                      <span className="truncate">{a.name}</span>
                    </button>
                  </li>
                )
              })}
              <li>
                <button
                  type="button"
                  onClick={() => router.visit('/assistants/new')}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-text-secondary transition-colors hover:bg-surface-primary hover:text-text-primary"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-dashed border-border-default">
                    <IconPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  Create assistant
                </button>
              </li>
            </ul>
          </div>
        )}
        <h3 className="px-4 pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Recent chats</h3>
        {sessions.length === 0 ? (
          <div className="p-4 text-center text-text-muted text-sm">No previous chats</div>
        ) : (
          <div className="p-2 pt-0 space-y-1">
            {sessions.map((session) => (
              <button
                key={session.id}
                onClick={() => {
                  onSessionSelect(session.id)
                  onMobileClose?.()
                }}
                className={classNames(
                  'w-full text-left px-3 py-2 rounded-lg transition-colors group',
                  activeSessionId === session.id
                    ? 'bg-desert-green text-white'
                    : 'hover:bg-surface-secondary text-text-primary'
                )}
              >
                <div className="flex items-start gap-2">
                  {session.assistant ? (
                    <span title={`With ${session.assistant.name}`} className="mt-0.5">
                      <AssistantIcon
                        icon={session.assistant.icon}
                        size="sm"
                        className={activeSessionId === session.id ? '!bg-white/20 !text-white' : ''}
                      />
                    </span>
                  ) : (
                    <IconMessage
                      className={classNames(
                        'h-5 w-5 mt-0.5 shrink-0',
                        activeSessionId === session.id ? 'text-white' : 'text-text-muted'
                      )}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{session.title}</div>
                    {session.assistant && (
                      <div
                        className={classNames(
                          'text-xs truncate mt-0.5',
                          activeSessionId === session.id ? 'text-white/80' : 'text-text-muted'
                        )}
                      >
                        {session.assistant.name}
                      </div>
                    )}
                    {session.lastMessage && (
                      <div
                        className={classNames(
                          'text-xs truncate mt-0.5',
                          activeSessionId === session.id ? 'text-white/80' : 'text-text-muted'
                        )}
                      >
                        {session.lastMessage}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="p-4 flex flex-col items-center justify-center gap-y-2">
        {isInModal && (
          <StyledButton
            onClick={() => {
              // /chat is served by the admin app itself, so navigate in place rather than
              // spawning a window (a stray window breaks kiosk / installed-web-app use).
              router.visit('/chat')
            }}
            icon="IconArrowRight"
            variant="outline"
            size="sm"
            fullWidth
          >
            Open Full Chat
          </StyledButton>
        )}
        <StyledButton
          onClick={() => {
            router.visit('/settings/models')
          }}
          icon="IconDatabase"
          variant="primary"
          size="sm"
          fullWidth
        >
          Models & Settings
        </StyledButton>
        <StyledButton
          onClick={() => {
            router.visit('/knowledge-base')
          }}
          icon="IconBrain"
          variant="primary"
          size="sm"
          fullWidth
        >
          Knowledge Base
        </StyledButton>
        <StyledButton
          onClick={() => {
            setIsNomadMdModalOpen(true)
          }}
          icon="IconFileDescription"
          variant="primary"
          size="sm"
          fullWidth
        >
          Assistant Instructions
        </StyledButton>
        {sessions.length > 0 && (
          <StyledButton
            onClick={onClearHistory}
            icon="IconTrash"
            variant="danger"
            size="sm"
            fullWidth
          >
            Clear History
          </StyledButton>
        )}
      </div>
      {isKnowledgeBaseModalOpen && (
        <KnowledgeBaseModal aiAssistantName={aiAssistantName} onClose={handleCloseKnowledgeBase} />
      )}
      {isNomadMdModalOpen && (
        <NomadMdModal
          aiAssistantName={aiAssistantName}
          onClose={() => setIsNomadMdModalOpen(false)}
        />
      )}
    </aside>
  )
}
