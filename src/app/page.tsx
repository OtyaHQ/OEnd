import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { HomeStart } from '@/components/HomeStart'

export const metadata: Metadata = {
  title: 'Otya — Digital products and real-world services',
  description: 'Discover Otya digital products, secure account services and Otya in-person shop services in Uganda.',
  keywords: ['Otya', 'Otya ecosystem', 'Mbirizi electronics shop', 'mobile money agency Mbirizi', 'Uganda technology'],
  alternates: { canonical: 'https://otya.site/' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site/',
    title: 'Otya — Digital products and real-world services',
    description: 'Discover Otya products, account services and the Otya shop in Mbirizi, Uganda.',
    images: [{ url: '/otya-release-card.jpg', width: 1200, height: 630, alt: 'Otya ecosystem' }],
  },
}

export default function HomePage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-white focus:text-black">Skip to content</a>
    <SiteNav />
    <main id="main-content" tabIndex={-1} className="flex-1">
      <section className="otya-home-hero otya-public-hero">
        <div className="otya-shell">
          <div className="otya-welcome-panel">
            <div className="otya-welcome-copy">
              <p className="otya-welcome-eyebrow">One ecosystem. Endless possibilities.</p>
              <h1>Digital products.<br/><span className="cosmos-gradient-text">Real-world services.</span></h1>
              <p className="otya-welcome-summary">Built in Uganda for everyday life. Discover our shop, learn about the Otya app and get help — all from one place.</p>
              <div className="flex flex-wrap gap-3 mt-7">
                <Link href="/apps" className="otya-welcome-primary">Open Otya</Link>
                <Link href="/shop" className="otya-welcome-secondary">Visit our shop</Link>
              </div>
            </div>
            <div className="otya-welcome-product">
              <img src="/otya-app-icon-192.webp" width={68} height={68} alt="" className="otya-welcome-icon"/>
              <div className="otya-welcome-product-body">
                <p className="otya-welcome-eyebrow">Otya · Customer services</p>
                <h2>Here for your<br/>everyday needs.</h2>
                <p>Phones, accessories, electronics and in-person mobile-money agency services.</p>
                <Link href="/shop" className="otya-welcome-link">Explore shop services <span aria-hidden="true">→</span></Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <HomeStart />

      <section className="otya-shell pb-10 sm:pb-14">
        <div className="otya-support-band grid lg:grid-cols-[1fr_auto] gap-5 items-center">
          <div><h2 className="text-2xl sm:text-3xl font-black tracking-[-.04em]">Help and support</h2><p className="mt-4 max-w-[720px] text-sm sm:text-base leading-7 otya-muted">Find product guides, contact support or check service information.</p></div>
          <div className="flex flex-wrap gap-2"><Link href="https://otya.site/docs" className="otya-quiet-button inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold">Documentation</Link><Link href="/help" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-bold">Get help</Link><Link href="https://otya.site/status" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black">Service information</Link></div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
