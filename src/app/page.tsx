import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { HomeStart } from '@/components/HomeStart'
import Image from 'next/image'

export const metadata: Metadata = {
  title: 'Otya — Digital products and real-world services',
  description: 'Discover Otya digital products, secure account services and Opoint in-person shop services in Uganda.',
  keywords: ['Otya', 'Opoint', 'Omy Play', 'Otya ecosystem', 'Mbirizi electronics shop', 'mobile money agency Mbirizi', 'Uganda technology'],
  alternates: { canonical: 'https://otya.site/' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site/',
    title: 'Otya — Digital products and real-world services',
    description: 'Discover Otya products, account services and the Opoint shop in Mbirizi, Uganda.',
    images: [{ url: '/otya-release-card.jpg', width: 1200, height: 630, alt: 'Otya ecosystem' }],
  },
}

export default function HomePage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-home-hero relative overflow-hidden border-b otya-divider">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_12%_10%,rgba(22,119,255,.07),transparent_31%),radial-gradient(circle_at_88%_18%,rgba(0,189,235,.06),transparent_27%),radial-gradient(circle_at_68%_90%,rgba(22,119,255,.04),transparent_25%)]" />
        <div className="otya-shell relative py-10 sm:py-16 lg:py-20 grid lg:grid-cols-[1fr_1fr] gap-8 lg:gap-14 items-center">
          <div>
            <p className="otya-kicker">Built in Uganda</p>
            <h1 className="mt-4 max-w-[680px] text-[clamp(32px,5.7vw,74px)] font-bold tracking-[-.055em] leading-[1.06]">One ecosystem.<br/><span className="cosmos-gradient-text">Endless possibilities.</span></h1>
            <p className="mt-5 max-w-[540px] text-base sm:text-lg leading-7 otya-muted">Meet Otya, a connected product and services ecosystem built in Uganda. Your media, account and everyday shop services.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/download/omy-play" className="cosmos-button inline-flex min-h-12 items-center rounded-full px-6 text-sm font-black">Download Omy Play</Link>
              <Link href="/apps" className="otya-quiet-button inline-flex min-h-12 items-center rounded-full px-5 text-sm font-bold">Explore products</Link>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(22,119,255,.13),transparent_65%)] blur-2xl" />
            <div className="relative rounded-[28px] border otya-divider bg-[color:var(--cosmos-surface)] p-4 sm:p-5 shadow-[0_30px_90px_rgba(8,11,18,.16)] backdrop-blur-xl">
              <div className="flex items-center justify-between px-2 pb-4"><div><div className="text-xs font-black otya-muted">Featured product</div><div className="mt-1 text-2xl font-black tracking-[-.04em]">Omy Play</div></div><span className="text-xs font-bold otya-muted">Android</span></div>
              <div className="mx-auto w-full overflow-hidden rounded-[26px] bg-[#071326] shadow-2xl"><Image src="/brand/otya-app-preview.svg" alt="Illustrative Omy Play interface showing its Video, Music and Me sections and local media library" width={900} height={720} priority sizes="(max-width: 1024px) 90vw, 430px" className="h-auto w-full"/></div><p className="px-2 pt-3 text-center text-[11px] otya-muted">Illustrative interface preview · not an in-app screenshot</p>
              <div className="pt-5 px-2 pb-1 flex flex-wrap gap-3"><Link href="/omy-play" className="inline-flex min-h-11 items-center text-sm font-black">View product →</Link><Link href="/download/omy-play" className="inline-flex min-h-11 items-center text-sm font-black otya-muted">Download</Link></div>
            </div>
          </div>
        </div>
      </section>

      <HomeStart />

      <section className="otya-shell py-10 sm:py-14">
        <div className="rounded-[32px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8 lg:p-10 grid lg:grid-cols-[1fr_auto] gap-8 items-center">
          <div><h2 className="text-2xl sm:text-3xl font-black tracking-[-.04em]">Help and support</h2><p className="mt-4 max-w-[720px] text-sm sm:text-base leading-7 otya-muted">Find product guides, contact support or check service information.</p></div>
          <div className="flex flex-wrap lg:flex-col gap-3"><Link href="https://otya.site/docs" className="cosmos-button inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-black">Documentation</Link><Link href="/help" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-bold">Get help</Link><Link href="https://otya.site/status" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black">Service information</Link></div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}



