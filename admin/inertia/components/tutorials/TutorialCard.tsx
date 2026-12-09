import { useState } from 'react'
import { Link, router } from '@inertiajs/react'
import {
  IconBook,
  IconFileText,
  IconFileTypePdf,
  IconPhoto,
  IconPlayerPlay,
  IconTrash,
} from '@tabler/icons-react'
import type { TutorialItem, TutorialType } from '../../../types/tutorials'
import api from '~/lib/api'
import { formatBytes } from '~/lib/util'

export const TYPE_META: Record<TutorialType, { label: string; icon: React.ElementType }> = {
  article: { label: 'Guide', icon: IconFileText },
  pdf: { label: 'PDF', icon: IconFileTypePdf },
  video: { label: 'Video', icon: IconPlayerPlay },
  image: { label: 'Picture', icon: IconPhoto },
}

// Built-in guides that are reference material rather than how-tos.
export const NON_TUTORIAL_GUIDES = new Set(['release-notes', 'api-reference', 'about'])

export function tutorialViewHref(path: string) {
  return '/tutorials/view/' + path.split('/').map(encodeURIComponent).join('/')
}

const cardClass =
  'group flex h-full items-start gap-3 rounded-xl border border-border-subtle bg-surface-primary p-4 shadow-sm transition hover:border-desert-green hover:shadow-md'

export function TutorialCard({ item }: { item: TutorialItem }) {
  const { label, icon: Icon } = TYPE_META[item.type]
  // Deleting is permanent, so the trash icon arms a confirm first.
  const [confirming, setConfirming] = useState(false)

  const remove = async () => {
    const res = await api.deleteTutorial(item.path)
    setConfirming(false)
    if (res?.success) router.reload({ only: ['tutorials'] })
  }

  return (
    <div className="group relative">
      <Link href={tutorialViewHref(item.path)} className={cardClass}>
        <span className="inline-flex shrink-0 rounded-lg bg-desert-green-lighter p-2 text-desert-green-dark">
          <Icon className="size-5" stroke={1.75} />
        </span>
        <span className="min-w-0 pr-6">
          <span className="block font-medium text-text-primary">{item.title}</span>
          {item.description && (
            <span className="mt-0.5 line-clamp-2 block text-sm text-text-secondary">
              {item.description}
            </span>
          )}
          <span className="mt-1 block text-xs text-text-muted">
            {label} · {formatBytes(item.size, 1)}
          </span>
        </span>
      </Link>
      <div className="absolute right-2 top-2">
        {confirming ? (
          <span className="flex items-center gap-1 rounded-lg bg-surface-primary p-1 shadow">
            <button
              type="button"
              onClick={remove}
              className="rounded bg-desert-red px-2 py-1 text-xs font-medium text-white hover:brightness-110"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded border border-border-default px-2 py-1 text-xs text-text-secondary hover:bg-surface-secondary"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`Delete ${item.title}`}
            className="rounded p-1 text-text-muted transition hover:bg-surface-secondary hover:text-desert-red focus:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
          >
            <IconTrash className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}

export function GuideCard({ title, slug }: { title: string; slug: string }) {
  return (
    <Link href={`/docs/${slug}`} className={cardClass}>
      <span className="inline-flex shrink-0 rounded-lg bg-surface-secondary p-2 text-text-secondary">
        <IconBook className="size-5" stroke={1.75} />
      </span>
      <span className="min-w-0">
        <span className="block font-medium text-text-primary">{title}</span>
        <span className="mt-1 block text-xs text-text-muted">Built-in guide</span>
      </span>
    </Link>
  )
}
