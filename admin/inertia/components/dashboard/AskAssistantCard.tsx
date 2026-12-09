import { useState } from 'react'
import { Link, router } from '@inertiajs/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconArrowUp, IconMessageChatbot, IconSparkles } from '@tabler/icons-react'
import Switch from '~/components/inputs/Switch'
import { useSystemSetting } from '~/hooks/useSystemSetting'
import api from '~/lib/api'

const RAG_SETTING_KEY = ['system-setting', 'rag.enabled'] as const

/**
 * The Dashboard's main element: type a question and land in the AI Assistant
 * with it already sent. The knowledge base switch sits right under the box
 * because, when it is off, answers silently ignore the user's documents.
 */
export default function AskAssistantCard({
  aiAssistantName,
  aiInstalled,
  suggestions,
}: {
  aiAssistantName: string
  aiInstalled: boolean
  suggestions: string[]
}) {
  const [question, setQuestion] = useState('')
  const queryClient = useQueryClient()

  const { data: ragSetting } = useSystemSetting({ key: 'rag.enabled', enabled: aiInstalled })
  // Unset means on: the server treats a missing value the same way.
  const ragEnabled = !(ragSetting?.value === false || ragSetting?.value === 'false')
  const ragMutation = useMutation({
    mutationFn: (value: boolean) => api.updateSetting('rag.enabled', value),
    onMutate: async (value) => {
      await queryClient.cancelQueries({ queryKey: RAG_SETTING_KEY })
      const previous = queryClient.getQueryData(RAG_SETTING_KEY)
      queryClient.setQueryData(RAG_SETTING_KEY, { key: 'rag.enabled', value })
      return { previous }
    },
    onError: (_err, _value, context) => queryClient.setQueryData(RAG_SETTING_KEY, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: RAG_SETTING_KEY }),
  })

  const ask = (text: string) => {
    const q = text.trim()
    if (!q) return
    router.visit(`/chat?q=${encodeURIComponent(q)}`)
  }

  if (!aiInstalled) {
    return (
      <section className="rounded-2xl border border-border-subtle bg-surface-primary p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-4">
          <span className="inline-flex rounded-xl bg-desert-green-lighter p-3 text-desert-green-dark">
            <IconMessageChatbot className="size-7" stroke={1.75} />
          </span>
          <div>
            <h2 className="text-xl font-semibold text-text-primary">Set up the AI Assistant</h2>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">
              The AI Assistant answers questions and works with your documents, entirely on this
              device. It needs a one-time setup to download an AI model.
            </p>
            <Link
              href="/easy-setup"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
            >
              Start setup
            </Link>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface-primary p-6 shadow-sm sm:p-8">
      <div className="mb-4 flex items-center gap-2 text-desert-green-dark">
        <IconSparkles className="size-5" stroke={1.75} />
        <h2 className="text-lg font-semibold text-text-primary">Ask {aiAssistantName}</h2>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(question)
        }}
        className="relative"
      >
        <label htmlFor="dashboard-ask" className="sr-only">
          Your question
        </label>
        <textarea
          id="dashboard-ask"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter adds a line, matching the chat itself.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              ask(question)
            }
          }}
          rows={3}
          placeholder="Ask a question, summarize a document or draft something…"
          className="w-full resize-none rounded-xl border border-border-default bg-surface-secondary px-4 py-3 pr-14 text-text-primary placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-desert-green"
        />
        <button
          type="submit"
          disabled={!question.trim()}
          aria-label="Ask"
          className="absolute bottom-3 right-3 inline-flex size-9 items-center justify-center rounded-lg bg-desert-green text-white transition hover:bg-desert-green-dark disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconArrowUp className="size-5" />
        </button>
      </form>

      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => ask(s)}
              className="rounded-full border border-border-subtle bg-surface-secondary px-3 py-1.5 text-left text-xs text-text-secondary transition hover:border-desert-green hover:text-text-primary"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-primary">Use my knowledge base</p>
          <p className="text-xs text-text-muted">
            {ragEnabled
              ? 'Answers draw on your documents, guides and indexed library content.'
              : 'Off: answers come from the AI model alone and ignore your documents.'}
          </p>
        </div>
        <Switch
          id="dashboard-rag-toggle"
          checked={ragEnabled}
          onChange={(v) => ragMutation.mutate(v)}
        />
      </div>
    </section>
  )
}
