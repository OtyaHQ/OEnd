import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

export const metadata: Metadata = {
  title: 'Omy Play retirement notice',
  description: 'Recovery and account support for existing Omy Play users.',
  alternates: { canonical: 'https://otya.site/omy-play/' },
  robots: { index: false, follow: true },
}

export default function OmyPlayPage() {
  return (
    <div className="min-h-screen flex flex-col otya-ambient">
      <SiteNav />
      <main tabIndex={-1} id="main-content" className="scroll-mt-20 flex-1 otya-shell py-12 sm:py-16">
        <section className="max-w-2xl modern-card p-6 sm:p-10">
          <h1 className="otya-catalog-title">Omy Play retirement notice</h1>
          <p className="mt-4 leading-relaxed otya-muted">Omy Play is discontinued. No new releases are planned. Keep your existing installation, local media and backups. Historical downloads are not guaranteed.</p>
          <p className="mt-4 leading-relaxed otya-muted">Otya account support remains available. Otya is a separate customer experience, not a media player update.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/help" className="cosmos-button rounded-full px-6 py-3 font-semibold">Get support</Link>
            <Link href="/" className="otya-quiet-button rounded-full px-6 py-3 font-semibold">Return to Otya</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
