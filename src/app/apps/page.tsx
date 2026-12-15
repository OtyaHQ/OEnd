import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Otya products and services',
  description: 'Explore Omy Play, Next, OTYA Space and Opoint shop services from Otya.',
  alternates: { canonical: 'https://otya.site/apps' },
}

const digitalExperiences = [
  {
    name: 'Omy Play',
    eyebrow: 'Android media',
    description: 'Play music and video stored on your device, with nearby sharing, Private media and practical tools.',
    href: '/omy-play',
    action: 'Explore Omy Play',
    icon: 'omy-play',
  },
  {
    name: 'Next',
    eyebrow: 'Otya assistant',
    description: 'Get Otya guidance and help with product information and supported questions.',
    href: 'https://space.otya.site/ask',
    action: 'Open Next',
    icon: 'next',
  },
  {
    name: 'OTYA Space',
    eyebrow: 'Account and security',
    description: 'Manage your Otya account, sign-in methods, security, devices and supported account settings.',
    href: 'https://space.otya.site',
    action: 'Open Space',
    icon: 'space',
  },
] as const

export default function ProductsPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-shell py-14 sm:py-20">
        <div className="max-w-[820px]">
          <div className="otya-kicker">Otya ecosystem</div>
          <h1 className="mt-3 text-[clamp(42px,7vw,78px)] font-black tracking-[-.065em] leading-[.95]">Products and services for everyday use.</h1>
          <p className="mt-5 max-w-[720px] text-base leading-8 otya-muted sm:text-xl">Explore Otya's customer-facing digital experiences and local shop services. Each destination explains what it does and where to get started.</p>
        </div>
      </section>

      <section className="otya-shell pb-16 sm:pb-24" aria-labelledby="digital-products-heading">
        <div className="mb-6">
          <div className="otya-kicker">Digital experiences</div>
          <h2 id="digital-products-heading" className="mt-2 text-2xl font-black tracking-[-.04em] sm:text-3xl">Choose what you need</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {digitalExperiences.map(item => <article key={item.name} className="flex h-full flex-col rounded-[26px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:p-7">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-black/[.035] dark:bg-white/[.055]">
                {item.icon === 'next'
                  ? <OtyaBrandMark size={38} label="Next by OTYA" />
                  : <OtyaBrandMark product={item.icon === 'omy-play' ? 'omy-play' : 'oid'} size={38} label={item.name} />}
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

      <section className="border-y border-black/[.05] bg-black/[.018] dark:border-white/[.07] dark:bg-white/[.018]" aria-labelledby="opoint-heading">
        <div className="otya-shell grid gap-8 py-12 sm:py-16 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="max-w-[760px]">
            <div className="otya-kicker">Physical shop · Mbirizi, Lwengo</div>
            <div className="mt-3 flex items-center gap-3">
              <OtyaBrandMark product="opoint" size={48}/>
              <h2 id="opoint-heading" className="text-3xl font-black tracking-[-.055em] sm:text-4xl">Opoint</h2>
            </div>
            <p className="mt-4 text-sm leading-7 otya-muted sm:text-base">Visit the Opoint shop in the Old Market area of Mbirizi for phones and accessories, electronics and mobile-money agency services. Availability can change, so check the shop information before travelling.</p>
            <p className="mt-3 text-xs otya-muted">Opoint is an in-person shop, not an online checkout.</p>
          </div>
          <Link href="/shop" className="cosmos-button inline-flex min-h-12 items-center justify-center rounded-full px-6 text-sm font-black">Shop location and services</Link>
        </div>
      </section>

      <section className="otya-shell pb-12 sm:pb-16" aria-labelledby="owner-workspace-heading">
        <div className="rounded-[24px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:flex sm:items-center sm:justify-between sm:gap-8 sm:p-8">
          <div className="max-w-[720px]">
            <div className="otya-kicker">Restricted access</div>
            <h2 id="owner-workspace-heading" className="mt-2 text-xl font-black tracking-[-.035em]">Private owner workspace</h2>
            <p className="mt-3 text-sm leading-7 otya-muted">O is a private owner workspace for company operations and approved actions. Access is limited to the authenticated, authorized owner and may require elevated verification. It is not a public assistant or customer support channel.</p>
          </div>
          <Link href="https://space.otya.site/admin/ai" className="mt-5 inline-flex min-h-10 shrink-0 items-center text-sm font-black sm:mt-0">Open owner workspace <span className="ml-1" aria-hidden="true">→</span></Link>
        </div>
      </section>

      <section className="otya-shell py-12 sm:py-16">
        <div className="flex flex-col gap-4 rounded-[26px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="text-xl font-black tracking-[-.035em]">Need help choosing a destination?</h2>
            <p className="mt-2 text-sm leading-6 otya-muted">Read the guides or contact Otya support for help with a product or account.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/docs" className="cosmos-button inline-flex min-h-10 items-center justify-center rounded-full px-5 text-sm font-black">Documentation</Link>
            <Link href="/help" className="inline-flex min-h-10 items-center justify-center rounded-full border border-black/[.08] px-5 text-sm font-black dark:border-white/[.11]">Get support</Link>
          </div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
