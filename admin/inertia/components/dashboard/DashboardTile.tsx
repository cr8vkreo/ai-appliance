import { Link } from '@inertiajs/react'
import { IconArrowRight, IconExternalLink } from '@tabler/icons-react'
import classNames from '~/lib/classNames'

/** The card frame every Dashboard tile shares: icon, title, an optional "view" link and a body. */
export default function DashboardTile({
  title,
  icon: Icon,
  href,
  linkLabel = 'Open',
  external = false,
  className,
  children,
}: {
  title: string
  icon: React.ElementType
  href?: string
  linkLabel?: string
  external?: boolean
  className?: string
  children: React.ReactNode
}) {
  const linkClass =
    'inline-flex items-center gap-1 text-sm font-medium text-desert-green hover:text-desert-green-dark'
  return (
    <section
      className={classNames(
        'flex flex-col rounded-xl border border-border-subtle bg-surface-primary p-5 shadow-sm',
        className
      )}
    >
      <header className="mb-4 flex items-center gap-2.5">
        <span className="inline-flex rounded-lg bg-desert-green-lighter p-2 text-desert-green-dark">
          <Icon className="size-5" stroke={1.75} />
        </span>
        <h2 className="font-semibold text-text-primary">{title}</h2>
      </header>
      <div className="flex-1">{children}</div>
      {href && (
        <footer className="mt-4 border-t border-border-subtle pt-3">
          {external ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {linkLabel}
              <IconExternalLink className="size-4" />
            </a>
          ) : (
            <Link href={href} className={linkClass}>
              {linkLabel}
              <IconArrowRight className="size-4" />
            </Link>
          )}
        </footer>
      )}
    </section>
  )
}

export type Health = 'ok' | 'warn' | 'error' | 'unknown'

const DOT: Record<Health, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  error: 'bg-red-500',
  unknown: 'bg-slate-400',
}

/** A small colored dot with an accessible label. */
export function StatusDot({ health, label }: { health: Health; label: string }) {
  return (
    <span
      className={classNames('inline-block size-2.5 shrink-0 rounded-full', DOT[health])}
      role="img"
      aria-label={label}
      title={label}
    />
  )
}

/** A muted placeholder line shown while a tile's data loads. */
export function TileSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-surface-secondary" />
      ))}
    </div>
  )
}

/** "3 minutes ago" style wording for recent timestamps; falls back to a date. */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString()
}
