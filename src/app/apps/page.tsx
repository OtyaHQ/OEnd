import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Otya — Customer services',
  description: 'Discover Otya shop services, learn about the Android app and contact support.',
  alternates: { canonical: 'https://otya.site/apps/' },
}

export default function ProductsPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main id="main-content" className="flex-1">
      <section className="otya-shell py-10 sm:py-14">
        <div className="max-w-[820px]">
          <OtyaBrandMark label="Otya" size={64}/>
          <h1 className="otya-catalog-title mt-5">Your Otya.</h1>
          <p className="mt-4 max-w-[680px] text-base sm:text-lg leading-7 otya-muted">Discover our shop, the Android application and support.</p>
        </div>
      </section>
      <section className="otya-shell pb-8" aria-labelledby="android-release-heading">
        <article className="otya-catalog-card">
          <h2 id="android-release-heading" className="text-2xl font-bold">Otya for Android</h2>
          <p className="mt-2 text-sm leading-7 otya-muted">The customer application is planned. A verified Android release is not available yet. The website provides shop information and support; customer sign-in will be inside the Android application.</p>
        </article>
      </section>
      <section className="otya-shell pb-12 sm:pb-16 grid gap-4 md:grid-cols-3" aria-label="Products and services">
        <article className="otya-catalog-card flex flex-col gap-3 items-start">
          <h2 className="text-2xl font-bold">Shop &amp; services</h2>
          <p className="text-sm leading-7 otya-muted flex-1">Find phones, accessories, electronics and mobile-money agency services at our physical shop in Mbirizi, Lwengo. Purchases and transactions are in person.</p>
          <Link href="/shop" className="cosmos-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Visit the shop</Link>
        </article>
        <article className="otya-catalog-card flex flex-col gap-3 items-start">
          <h2 className="text-2xl font-bold">Your account</h2>
          <p className="text-sm leading-7 otya-muted flex-1">Customer accounts are accessed inside the Otya Android application, not through this website.</p>
        </article>
        <article className="otya-catalog-card flex flex-col gap-3 items-start">
          <h2 className="text-2xl font-bold">Help &amp; support</h2>
          <p className="text-sm leading-7 otya-muted flex-1">Find answers, contact the Otya team and check service availability.</p>
          <Link href="/help" className="otya-quiet-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Get help</Link>
        </article>
      </section>
    </main>
    <SiteFooter />
  </div>
}
