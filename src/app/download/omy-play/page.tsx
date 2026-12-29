import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

export const metadata: Metadata = {
  title: 'Omy Play legacy download support',
  description: 'Help with existing installations of the discontinued Omy Play app.',
  alternates: { canonical: 'https://otya.site/download/omy-play/' },
  robots: { index: false, follow: true },
}

export default function DownloadOmyPlayPage() {
  return (
    <div className="min-h-screen flex flex-col otya-ambient">
      <SiteNav />
      <main tabIndex={-1} id="main-content" className="scroll-mt-20 flex-1 otya-shell py-12 sm:py-16">
        <section className="max-w-2xl modern-card p-6 sm:p-10">
          <h1 className="otya-catalog-title">Omy Play legacy download support</h1>
          <p className="mt-4 leading-relaxed otya-muted">Omy Play has been discontinued. No public download is offered on this page. Keep your existing installation and local backups. Contact Otya support for recovery assistance.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/help" className="cosmos-button rounded-full px-6 py-3 font-semibold">Get support</Link>
            <Link href="/omy-play/" className="otya-quiet-button rounded-full px-6 py-3 font-semibold">Retirement information</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
