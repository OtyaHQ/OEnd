import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Otya products and services',
  description: 'Explore Omy Play, manage your Otya account and find our Opoint physical shop.',
  alternates: { canonical: 'https://otya.site/apps/' },
}

export default function ProductsPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-shell py-10 sm:py-14">
        <div data-otya-enter className="max-w-[820px]">
          <h1 className="otya-catalog-title">Products and services</h1>
          <p className="mt-4 max-w-[680px] text-base sm:text-lg leading-7 otya-muted">Omy Play is our public media app for people around the world. Manage your Otya account in Space or find our shop in Uganda.</p>
        </div>
      </section>

      <section className="otya-shell pb-12 sm:pb-16 grid gap-4">
        <article data-otya-card className="otya-catalog-feature grid md:grid-cols-[1fr_auto] items-center gap-4">
          <div className="p-6 sm:p-8">
            <div className="flex items-center gap-3"><OtyaBrandMark product="omy-play" size={44}/><div><div className="text-xs font-black otya-muted">Android</div><h2 className="text-3xl sm:text-4xl font-black tracking-[-.05em]">Omy Play</h2></div></div>
            <p className="mt-5 max-w-[620px] text-sm sm:text-base leading-7 otya-muted">Offline-first local music and video playback, nearby Send, Private media and practical media tools.</p>
            <div className="mt-7 flex flex-wrap gap-3"><Link href="/omy-play" className="cosmos-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black">Explore Omy Play</Link><Link href="/download/omy-play" className="inline-flex min-h-11 items-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black">Download</Link></div>
          </div>
          <div className="otya-catalog-feature-art" aria-hidden="true"><img src="/otya-product-omy-play.webp" width={120} height={120} alt=""/></div>
        </article>

        <div className="grid md:grid-cols-2 gap-4">
          <article data-otya-card className="otya-catalog-card">
            <OtyaBrandMark product="oid" size={44}/>
            <h2 className="mt-4 text-2xl sm:text-3xl font-black tracking-[-.045em]">Otya Account</h2>
            <p className="mt-3 text-sm leading-7 otya-muted">Manage your identity, security, devices and connected applications in Space. Company applications appear only when your account has the required access.</p>
            <Link href="https://space.otya.site" className="mt-6 inline-flex min-h-11 items-center text-sm font-black">Open Space →</Link>
          </article>

        <article data-otya-card className="otya-catalog-card flex flex-col gap-4 items-start">
          <div>
            <div className="otya-kicker">Physical shop · Mbirizi, Lwengo</div>
            <div className="mt-3 flex items-center gap-3"><OtyaBrandMark product="opoint" size={44}/><h2 className="text-3xl sm:text-4xl font-black tracking-[-.055em]">Opoint</h2></div>
            <p className="mt-4 max-w-[720px] text-sm sm:text-base leading-7 otya-muted">Phones and accessories, electronics, and mobile-money agency services at our physical shop in the Old Market area of Mbirizi. Check availability before visiting.</p>
            <p className="mt-4 text-xs otya-muted">In-person services only.</p>
          </div>
          <Link href="/shop" className="cosmos-button inline-flex min-h-12 items-center justify-center rounded-full px-6 text-sm font-black">Shop details →</Link>
        </article>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}


