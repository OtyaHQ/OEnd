import Link from 'next/link'
import Image from 'next/image'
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
      <section className="otya-shell py-14 sm:py-20">
        <div data-otya-enter className="max-w-[820px]">
          <div className="otya-kicker">Otya ecosystem</div>
          <h1 className="mt-3 text-[clamp(42px,7vw,78px)] font-black tracking-[-.065em] leading-[.95]">Your media. Your account. Your local shop.</h1>
          <p className="mt-5 max-w-[720px] text-base sm:text-xl leading-8 otya-muted">Omy Play is our public media app for people around the world. Manage your Otya account in Space or visit our physical shop in Uganda.</p>
        </div>
      </section>

      <section className="otya-shell pb-16 sm:pb-24 grid gap-4">
        <article data-otya-card className="overflow-hidden rounded-[32px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] grid lg:grid-cols-[.95fr_1.05fr] items-center">
          <div className="p-7 sm:p-10 lg:p-12">
            <div className="flex items-center gap-3"><OtyaBrandMark product="omy-play" size={44}/><div><div className="text-xs font-black otya-muted">Android</div><h2 className="text-3xl sm:text-4xl font-black tracking-[-.05em]">Omy Play</h2></div></div>
            <p className="mt-5 max-w-[620px] text-sm sm:text-base leading-7 otya-muted">Offline-first local music and video playback, nearby Send, Private media and practical media tools.</p>
            <div className="mt-7 flex flex-wrap gap-3"><Link href="/omy-play" className="cosmos-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black">Explore Omy Play</Link><Link href="/download/omy-play" className="inline-flex min-h-11 items-center rounded-full border border-black/[.08] dark:border-white/[.10] px-5 text-sm font-black">Download</Link></div>
          </div>
          <figure className="m-3 sm:m-4 overflow-hidden rounded-[26px] bg-[#071326] p-3">
            <Image src="/brand/otya-app-preview.svg" alt="Illustrative Omy Play interface showing local music and video" width={900} height={720} sizes="(max-width: 1023px) 90vw, 48vw" className="h-auto w-full"/>
            <figcaption className="px-3 pb-2 text-xs text-white/70">Illustrative interface preview</figcaption>
          </figure>
        </article>

        <div className="grid md:grid-cols-2 gap-4">
          <article data-otya-card className="rounded-[28px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-7 sm:p-8">
            <OtyaBrandMark product="oid" size={44}/>
            <h2 className="mt-4 text-2xl sm:text-3xl font-black tracking-[-.045em]">Otya Account</h2>
            <p className="mt-3 text-sm leading-7 otya-muted">Manage your identity, security, devices and connected applications in Space. Company applications appear only when your account has the required access.</p>
            <Link href="https://space.otya.site" className="mt-6 inline-flex min-h-11 items-center text-sm font-black">Open Space →</Link>
          </article>

        <article data-otya-card className="overflow-hidden rounded-[30px] border border-black/[.07] dark:border-white/[.09] bg-[color:var(--cosmos-surface)] p-7 sm:p-8 flex flex-col gap-5 items-start">
          <div>
            <div className="otya-kicker">Physical shop · Mbirizi, Lwengo</div>
            <div className="mt-3 flex items-center gap-3"><OtyaBrandMark product="opoint" size={44}/><h2 className="text-3xl sm:text-4xl font-black tracking-[-.055em]">Opoint</h2></div>
            <p className="mt-4 max-w-[720px] text-sm sm:text-base leading-7 otya-muted">Phones and accessories, electronics, and mobile-money agency services at our physical shop in the Old Market area of Mbirizi. Check availability before visiting.</p>
            <p className="mt-4 text-xs otya-muted">This is an in-person shop, not an online checkout.</p>
          </div>
          <Link href="/shop" className="cosmos-button inline-flex min-h-12 items-center justify-center rounded-full px-6 text-sm font-black">Visit Opoint ↗</Link>
        </article>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}


