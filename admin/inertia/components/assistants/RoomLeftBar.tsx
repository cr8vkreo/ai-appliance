import classNames from '~/lib/classNames'
import type { PinnedBudget } from '../../../types/assistant'

/**
 * How much of the model's reading room the instructions and pinned documents
 * take, and how much is left for the question, the conversation and passages.
 */
export default function RoomLeftBar({
  budget,
  loading,
  compact = false,
}: {
  budget: PinnedBudget | null
  loading?: boolean
  compact?: boolean
}) {
  if (!budget) {
    return loading ? <p className="text-sm text-text-muted">Working out the room left…</p> : null
  }
  const used = Math.min(1, budget.usedFraction)
  const tone =
    budget.level === 'over' ? 'bg-red-500' : budget.level === 'warn' ? 'bg-amber-500' : 'bg-desert-green'
  return (
    <div data-testid="room-left" data-level={budget.level}>
      {!compact && (
        <div className="mb-1 flex items-baseline justify-between text-sm">
          <span className="font-medium text-text-primary">Room left for the conversation</span>
          <span
            className={classNames(
              'font-semibold',
              budget.level === 'over' ? 'text-red-600' : budget.level === 'warn' ? 'text-amber-600' : 'text-text-primary'
            )}
          >
            {Math.round(budget.roomLeftFraction * 100)}%
          </span>
        </div>
      )}
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-surface-secondary ring-1 ring-inset ring-border-subtle"
        role="meter"
        aria-label="Share of the model's room used by instructions and pinned documents"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(used * 100)}
      >
        <div className={classNames('h-full rounded-full transition-all', tone)} style={{ width: `${Math.max(2, used * 100)}%` }} />
      </div>
      <p
        className={classNames(
          'mt-1.5 text-sm',
          budget.level === 'over' ? 'text-red-600' : budget.level === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-text-secondary'
        )}
      >
        {budget.message}
      </p>
      {!compact && (
        <p className="mt-0.5 text-xs text-text-muted">Measured for {budget.model}.</p>
      )}
    </div>
  )
}
