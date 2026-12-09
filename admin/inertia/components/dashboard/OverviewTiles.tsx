import { Link } from '@inertiajs/react'
import { NON_TUTORIAL_GUIDES, tutorialViewHref } from '~/components/tutorials/TutorialCard'
import type { TutorialItem } from '../../../types/tutorials'
import { IconActivityHeartbeat, IconBooks, IconSchool } from '@tabler/icons-react'
import type { ZimFileWithMetadata } from '../../../types/zim'
import type { SystemInformationResponse } from '../../../types/system'
import { getPrimaryDiskInfo } from '~/hooks/useDiskDisplayData'
import { percent } from '~/lib/dashboard_summary'
import { formatBytes } from '~/lib/util'
import DashboardTile, { StatusDot, TileSkeleton, type Health } from './DashboardTile'

export function OfflineLibraryTile({
  installed,
  readerUrl,
  files,
  loading,
}: {
  installed: boolean
  readerUrl: string | null
  files: ZimFileWithMetadata[]
  loading: boolean
}) {
  if (!installed) {
    return (
      <DashboardTile title="Offline Library" icon={IconBooks} href="/library" linkLabel="Learn more">
        <p className="text-sm text-text-secondary">
          Keep Wikipedia and other reference collections on this device, readable without an
          internet connection. Install the library from Settings → Apps to get started.
        </p>
      </DashboardTile>
    )
  }
  const totalBytes = files.reduce((sum, f) => sum + (f.size_bytes ?? 0), 0)
  return (
    <DashboardTile
      title="Offline Library"
      icon={IconBooks}
      href={readerUrl ?? '/library'}
      linkLabel={readerUrl ? 'Open library' : 'Library'}
      external={Boolean(readerUrl)}
    >
      {loading ? (
        <TileSkeleton />
      ) : files.length === 0 ? (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">No content downloaded yet.</p>
          <Link
            href="/settings/zim/remote-explorer"
            className="inline-flex rounded-lg border border-border-default px-3 py-1.5 text-sm font-medium text-text-primary hover:bg-surface-secondary"
          >
            Browse content
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="text-3xl font-semibold text-text-primary">{files.length}</p>
            <p className="text-sm text-text-secondary">
              {files.length === 1 ? 'collection' : 'collections'}
              {totalBytes > 0 ? ` · ${formatBytes(totalBytes, 1)}` : ''}
            </p>
          </div>
          <ul className="space-y-1 text-sm text-text-secondary">
            {files.slice(0, 3).map((f) => (
              <li key={f.name} className="truncate" title={f.title ?? f.name}>
                {f.title ?? f.name}
              </li>
            ))}
            {files.length > 3 && <li className="text-text-muted">and {files.length - 3} more</li>}
          </ul>
          <Link
            href="/settings/zim/remote-explorer"
            className="inline-block text-sm font-medium text-desert-green hover:text-desert-green-dark"
          >
            Add content
          </Link>
        </div>
      )}
    </DashboardTile>
  )
}

/** The owner's newest tutorials first, then built-in guides, up to four rows. */
export function TutorialsTile({
  docs,
  tutorials,
  loading,
}: {
  docs: Array<{ title: string; slug: string }>
  tutorials: TutorialItem[]
  loading: boolean
}) {
  const own = [...tutorials]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4)
    .map((t) => ({ key: t.path, title: t.title, href: tutorialViewHref(t.path), note: t.category }))
  const guides = docs
    .filter((d) => !NON_TUTORIAL_GUIDES.has(d.slug))
    .slice(0, 4 - own.length)
    .map((d) => ({ key: d.slug, title: d.title, href: `/docs/${d.slug}`, note: 'Guide' }))
  const rows = [...own, ...guides]
  return (
    <DashboardTile title="Tutorials" icon={IconSchool} href="/tutorials" linkLabel="Tutorial Center">
      {loading ? (
        <TileSkeleton lines={4} />
      ) : rows.length === 0 ? (
        <p className="text-sm text-text-secondary">No tutorials yet.</p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {rows.map((r) => (
            <li key={r.key}>
              <Link
                href={r.href}
                className="flex items-baseline justify-between gap-3 py-2 text-sm font-medium text-text-primary hover:text-desert-green"
              >
                <span className="truncate">{r.title}</span>
                <span className="shrink-0 text-xs font-normal text-text-muted">{r.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashboardTile>
  )
}

type HealthRow = { label: string; detail: string; health: Health }

function serviceRow(label: string, status: string | undefined, installed: boolean): HealthRow {
  if (!installed) return { label, detail: 'Not set up', health: 'unknown' }
  if (status === 'running') return { label, detail: 'Running', health: 'ok' }
  if (!status) return { label, detail: 'Checking…', health: 'unknown' }
  return { label, detail: status.charAt(0).toUpperCase() + status.slice(1), health: 'error' }
}

function usageRow(label: string, pct: number | null, warnAt: number, errorAt: number): HealthRow {
  if (pct == null) return { label, detail: 'Unknown', health: 'unknown' }
  const health: Health = pct >= errorAt ? 'error' : pct >= warnAt ? 'warn' : 'ok'
  return { label, detail: `${pct}% used`, health }
}

export function SystemHealthTile({
  ai,
  library,
  searchOnline,
  aiInstalled,
  info,
}: {
  ai: { installed: boolean; status?: string }
  library: { installed: boolean; status?: string }
  searchOnline: boolean | undefined
  aiInstalled: boolean
  info: SystemInformationResponse | undefined
}) {
  const disk = info ? getPrimaryDiskInfo(info.disk, info.fsSize) : null
  const memUsed = info ? info.mem.total - info.mem.available : null

  const rows: HealthRow[] = [
    serviceRow('AI engine', ai.status, ai.installed),
    aiInstalled
      ? {
          label: 'Knowledge search',
          detail: searchOnline === undefined ? 'Checking…' : searchOnline ? 'Running' : 'Offline',
          health: searchOnline === undefined ? 'unknown' : searchOnline ? 'ok' : 'error',
        }
      : { label: 'Knowledge search', detail: 'Not set up', health: 'unknown' },
    serviceRow('Offline library', library.status, library.installed),
    usageRow('Storage', disk ? percent(disk.totalUsed, disk.totalSize) : null, 85, 95),
    usageRow('Memory', info ? percent(memUsed, info.mem.total) : null, 90, 97),
    usageRow(
      'Processor',
      info ? Math.round(info.currentLoad.currentLoad) : null,
      85,
      101 // a busy processor is normal while the AI works; never flag it red
    ),
  ]
  const problems = rows.filter((r) => r.health === 'error').length
  const warnings = rows.filter((r) => r.health === 'warn').length

  return (
    <DashboardTile
      title="System health"
      icon={IconActivityHeartbeat}
      href="/settings/system"
      linkLabel="Details"
    >
      <p className="mb-3 text-sm font-medium text-text-primary">
        {problems > 0
          ? `${problems} ${problems === 1 ? 'problem needs' : 'problems need'} attention`
          : warnings > 0
            ? 'Running, with something to keep an eye on'
            : 'Everything is running normally'}
      </p>
      <ul className="space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-text-secondary">
              <StatusDot health={r.health} label={r.detail} />
              {r.label}
            </span>
            <span className="text-text-muted">{r.detail}</span>
          </li>
        ))}
      </ul>
    </DashboardTile>
  )
}
