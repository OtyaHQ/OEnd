import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Otya — Digital products, services and everyday technology',
  description: 'Discover Otya digital products, Next assistant guidance, account services and Opoint shop services in Mbirizi, Uganda.',
  keywords: ['Otya', 'Omy Play', 'Next by OTYA', 'OTYA Space', 'Opoint', 'Uganda technology', 'Mbirizi services'],
  alternates: { canonical: 'https://otya.site' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site',
    title: 'Otya — Digital products and real-world services',
    description: 'Explore Otya digital products, account services and Opoint shop services in Uganda.',
    images: [{ url: '/otya-release-card.jpg', width: 1200, height: 630, alt: 'Otya digital products and services' }],
  },
}

const offerings = [
  {
    name: 'Omy Play',
    eyebrow: 'Digital product · Android',
    description: 'Play music and video already on your device, with practical tools and nearby sharing.',
    action: 'Explore Omy Play',
    href: '/omy-play',
    product: 'omy-play',
  },
  {
    name: 'Next',
    eyebrow: 'Otya assistant',
    description: 'Get Otya guidance, product information and help with supported questions.',
    action: 'Open Next',
    href: 'https://space.otya.site/ask',
    product: 'next',
  },
  {
    name: 'Opoint',
    eyebrow: 'Shop · Mbirizi, Lwengo',
    description: 'Visit the physical shop for phones, accessories, electronics and mobile-money agency services.',
    action: 'Visit the shop',
    href: '/shop',
    product: 'opoint',
  },
  {
    name: 'OTYA Space',
    eyebrow: 'Account · Security',
    description: 'Manage your Otya account, sign-in methods, devices and security settings.',
    action: 'Open Space',
    href: 'https://space.otya.site/account/',
    product: 'oid',
  },
] as const

const principles = [
  ['Useful by design', 'Each product has a clear purpose and focuses on practical everyday needs.'],
  ['Built for real conditions', 'Experiences are designed with mobile devices, variable connectivity and local use in mind.'],
  ['Clear account boundaries', 'Account access and protected actions belong behind the Otya sign-in and authorization flow.'],
] as const

export default function HomePage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="relative overflow-hidden border-b border-black/[.05] dark:border-white/[.07]">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_12%_10%,rgba(22,119,255,.08),transparent_32%),radial-gradient(circle_at_88%_18%,rgba(0,189,235,.07),transparent_28%),radial-gradient(circle_at_68%_90%,rgba(22,119,255,.045),transparent_26%)]" />
        <div className="otya-shell relative grid items-center gap-10 py-14 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:py-24">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-black/[.07] bg-white/60 px-3 py-2 text-xs font-black dark:border-white/[.09] dark:bg-white/[.035]">
              <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--cosmos-primary)]" />
              Otya ecosystem · Built in Uganda
            </div>
            <h1 className="mt-7 max-w-[760px] text-[clamp(44px,7vw,82px)] font-bold leading-[1.02] tracking-[-.06em]">
              Useful technology.<br />
              <span className="otya-muted">Connected to everyday life.</span>
            </h1>
            <p className="mt-6 max-w-[650px] text-base leading-8 otya-muted sm:text-xl">
              Meet Otya, a connected product and services ecosystem built in Uganda. Explore practical digital products, secure account services and real-world business services, or visit our shop in Mbirizi.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/apps" className="cosmos-button inline-flex min-h-12 items-center justify-center rounded-full px-6 text-sm font-black">Explore Otya</Link>
              <Link href="/company" className="inline-flex min-h-12 items-center justify-center rounded-full border border-black/[.09] bg-white/55 px-5 text-sm font-black dark:border-white/[.11] dark:bg-white/[.035]">About the company</Link>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold otya-muted">
              <span>Digital products</span>
              <span>Account services</span>
              <span>Local shop services</span>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-7 rounded-full bg-[radial-gradient(circle,rgba(22,119,255,.14),transparent_67%)] blur-2xl" />
            <div className="relative overflow-hidden rounded-[32px] border border-black/[.07] bg-[color:var(--cosmos-surface)] p-5 shadow-[0_28px_80px_rgba(8,11,18,.13)] dark:border-white/[.09] sm:p-7">
              <div className="flex items-center justify-between gap-4 border-b border-black/[.06] pb-5 dark:border-white/[.08]">
                <div>
                  <p className="text-xs font-black uppercase tracking-[.14em] otya-muted">One ecosystem</p>
                  <h2 className="mt-1 text-2xl font-black tracking-[-.045em]">Start with Otya</h2>
                </div>
                <OtyaBrandMark size={56} />
              </div>
              <div className="grid gap-2.5 pt-4">
                {offerings.map((item) => <Link key={item.name} href={item.href} className="group flex items-center gap-4 rounded-2xl border border-black/[.055] bg-black/[.018] p-3.5 transition-colors hover:border-black/[.14] hover:bg-black/[.035] dark:border-white/[.07] dark:bg-white/[.025] dark:hover:border-white/[.16] dark:hover:bg-white/[.045]">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white shadow-sm dark:bg-white/[.08]">
                    {item.product === 'next' ? <OtyaBrandMark size={36} label="Next by OTYA" /> : <OtyaBrandMark product={item.product} size={36} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-black uppercase tracking-[.1em] otya-muted">{item.eyebrow}</div>
                    <div className="mt-0.5 text-base font-black tracking-[-.02em]">{item.name}</div>
                    <p className="mt-1 text-xs leading-5 otya-muted">{item.description}</p>
                  </div>
                  <span className="shrink-0 text-sm font-black otya-muted transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
                  <span className="sr-only">{item.action}</span>
                </Link>)}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="otya-shell py-14 sm:py-20" aria-labelledby="discover-heading">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="otya-kicker">Discover Otya</p>
            <h2 id="discover-heading" className="mt-3 text-3xl font-black tracking-[-.055em] sm:text-5xl">Different needs. Clear experiences.</h2>
            <p className="mt-4 max-w-[680px] text-sm leading-7 otya-muted sm:text-base">Choose the part of Otya that is relevant to you. Each destination explains what it offers and how to get started.</p>
          </div>
          <Link href="/apps" className="inline-flex min-h-10 items-center text-sm font-black">View all products and services <span className="ml-1" aria-hidden="true">→</span></Link>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {offerings.map((item) => <article key={item.name} className="flex h-full flex-col rounded-[26px] border border-black/[.07] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.09] sm:p-7">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-black/[.035] dark:bg-white/[.055]">
                {item.product === 'next' ? <OtyaBrandMark size={36} label="Next by OTYA" /> : <OtyaBrandMark product={item.product} size={36} />}
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[.1em] otya-muted">{item.eyebrow}</p>
                <h3 className="mt-0.5 text-xl font-black tracking-[-.035em]">{item.name}</h3>
              </div>
            </div>
            <p className="mt-5 flex-1 text-sm leading-7 otya-muted">{item.description}</p>
            <Link href={item.href} className="mt-6 inline-flex min-h-10 items-center text-sm font-black">
              {item.action}<span className="ml-1" aria-hidden="true">→</span>
            </Link>
          </article>)}
        </div>
      </section>

      <section className="border-y border-black/[.05] bg-black/[.018] dark:border-white/[.07] dark:bg-white/[.018]">
        <div className="otya-shell py-14 sm:py-20">
          <div className="max-w-[760px]">
            <p className="otya-kicker">What guides the work</p>
            <h2 className="mt-3 text-3xl font-black tracking-[-.055em] sm:text-5xl">Technology should make things clearer.</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {principles.map(([title, detail], index) => <article key={title} className="rounded-[24px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:p-7">
              <div className="text-xs font-black tracking-[.12em] otya-muted">0{index + 1}</div>
              <h3 className="mt-4 text-lg font-black tracking-[-.025em]">{title}</h3>
              <p className="mt-3 text-sm leading-7 otya-muted">{detail}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section className="otya-shell py-14 sm:py-20">
        <div className="grid gap-8 rounded-[30px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center lg:p-10">
          <div>
            <p className="otya-kicker">Help and information</p>
            <h2 className="mt-3 text-3xl font-black tracking-[-.055em] sm:text-4xl">Find the right place to get help.</h2>
            <p className="mt-4 max-w-[680px] text-sm leading-7 otya-muted sm:text-base">Read product guidance, check service information or contact the support team when you need assistance.</p>
          </div>
          <div className="flex flex-wrap gap-3 lg:flex-col">
            <Link href="/docs" className="cosmos-button inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-black">Documentation</Link>
            <Link href="/status" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] px-5 text-sm font-black dark:border-white/[.11]">Service status</Link>
            <Link href="/help" className="inline-flex min-h-11 items-center justify-center rounded-full border border-black/[.08] px-5 text-sm font-black dark:border-white/[.11]">Get support</Link>
          </div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
