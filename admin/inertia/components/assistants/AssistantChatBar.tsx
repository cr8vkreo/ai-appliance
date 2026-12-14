import { router } from '@inertiajs/react'
import { IconAlertTriangle, IconPin, IconSearch } from '@tabler/icons-react'
import classNames from '~/lib/classNames'
import { AssistantIcon } from './AssistantIcon'
import type { AssistantChatStatus } from '../../../types/assistant'

/**
 * Shown under the chat header when the chat belongs to an assistant: which
 * assistant is active, what it searches, what it always reads, and anything
 * that needs attention (a pinned document deleted, switched off or replaced,
 * or pinned text that no longer fits the model).
 */
export default function AssistantChatBar({
  status,
  loading,
}: {
  status: AssistantChatStatus | undefined
  loading: boolean
}) {
  if (!status) {
    return loading ? (
      <div className="border-b border-border-subtle bg-surface-primary px-3 py-2 text-sm text-text-muted sm:px-6">
        Loading assistant…
      </div>
    ) : null
  }
  const a = status.assistant
  const blocking = status.warnings.filter((w) => w.kind === 'too_large')
  const others = status.warnings.filter((w) => w.kind !== 'too_large')
  return (
    <div
      className="border-b border-border-subtle bg-surface-primary px-3 py-2.5 sm:px-6"
      data-testid="assistant-bar"
      aria-label={`Chatting with ${a.name}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <AssistantIcon icon={a.icon} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-semibold text-text-primary">{a.name}</span>
              {a.archived && (
                <span className="rounded bg-surface-secondary px-1.5 text-xs text-text-muted">deleted · this chat still works</span>
              )}
            </div>
            {a.description && <div className="truncate text-xs text-text-muted">{a.description}</div>}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
          <span className="inline-flex min-w-0 items-center gap-1" data-testid="assistant-searches">
            <IconSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              <span className="font-medium text-text-primary">Searches:</span> {status.searchSummary}
            </span>
          </span>
          {a.pins.length > 0 && (
            <span className="inline-flex min-w-0 items-center gap-1" title={a.pins.map((p) => p.fileName).join('\n')}>
              <IconPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="font-medium text-text-primary">Always reads:</span>{' '}
                {a.pins.map((p) => p.fileName).join(', ')}
              </span>
            </span>
          )}
          {status.budget && a.pins.length > 0 && status.budget.level !== 'over' && (
            <span className={status.budget.level === 'warn' ? 'text-amber-700 dark:text-amber-400' : ''}>
              Room left: {Math.round(status.budget.roomLeftFraction * 100)}%
            </span>
          )}
        </div>
        {!a.archived && (
          <button
            type="button"
            onClick={() => router.visit(`/assistants/${a.id}/edit`)}
            className="rounded-lg border border-border-default px-2.5 py-1 text-xs font-medium text-text-primary hover:bg-surface-secondary"
          >
            Edit assistant
          </button>
        )}
      </div>
      {(blocking.length > 0 || others.length > 0) && (
        <ul className="mt-2 space-y-1">
          {[...blocking, ...others].map((w, i) => (
            <li
              key={i}
              role={w.kind === 'too_large' ? 'alert' : undefined}
              className={classNames(
                'flex gap-1.5 rounded-md px-2 py-1 text-xs',
                w.kind === 'too_large'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
              )}
            >
              <IconAlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{w.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
