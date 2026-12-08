import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import AppShell from '~/layouts/AppShell'
import SectionNav from '~/components/layout/SectionNav'
import api from '~/lib/api'

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  const { data, isLoading } = useQuery<Array<{ title: string; slug: string }>>({
    queryKey: ['docs'],
    queryFn: () => api.listDocs(),
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  })

  const items = useMemo(() => {
    if (isLoading || !data) return []
    return data.map((doc) => ({ name: doc.title, href: `/docs/${doc.slug}` }))
  }, [data, isLoading])

  return (
    <AppShell>
      <div className="flex min-h-screen flex-col xl:flex-row bg-desert-white">
        <SectionNav title="User Guides" groups={[{ items }]} />
        {children}
      </div>
    </AppShell>
  )
}
