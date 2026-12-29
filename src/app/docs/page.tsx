import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

export const metadata: Metadata = {
  title: 'Documentation | Otya',
  description: 'Official documentation for Otya accounts, shop services, security and support.',
  alternates: { canonical: 'https://otya.site/docs/' },
}

const sections = [
  {
    title: 'Get started',
    description: 'Discover Otya shop services, app information and trusted sources of help.',
    links: [['Otya services', '/apps'], ['Visit the shop', '/shop'], ['Help and troubleshooting', '/help']],
  },
  {
    title: 'Account safety',
    description: 'Keep account credentials and verification codes private. Account features belong in authorized applications, not on this information website.',
    links: [['Account help', '/help'], ['Account deletion information', '/delete-account']],
  },
  {
    title: 'Trust & operations',
    description: 'Use official support, public service status and legal information without exposing private production internals.',
    links: [['Service status', 'https://otya.site/status'], ['Privacy', '/privacy'], ['Terms', '/terms']],
  },
] as const

export default function DocumentationPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main tabIndex={-1} id="main-content" className="scroll-mt-20 flex-1">
      <section className="otya-shell py-14 sm:py-20">
        <div className="max-w-[860px]">
          <div className="otya-kicker">Documentation</div>
          <h1 className="mt-3 text-[clamp(42px,7vw,78px)] font-black tracking-[-.065em] leading-[.95]">Find the right answer without digging through the system.</h1>
          <p className="mt-5 max-w-[720px] text-base sm:text-xl leading-8 otya-muted">Official guidance for Otya products, accounts and supported services. Public documentation describes product behavior and safe user workflows; private infrastructure details stay private.</p>
        </div>
      </section>

      <section className="otya-shell pb-16 sm:pb-24">
        <div className="grid md:grid-cols-2 gap-4">
          {sections.map(section => <article key={section.title} className="rounded-[26px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8">
            <h2 className="text-2xl font-black tracking-[-.04em]">{section.title}</h2>
            <p className="mt-3 text-sm leading-7 otya-muted">{section.description}</p>
            <div className="mt-6 grid gap-2.5">{section.links.map(([label, href]) => <Link key={label} href={href} className="text-sm font-black">{label} →</Link>)}</div>
          </article>)}
        </div>

        <div className="mt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-[24px] border border-black/[.06] dark:border-white/[.08] p-5 sm:p-6">
          <div><div className="font-black">Still need help?</div><p className="mt-1 text-sm otya-muted">Contact our human support team.</p></div>
          <div className="flex flex-wrap gap-3"><Link href="/help" className="inline-flex min-h-10 items-center rounded-full border border-black/[.08] dark:border-white/[.10] px-4 text-sm font-black">Support</Link></div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}

