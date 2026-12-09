import { Head, Link } from '@inertiajs/react'
import { IconArrowLeft, IconDownload, IconExternalLink } from '@tabler/icons-react'
import AppLayout from '~/layouts/AppLayout'
import MarkdocRenderer from '~/components/MarkdocRenderer'
import { TYPE_META } from '~/components/tutorials/TutorialCard'
import { formatBytes } from '~/lib/util'
import type { TutorialItem } from '../../../types/tutorials'

/** One tutorial: an article, a PDF, a video or a picture. */
export default function TutorialView({
  item,
  content,
  hasOwnHeading,
  fileUrl,
}: {
  item: TutorialItem
  content: any
  hasOwnHeading: boolean
  fileUrl: string
}) {
  const { label } = TYPE_META[item.type]
  const fileName = item.path.split('/').at(-1)

  return (
    <AppLayout>
      <Head title={item.title} />
      <div className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/tutorials"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text-primary"
          >
            <IconArrowLeft className="size-4" />
            Tutorial Center
          </Link>
          <div className="flex gap-2">
            {item.type === 'pdf' && (
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-default px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-secondary"
              >
                <IconExternalLink className="size-4" />
                Open in new tab
              </a>
            )}
            <a
              href={fileUrl}
              download={fileName}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-default px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-secondary"
            >
              <IconDownload className="size-4" />
              Download
            </a>
          </div>
        </div>

        {!(item.type === 'article' && hasOwnHeading) && (
          <header className="mb-6">
            <p className="text-xs font-medium uppercase tracking-wide text-text-muted">
              {item.category} · {label} · {formatBytes(item.size, 1)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-text-primary">{item.title}</h1>
            {item.description && <p className="mt-1 text-text-secondary">{item.description}</p>}
          </header>
        )}

        {item.type === 'article' && (
          <article className="max-w-4xl">
            <MarkdocRenderer content={content} />
          </article>
        )}
        {item.type === 'pdf' && (
          <iframe
            src={fileUrl}
            title={item.title}
            className="h-[80vh] w-full rounded-xl border border-border-subtle bg-white"
          />
        )}
        {item.type === 'video' && (
          <video
            src={fileUrl}
            controls
            preload="metadata"
            className="w-full rounded-xl border border-border-subtle bg-black"
          >
            Your browser cannot play this video. Use Download to watch it in another player.
          </video>
        )}
        {item.type === 'image' && (
          <img
            src={fileUrl}
            alt={item.title}
            className="mx-auto max-h-[80vh] rounded-xl border border-border-subtle"
          />
        )}
      </div>
    </AppLayout>
  )
}
