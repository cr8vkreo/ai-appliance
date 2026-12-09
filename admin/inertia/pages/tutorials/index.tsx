import { useMemo, useState } from 'react'
import { Head } from '@inertiajs/react'
import { IconPlus, IconSchool, IconSearch } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import PageHeader from '~/components/layout/PageHeader'
import TutorialUploadPanel from '~/components/tutorials/TutorialUploadPanel'
import { GuideCard, NON_TUTORIAL_GUIDES, TutorialCard } from '~/components/tutorials/TutorialCard'
import type { TutorialItem } from '../../../types/tutorials'

/**
 * Tutorial Center: the owner's own guides, PDFs, videos and pictures (stored in
 * storage/tutorials on this device), grouped by category, plus the built-in user guides.
 */
export default function Tutorials({
  tutorials,
  guides,
  acceptedExtensions,
}: {
  tutorials: TutorialItem[]
  guides: Array<{ title: string; slug: string }>
  acceptedExtensions: string[]
}) {
  const [search, setSearch] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const q = search.trim().toLowerCase()

  const groups = useMemo(() => {
    const matches = (t: TutorialItem) =>
      !q ||
      t.title.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      (t.description ?? '').toLowerCase().includes(q)
    const map = new Map<string, TutorialItem[]>()
    for (const t of tutorials.filter(matches)) {
      if (!map.has(t.category)) map.set(t.category, [])
      map.get(t.category)!.push(t)
    }
    return [...map.entries()]
  }, [tutorials, q])

  const categories = useMemo(() => [...new Set(tutorials.map((t) => t.category))], [tutorials])
  const userGuides = guides.filter(
    (g) => !NON_TUTORIAL_GUIDES.has(g.slug) && (!q || g.title.toLowerCase().includes(q))
  )

  return (
    <AppLayout>
      <Head title="Tutorial Center" />
      <div className="mx-auto max-w-6xl px-6 py-8">
        <PageHeader
          title="Tutorial Center"
          description="Step-by-step guides, videos and reference PDFs, stored on this device and available without an internet connection."
          actions={
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
            >
              <IconPlus className="size-4" />
              Add tutorials
            </button>
          }
        />

        {showUpload && (
          <TutorialUploadPanel
            categories={categories}
            acceptedExtensions={acceptedExtensions}
            onClose={() => setShowUpload(false)}
          />
        )}

        <div className="relative mb-8 max-w-md">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tutorials"
            aria-label="Search tutorials"
            className="w-full rounded-lg border border-border-default bg-surface-primary py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-transparent focus:outline-none focus:ring-2 focus:ring-desert-green"
          />
        </div>

        {tutorials.length === 0 && (
          <div className="mb-10 rounded-xl border border-dashed border-border-default p-8 text-center">
            <IconSchool className="mx-auto size-10 text-text-muted" stroke={1.5} />
            <h2 className="mt-3 font-semibold text-text-primary">No tutorials yet</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm text-text-secondary">
              Add your team's how-to guides, training videos and reference PDFs. They are stored on
              this device and work without an internet connection.
            </p>
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-desert-green px-4 py-2 text-sm font-medium text-white hover:bg-desert-green-dark"
            >
              <IconPlus className="size-4" />
              Add tutorials
            </button>
          </div>
        )}

        {tutorials.length > 0 && groups.length === 0 && userGuides.length === 0 && (
          <p className="mb-10 text-sm text-text-muted">No tutorials match “{search}”.</p>
        )}

        {groups.map(([category, items]) => (
          <section key={category} className="mb-10">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">
              {category}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <TutorialCard key={item.path} item={item} />
              ))}
            </div>
          </section>
        ))}

        {userGuides.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">
              User guides
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {userGuides.map((g) => (
                <GuideCard key={g.slug} title={g.title} slug={g.slug} />
              ))}
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  )
}
