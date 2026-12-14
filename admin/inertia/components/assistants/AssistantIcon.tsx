import classNames from '~/lib/classNames'
import DynamicIcon, { DynamicIconName } from '~/components/DynamicIcon'
import type { AssistantType } from '../../../types/assistant'

/** An assistant's icon on a soft tile. */
export function AssistantIcon({
  icon,
  size = 'md',
  className,
}: {
  icon: string | null | undefined
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  return (
    <span
      className={classNames(
        'inline-flex shrink-0 items-center justify-center rounded-lg bg-desert-green/10 text-desert-green',
        size === 'sm' ? 'h-6 w-6' : '',
        size === 'md' ? 'h-8 w-8' : '',
        size === 'lg' ? 'h-11 w-11' : '',
        className
      )}
      aria-hidden="true"
    >
      <DynamicIcon
        icon={(icon || 'IconSparkles') as DynamicIconName}
        className={size === 'lg' ? '!size-6' : size === 'md' ? '!size-5' : '!size-4'}
      />
    </span>
  )
}

/**
 * Small type badge. Assistants carry no badge today; the "Agent" style is here
 * so agents can be shown later without a redesign. Nothing renders agents yet.
 */
export function AssistantTypeBadge({ type }: { type: AssistantType }) {
  if (type !== 'agent') return null
  return (
    <span className="rounded-full border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-300">
      Agent
    </span>
  )
}
