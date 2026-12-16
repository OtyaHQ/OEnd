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
  alternates: { canonical: 'https://otya.site' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site',
    title: 'Otya — Digital products and real-world services',
    description: 'Discover Otya products, account services and the Opoint shop in Mbirizi, Uganda.',
    images: [{ url: '/otya-release-card.jpg', width: 1200, height: 630, alt: 'Otya ecosystem' }],
  },
}

export default function HomePage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="relative overflow-hidden border-b border-black/[.05] dark:border-white/[.07]">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_12%_10%,rgba(22,119,255,.07),transparent_31%),radial-gradient(circle_at_88%_18%,rgba(0,189,235,.06),transparent_27%),radial-gradient(circle_at_68%_90%,rgba(22,119,255,.04),transparent_25%)]" />
        <div className="otya-shell relative py-12 sm:py-16 lg:py-20 grid lg:grid-cols-[1.02fr_.98fr] gap-8 items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-black/[.06] dark:border-white/[.08] px-3 py-2 text-xs font-black bg-white/55 dark:bg-white/[.03]">Otya · Built in Uganda</div>
            <h1 className="mt-7 max-w-[800px] text-[clamp(44px,7vw,84px)] font-bold tracking-[-.055em] leading-[1.04]">Technology for everyday life.<br/><span className="otya-muted">Connected by Otya.</span></h1>
            <p className="mt-7 max-w-[700px] text-base sm:text-xl leading-8 otya-muted">Otya brings practical digital products and real-world services together. Explore Omy Play, manage your account securely in Space, or visit Opoint in Mbirizi, Lwengo.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/apps" className="cosmos-button inline-flex min-h-12 items-center rounded-full px-6 text-sm font-black">Explore products</Link>
              <Link href="/shop" className="inline-flex min-h-12 items-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black bg-white/55 dark:bg-white/[.03]">Visit Opoint</Link>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs otya-muted"><span>Digital products</span><span>Physical shop in Mbirizi</span><span>Built in Uganda</span></div>
          </div>

          <div className="relative">
            <div className="absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(22,119,255,.13),transparent_65%)] blur-2xl" />
            <div className="relative rounded-[34px] border border-black/[.07] dark:border-white/[.09] bg-[color:var(--cosmos-surface)] dark:bg-white/[.035] p-4 sm:p-5 shadow-[0_30px_90px_rgba(8,11,18,.16)] backdrop-blur-xl">
              <div className="flex items-center justify-between px-2 pb-4"><div><div className="text-xs font-black otya-muted">Featured product</div><div className="mt-1 text-2xl font-black tracking-[-.04em]">Omy Play</div></div><span className="text-xs font-bold otya-muted">Watch. Enjoy.</span></div>
              <div className="mx-auto w-full overflow-hidden rounded-[26px] bg-[#071326] shadow-2xl"><Image src="/brand/otya-app-preview.svg" alt="Illustrative Omy Play interface showing its Video, Music and Me sections and local media library" width={900} height={720} priority sizes="(max-width: 1024px) 90vw, 430px" className="h-auto w-full"/></div><p className="px-2 pt-3 text-center text-[11px] otya-muted">Illustrative interface preview · not an in-app screenshot</p>
              <div className="pt-5 px-2 pb-1 flex flex-wrap gap-3"><Link href="/omy-play" className="text-sm font-black">View product →</Link><Link href="/download/omy-play" className="text-sm font-black otya-muted">Download</Link></div>
            </div>
          </div>
        </div>
      </section>

      <HomeStart />

      <section className="otya-shell py-10 sm:py-14">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="otya-kicker">Omy Play · Watch. Enjoy.</div>
            <h2 className="mt-3 text-3xl sm:text-5xl font-black tracking-[-.055em]">Your media. Your device. Your choice.</h2>
            <p className="mt-4 max-w-[680px] text-sm sm:text-base leading-7 otya-muted">Omy Play is built around local music and video playback, nearby transfer and private-by-default media handling.</p>
          </div>
          <Link href="/omy-play" className="text-sm font-black">Explore Omy Play →</Link>
        </div>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {[
            ['Video & music', 'Play audio and video already on your Android device.'],
            ['Send nearby', 'Move media directly between supported nearby devices.'],
            ['Private by default', 'Keep local media on your device unless you choose otherwise.'],
            ['Offline-first', 'Core local playback does not depend on an online music catalog.'],
          ].map(([title, detail]) => <article key={title} className="rounded-[24px] border border-black/[.07] dark:border-white/[.09] bg-[color:var(--cosmos-surface)] p-5 sm:p-6">
            <h3 className="text-base font-black">{title}</h3>
            <p className="mt-2 text-sm leading-6 otya-muted">{detail}</p>
          </article>)}
        </div>
      </section>

      <section className="otya-shell py-10 sm:py-14">
        <div className="rounded-[32px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8 lg:p-10 grid lg:grid-cols-[1fr_auto] gap-8 items-center">
          <div><div className="otya-kicker">Resources</div><h2 className="mt-3 text-3xl sm:text-5xl font-black tracking-[-.055em]">A helping hand, whenever you need it.</h2><p className="mt-4 max-w-[720px] text-sm sm:text-base leading-7 otya-muted">Find step-by-step guides and support options. Our service information page explains what you can check when something is not working.</p></div>
          <div className="flex flex-wrap lg:flex-col gap-3"><Link href="https://otya.site/docs" className="cosmos-button inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-black">Documentation</Link><Link href="https://otya.site/status" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black">Service information</Link></div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
