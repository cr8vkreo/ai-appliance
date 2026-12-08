import { Link } from '@inertiajs/react'
import { IconArrowRight, IconExternalLink } from '@tabler/icons-react'

/** A clickable card that sends the user to an existing feature. */
export default function ActionCard({
  icon: Icon,
  title,
  description,
  href,
  external = false,
}: {
  icon: React.ElementType
  title: string
  description: string
  href: string
  external?: boolean
}) {
  const body = (
    <div className="group h-full rounded-xl border border-border-subtle bg-surface-primary p-5 shadow-sm transition hover:border-desert-green hover:shadow-md">
      <div className="mb-3 inline-flex rounded-lg bg-desert-green-lighter p-2 text-desert-green-dark">
        <Icon className="size-5" stroke={1.75} />
      </div>
      <h3 className="flex items-center gap-1.5 font-semibold text-text-primary">
        {title}
        {external ? (
          <IconExternalLink className="size-4 text-text-muted" />
        ) : (
          <IconArrowRight className="size-4 text-text-muted transition group-hover:translate-x-0.5" />
        )}
      </h3>
      <p className="mt-1 text-sm text-text-secondary">{description}</p>
    </div>
  )
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  ) : (
    <Link href={href}>{body}</Link>
  )
}
