import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { SUPPORT_TOPICS } from '@/lib/public-support.mjs'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Otya support',
  description: 'Official Otya assistance without an account or app.',
  alternates: { canonical: 'https://otya.site/help/o/' },
}
export default function OSupportPage() {
  return <div className="min-h-screen flex flex-col">
    <SiteNav />
    <main className="otya-reading flex-1 py-10">
      <h1 className="text-3xl font-black">O support</h1>
      <p className="mt-3 otya-muted">Choose a topic for official guidance. No account or app is needed.</p>
      <div className="mt-6 grid gap-3">
        {SUPPORT_TOPICS.map(topic => <details key={topic.id} className="otya-catalog-card">
          <summary className="font-bold cursor-pointer">{topic.title}</summary>
          <p className="mt-3 leading-7">{topic.answer}</p>
        </details>)}
      </div>
      <a className="cosmos-button mt-6 inline-flex rounded-full px-6 py-3 font-bold" href="mailto:support@otya.site">Contact Otya</a>
    </main>
    <SiteFooter />
  </div>
}
