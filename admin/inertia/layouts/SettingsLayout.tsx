import {
  IconAdjustments,
  IconArrowBigUpLines,
  IconBox,
  IconChartBar,
  IconCode,
  IconDashboard,
  IconFolder,
  IconGavel,
  IconHeart,
  IconMapRoute,
  IconMovie,
  IconSettings,
  IconWand,
  IconZoom,
} from '@tabler/icons-react'
import { usePage } from '@inertiajs/react'
import AppShell from '~/layouts/AppShell'
import SectionNav, { SectionNavGroup } from '~/components/layout/SectionNav'
import { getServiceLink } from '~/lib/navigation'
import useServiceInstalledStatus from '~/hooks/useServiceInstalledStatus'
import useCreatorPacks from '~/hooks/useCreatorPacks'
import { useSystemSetting } from '~/hooks/useSystemSetting'
import { SERVICE_NAMES } from '../../constants/service_names'

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { aiAssistantName } = usePage<{ aiAssistantName: string }>().props
  const aiAssistantInstallStatus = useServiceInstalledStatus(SERVICE_NAMES.OLLAMA)
  // Only show the Creator Packs entry on builds that can actually install packs
  // (release-injected key present) — a fork built from source has no key.
  const { configured: creatorPacksConfigured } = useCreatorPacks()
  // Dozzle is a management-compose container rather than a `services` row, so the
  // per-app custom_url override has nothing to attach to. Fall back to the override
  // set in Advanced settings so the link works behind a reverse proxy / local DNS.
  const { data: serviceLogsUrlSetting } = useSystemSetting({ key: 'ui.serviceLogsUrl' })

  const groups: SectionNavGroup[] = [
    {
      label: 'General',
      items: [
        ...(aiAssistantInstallStatus.isInstalled
          ? [{ name: aiAssistantName, href: '/settings/models', icon: IconWand }]
          : []),
        { name: 'Apps', href: '/supply-depot', icon: IconBox },
        { name: 'Content Explorer', href: '/settings/zim/remote-explorer', icon: IconZoom },
        { name: 'Content Manager', href: '/settings/zim', icon: IconFolder },
        ...(creatorPacksConfigured
          ? [{ name: 'Creator Packs', href: '/settings/creator-packs', icon: IconMovie }]
          : []),
        { name: 'Maps Manager', href: '/settings/maps', icon: IconMapRoute },
        { name: 'Benchmark', href: '/settings/benchmark', icon: IconChartBar },
      ],
    },
    {
      label: 'System',
      items: [
        { name: 'System', href: '/settings/system', icon: IconSettings },
        { name: 'Updates', href: '/settings/update', icon: IconArrowBigUpLines },
      ],
    },
    {
      label: 'Advanced',
      items: [
        { name: 'Advanced', href: '/settings/advanced', icon: IconAdjustments },
        {
          name: 'Service Logs & Metrics',
          href: getServiceLink('9999', serviceLogsUrlSetting?.value),
          icon: IconDashboard,
          target: '_blank',
        },
        { name: 'API Reference', href: '/reference', icon: IconCode },
        { name: 'Support the Project', href: '/settings/support', icon: IconHeart },
        { name: 'Legal Notices', href: '/settings/legal', icon: IconGavel },
      ],
    },
  ]

  return (
    <AppShell>
      <div className="flex min-h-screen flex-col xl:flex-row">
        <SectionNav title="Settings" groups={groups} />
        {children}
      </div>
    </AppShell>
  )
}
