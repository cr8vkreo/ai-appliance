import { Link, usePage } from '@inertiajs/react'
import classNames from '~/lib/classNames'

export type SectionNavItem = {
  name: string
  href: string
  icon?: React.ElementType
  target?: string
}

export type SectionNavGroup = {
  label?: string
  items: SectionNavItem[]
}

/**
 * Secondary navigation for a section (Settings, guides): a vertical list on wide
 * screens and a horizontally scrolling tab strip on narrow ones.
 */
export default function SectionNav({ title, groups }: { title: string; groups: SectionNavGroup[] }) {
  const { url } = usePage()
  const path = url.split('?')[0]

  const linkClass = (active: boolean) =>
    classNames(
      active
        ? 'bg-desert-green-lighter text-desert-green-dark'
        : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary',
      'flex items-center gap-x-2.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors'
    )

  const renderItem = (item: SectionNavItem) => {
    const active = path === item.href
    const content = (
      <>
        {item.icon && <item.icon aria-hidden="true" className="size-4 shrink-0" stroke={1.75} />}
        {item.name}
      </>
    )
    return item.target === '_blank' ? (
      <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" className={linkClass(false)}>
        {content}
      </a>
    ) : (
      <Link key={item.href} href={item.href} className={linkClass(active)} aria-current={active ? 'page' : undefined}>
        {content}
      </Link>
    )
  }

  return (
    <>
      {/* Narrow screens: tab strip */}
      <div className="xl:hidden border-b border-border-subtle bg-surface-primary">
        <div className="px-4 pt-4 text-lg font-semibold text-text-primary">{title}</div>
        <nav className="flex gap-1 overflow-x-auto px-3 py-2" aria-label={title}>
          {groups.flatMap((g) => g.items).map(renderItem)}
        </nav>
      </div>
      {/* Wide screens: vertical list */}
      <aside className="hidden xl:block w-60 shrink-0 border-r border-border-subtle bg-surface-primary">
        <div className="sticky top-0 max-h-screen overflow-y-auto px-3 py-6">
          <h2 className="px-3 pb-4 text-lg font-semibold text-text-primary">{title}</h2>
          <nav className="space-y-5" aria-label={title}>
            {groups.map((group, i) => (
              <div key={group.label ?? i}>
                {group.label && (
                  <div className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {group.label}
                  </div>
                )}
                <div className="space-y-0.5">{group.items.map(renderItem)}</div>
              </div>
            ))}
          </nav>
        </div>
      </aside>
    </>
  )
}
