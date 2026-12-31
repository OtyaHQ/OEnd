import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

export const metadata: Metadata = {
  title: 'Otya — Your everyday shop in Mbirizi',
  description: 'Discover Otya, our physical shop, customer application information and support in Uganda.',
  keywords: ['Otya', 'Otya ecosystem', 'Mbirizi electronics shop', 'mobile money agency Mbirizi', 'Uganda technology'],
  alternates: { canonical: 'https://otya.site/' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site/',
    title: 'Otya — Digital products and real-world services',
    description: 'Discover Otya shop services, app information and support in Mbirizi, Uganda.',
    images: [{ url: '/otya-release-card.jpg', width: 1200, height: 630, alt: 'Otya ecosystem' }],
  },
}

export default function HomePage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main id="main-content" tabIndex={-1} className="scroll-mt-20 flex-1 otya-public-home">
      <section className="otya-shell otya-landing-hero">
        <div className="otya-landing-copy">
          <p className="otya-location-line">Mbirizi, Lwengo · Uganda</p>
          <h1>Phones, electronics and <span>everyday services.</span></h1>
          <p>Shop for the essentials and access mobile-money agency services in Mbirizi. Visit Otya in person or contact us before you travel.</p>
          <div className="otya-landing-actions">
            <Link href="/shop" className="otya-welcome-primary">Visit our shop <span aria-hidden="true">→</span></Link>
            <Link href="/contact" className="otya-welcome-secondary">Contact us</Link>
          </div>
        </div>
        <aside className="otya-visit-panel" aria-labelledby="visit-heading">
          <div className="otya-visit-brand"><img src="/brand/otya-master-mark.webp" width={72} height={72} alt="" fetchPriority="high"/><span>Otya</span></div>
          <h2 id="visit-heading">Find our shop</h2>
          <p>Old Market area<br/>Mbirizi, Lwengo District<br/>Uganda</p>
          <div className="otya-visit-note">Purchases and mobile-money services are handled in person.</div>
        </aside>
      </section>

      <section className="otya-shell otya-home-services" aria-labelledby="services-heading">
        <h2 id="services-heading">Services at Otya</h2>
        <div className="otya-service-list">
          <article><h3>Phones &amp; accessories</h3><p>Handsets, chargers, cases and everyday essentials.</p></article>
          <article><h3>Electronics</h3><p>Ask about the electronics available at our shop.</p></article>
          <article><h3>Mobile money</h3><p>Cash-in and cash-out through authorized providers.</p></article>
        </div>
        <Link className="otya-home-text-link" href="/shop">Shop location and services <span aria-hidden="true">→</span></Link>
      </section>

      <section className="otya-shell otya-home-next" aria-label="App and support">
        <article className="otya-home-next-card">
          <img src="/otya-app-icon-192.webp" width={56} height={56} alt="" loading="lazy"/>
          <div><h2>Otya app</h2><p>Learn about the customer app and check release availability.</p><Link href="/apps" className="otya-home-text-link">App information <span aria-hidden="true">→</span></Link></div>
        </article>
        <article className="otya-home-next-card">
          <div><h2>Need help?</h2><p>Find answers or contact the Otya team.</p><Link href="/help" className="otya-home-text-link">Get support <span aria-hidden="true">→</span></Link></div>
        </article>
      </section>
    </main>
    <SiteFooter />
  </div>
}
