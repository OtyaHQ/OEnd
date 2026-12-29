import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'
import { PUBLIC_OPERATOR } from '@/lib/public-operator'

export const metadata: Metadata = {
  title: 'Company and ecosystem',
  description: 'Learn about Otya, its current individual operator Peter Katabira, customer services and our physical shop in Uganda.',
  alternates: { canonical: 'https://otya.site/company/' },
}

const products = [
  { name: 'Otya app', description: 'Customer services and support', icon: undefined, href: '/apps' },
  { name: 'Otya shop', description: 'In-person retail and agency services', icon: undefined, href: '/shop' },
  { name: 'Support', description: 'Contact and official help', icon: undefined, href: '/help' },
] as const

const principles = [
  ['Useful before impressive', 'Products should solve a clear everyday problem before adding complexity.'],
  ['Secure by default', 'Identity, permissions, private data and production operations are protected on the server, not by UI assumptions.'],
  ['Fast on ordinary devices', 'Interfaces should remain responsive on real mobile hardware and variable network conditions.'],
  ['Clear product boundaries', 'Otya is the public umbrella brand. Otya Holdings Limited is the intended parent entity and is currently in the URSB registration process. Each Otya product retains a clear role and data boundary.'],
] as const

export default function CompanyPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main tabIndex={-1} id="main-content" className="scroll-mt-20 flex-1">
      <section className="otya-shell py-16 sm:py-24">
        <div data-otya-enter className="max-w-[900px]">
          <div className="otya-kicker">Otya · Built in Uganda</div>
          <h1 className="mt-4 text-[clamp(44px,7vw,84px)] font-black tracking-[-.065em] leading-[.94]">Practical technology, built with care.</h1>
          <p className="mt-6 max-w-[720px] text-base sm:text-xl leading-8 otya-muted">Otya builds useful technology and provides real-world services from Uganda. Our customer-facing Otya experience connects people to services and support; our business-management systems support our own company.</p>
        </div>
      </section>

      <section className="otya-shell py-10 sm:py-14" aria-label="Otya services and information">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {products.map((product) => <Link href={product.href} key={product.name} data-otya-card className="rounded-[22px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-4 sm:p-5 flex flex-col items-center text-center">
            <OtyaBrandMark product={product.icon} label={product.name} size={64}/>
            <h2 className="mt-3 text-sm sm:text-base font-black">{product.name}</h2>
            <p className="mt-1 text-xs otya-muted">{product.description}</p>
          </Link>)}
        </div>
      </section>

      <section className="border-y border-black/[.05] dark:border-white/[.07] bg-black/[.018] dark:bg-white/[.018]">
        <div className="otya-shell py-14 sm:py-20 grid md:grid-cols-2 gap-4">
          {principles.map(([title, text]) => <article key={title} data-otya-card className="rounded-[26px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8">
            <h2 className="text-xl sm:text-2xl font-black tracking-[-.035em]">{title}</h2>
            <p className="mt-3 text-sm sm:text-base leading-7 otya-muted">{text}</p>
          </article>)}
        </div>
      </section>

      <section id="operator" className="otya-shell py-10 sm:py-14" aria-labelledby="operator-title">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Person',
          '@id': PUBLIC_OPERATOR.url,
          name: PUBLIC_OPERATOR.name,
          url: PUBLIC_OPERATOR.url,
          description: 'Current individual operator of Otya services that are operated in an individual capacity.',
        }) }} />
        <div className="otya-operator-card">
          <span className="otya-operator-initials" aria-hidden="true">PK</span>
          <div>
            <h2 id="operator-title" className="text-2xl sm:text-3xl font-black tracking-[-.04em]">{PUBLIC_OPERATOR.name}</h2>
            <p className="mt-1 text-sm font-bold">{PUBLIC_OPERATOR.role} · Otya</p>
            <p className="mt-3 max-w-[660px] text-sm sm:text-base leading-7 otya-muted">Peter Katabira is the current individual operator for Otya services contracted in an individual capacity. Otya remains our public brand. For business enquiries, use our official contact channels.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/contact" className="cosmos-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Contact Otya</Link>
              <Link href="/press" className="otya-quiet-button inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold">Press &amp; media</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="otya-shell py-14 sm:py-20">
        <div className="grid lg:grid-cols-[1fr_.9fr] gap-8 items-start">
          <div>
            <div className="otya-kicker">Based in Uganda</div>
            <h2 className="mt-3 text-3xl sm:text-5xl font-black tracking-[-.055em]">Build locally. Design for real-world use.</h2>
            <p className="mt-4 max-w-[680px] text-sm sm:text-base leading-7 otya-muted">Our customer experience is designed for ordinary mobile devices and real-world service needs. Our internal Atlas workspace supports our own staff; these systems are not public software subscriptions.</p>
          </div>
          <div className="rounded-[28px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8">
            <div className="text-sm font-black">Otya Holdings Limited</div>
            <p className="mt-2 text-xs leading-6 otya-muted">Intended parent entity · URSB registration in progress. Until incorporation and formal account transfers are complete, provider and merchant accounts remain with their verified individual holders.</p>
            <div className="mt-4 grid gap-3 text-sm">
              <Link href="/apps" className="font-bold">App information →</Link>
              <Link href="/developers" className="font-bold">Developer resources →</Link>
              <Link href="https://otya.site/docs" className="font-bold">Documentation →</Link>
              <Link href="/contact" className="font-bold">Contact →</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}


