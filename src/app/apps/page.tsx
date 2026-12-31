import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Otya Client — App information and downloads',
  description: 'Information and approved downloads for Otya Client, the customer application.',
  alternates: { canonical: 'https://otya.site/apps/' },
}

export default function ProductsPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main tabIndex={-1} id="main-content" className="scroll-mt-20 flex-1">
      <section className="otya-shell py-10 sm:py-14">
        <div className="max-w-[820px]">
          <OtyaBrandMark label="Otya" size={64}/>
          <h1 className="otya-catalog-title mt-5">Otya Client</h1>
          <p className="mt-4 max-w-[680px] text-base sm:text-lg leading-7 otya-muted">Otya Client is the customer application for Otya. Account access, personal messages and future purchase and receipt features belong in the application. This website provides information and official downloads only.</p>
        </div>
      </section>
      <section className="otya-shell pb-12 sm:pb-16 grid gap-4 md:grid-cols-3" aria-label="App and shop information">
        <article className="otya-catalog-card flex flex-col gap-3 items-start">
          <h2 className="text-2xl font-bold">Shop &amp; services</h2>
          <p className="text-sm leading-7 otya-muted flex-1">Find phones, accessories, electronics and mobile-money agency services at our physical shop in Mbirizi, Lwengo. Purchases and transactions are in person.</p>
          <Link href="/shop" className="cosmos-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Visit the shop</Link>
        </article>
        <article className="otya-catalog-card flex flex-col gap-3 items-start">
          <h2 className="text-2xl font-bold">App availability</h2>
          <p className="text-sm leading-7 otya-muted flex-1">A verified Otya Client download is not available yet. Contact Otya for availability; use only an official published release.</p>
          <Link href="/help" className="otya-quiet-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Contact support</Link>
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
