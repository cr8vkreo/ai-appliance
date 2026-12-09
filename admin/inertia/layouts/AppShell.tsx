import { useState } from 'react'
import { Link, usePage } from '@inertiajs/react'
import { Dialog, DialogBackdrop, DialogPanel } from '@headlessui/react'
import {
  IconBooks,
  IconBrain,
  IconBug,
  IconFileText,
  IconLayoutDashboard,
  IconMenu2,
  IconMessageChatbot,
  IconSchool,
  IconSettings,
  IconX,
} from '@tabler/icons-react'
import classNames from '~/lib/classNames'
import { BRAND } from '~/lib/brand'
import ThemeToggle from '~/components/ThemeToggle'
import DebugInfoModal from '~/components/DebugInfoModal'
import { UsePageProps } from '../../types/system'

type NavItem = {
  name: string
  href: string
  icon: React.ElementType
  /** Decides whether this item is the active one for the current URL. */
  match: (path: string, search: URLSearchParams) => boolean
}

const isKnowledgeBaseView = (path: string, search: URLSearchParams) =>
  path === '/knowledge-base' || (path === '/chat' && search.get('knowledge_base') === 'true')

export const PRIMARY_NAV: NavItem[] = [
  {
    name: 'Dashboard',
    href: '/home',
    icon: IconLayoutDashboard,
    match: (p) => p === '/home' || p === '/',
  },
  {
    name: 'AI Assistant',
    href: '/chat',
    icon: IconMessageChatbot,
    match: (p, s) => p.startsWith('/chat') && !isKnowledgeBaseView(p, s),
  },
  {
    name: 'Knowledge Base',
    href: '/knowledge-base',
    icon: IconBrain,
    match: isKnowledgeBaseView,
  },
  {
    name: 'Documents',
    href: '/documents',
    icon: IconFileText,
    match: (p) => p.startsWith('/documents'),
  },
  {
    name: 'Tutorial Center',
    href: '/tutorials',
    icon: IconSchool,
    match: (p) => p.startsWith('/tutorials') || p.startsWith('/docs'),
  },
  {
    name: 'Offline Library',
    href: '/library',
    icon: IconBooks,
    match: (p) => p.startsWith('/library'),
  },
  {
    name: 'Settings',
    href: '/settings/system',
    icon: IconSettings,
    match: (p) => p.startsWith('/settings') || p.startsWith('/supply-depot'),
  },
]

function useCurrentLocation() {
  // Inertia's page.url updates on every client-side visit, so the active item stays in sync.
  const { url } = usePage()
  const [path, query = ''] = url.split('?')
  return { path, search: new URLSearchParams(query) }
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { appVersion } = usePage().props as unknown as UsePageProps
  const { path, search } = useCurrentLocation()
  const [debugOpen, setDebugOpen] = useState(false)

  return (
    <div className="flex h-full flex-col bg-surface-primary border-r border-border-subtle">
      <Link
        href="/home"
        onClick={onNavigate}
        className="flex items-center gap-3 px-5 h-16 shrink-0 border-b border-border-subtle"
      >
        <img src={BRAND.logo} alt="" className="h-8 w-8" />
        <span className="text-base font-semibold tracking-tight text-text-primary">
          {BRAND.name}
        </span>
      </Link>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
        <ul role="list" className="space-y-1">
          {PRIMARY_NAV.map((item) => {
            const active = item.match(path, search)
            return (
              <li key={item.name}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={classNames(
                    active
                      ? 'bg-desert-green-lighter text-desert-green-dark'
                      : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary',
                    'group flex items-center gap-x-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors'
                  )}
                >
                  <item.icon
                    aria-hidden="true"
                    className={classNames(
                      'size-5 shrink-0',
                      active ? 'text-desert-green-dark' : 'text-text-muted group-hover:text-text-primary'
                    )}
                    stroke={1.75}
                  />
                  {item.name}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="border-t border-border-subtle px-4 py-3 flex items-center justify-between gap-2">
        <ThemeToggle />
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span title="App version">v{appVersion}</span>
          <button
            type="button"
            onClick={() => setDebugOpen(true)}
            className="rounded p-1 hover:bg-surface-secondary hover:text-text-primary cursor-pointer"
            title="Debug info"
            aria-label="Debug info"
          >
            <IconBug className="size-4" />
          </button>
        </div>
      </div>
      <DebugInfoModal open={debugOpen} onClose={() => setDebugOpen(false)} />
    </div>
  )
}

export default function AppShell({
  children,
  fullHeight = false,
}: {
  children: React.ReactNode
  /**
   * Content fills exactly the viewport height and handles its own scrolling
   * (e.g. the AI Assistant chat). Otherwise the page scrolls normally.
   */
  fullHeight?: boolean
}) {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-desert-sand">
      {/* Mobile drawer */}
      <Dialog open={mobileOpen} onClose={setMobileOpen} className="relative z-50 lg:hidden">
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-slate-900/40 transition-opacity duration-200 data-[closed]:opacity-0"
        />
        <div className="fixed inset-0 flex">
          <DialogPanel
            transition
            className="relative flex w-72 max-w-[85vw] transform transition duration-200 ease-out data-[closed]:-translate-x-full"
          >
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-[-3rem] top-3 p-2 text-white"
            >
              <span className="sr-only">Close menu</span>
              <IconX className="size-6" />
            </button>
            <div className="w-full">
              <SidebarContent onNavigate={() => setMobileOpen(false)} />
            </div>
          </DialogPanel>
        </div>
      </Dialog>

      {/* Desktop sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:z-40 lg:flex lg:w-64 lg:flex-col">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border-subtle bg-surface-primary px-4 lg:hidden">
        <button type="button" onClick={() => setMobileOpen(true)} className="-m-2 p-2 text-text-secondary">
          <span className="sr-only">Open menu</span>
          <IconMenu2 className="size-6" />
        </button>
        <img src={BRAND.logo} alt="" className="h-7 w-7" />
        <span className="font-semibold text-text-primary">{BRAND.name}</span>
      </div>

      <div className={classNames('lg:pl-64', fullHeight ? 'h-[calc(100dvh-3.5rem)] lg:h-screen' : undefined)}>
        <div className={classNames(fullHeight ? "h-full" : "min-h-screen")}>{children}</div>
      </div>
    </div>
  )
}
