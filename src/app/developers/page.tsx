import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'Developers & Partners | Otya',
  description: 'Product guidance and contact information for developers, integration partners and organisations working with Otya.',
  alternates: { canonical: 'https://otya.site/developers' },
}

const resources = [
  ['Product documentation', 'Learn how Otya products work, how accounts are used and which customer-facing features are supported.', '/docs'],
  ['Service status', 'Check the availability of public Otya services and see customer-facing service notices.', '/status'],
  ['Security reporting', 'Find safe guidance for reporting a security concern without sharing credentials or sensitive customer information.', '/help'],
  ['Partnership enquiries', 'Contact Otya to discuss a supported product integration, partnership or technical collaboration.', '/help#contact'],
] as const

export default function DevelopersPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-shell py-16 sm:py-24">
        <div className="max-w-[900px]">
          <div className="flex items-center gap-3"><OtyaBrandMark size={44} label="Otya"/><div><div className="otya-kicker">Developers & partners</div><div className="text-xs font-bold otya-muted">Build with Otya.</div></div></div>
          <h1 className="mt-4 text-[clamp(44px,7vw,82px)] font-black tracking-[-.065em] leading-[.94]">Build against clear, supported product behaviour.</h1>
          <p className="mt-6 max-w-[760px] text-base sm:text-xl leading-8 otya-muted">Otya publishes product guidance and works with approved partners on supported integrations. Public documentation explains the features available to customers. Integration access is reviewed for each use case rather than exposing unrestricted access to internal systems.</p>
        </div>
      </section>

      <section className="otya-shell pb-16 sm:pb-24">
        <div className="grid md:grid-cols-2 gap-4">
          {resources.map(([title, text, href]) => <Link key={title} href={href} className="group rounded-[26px] border border-black/[.06] dark:border-white/[.08] bg-[color:var(--cosmos-surface)] p-6 sm:p-8 min-h-[210px] flex flex-col">
            <div className="text-xs font-black otya-muted">Otya</div>
            <h2 className="mt-2 text-2xl font-black tracking-[-.04em]">{title}</h2>
            <p className="mt-3 text-sm leading-7 otya-muted">{text}</p>
            <span className="mt-auto pt-6 text-sm font-black">Open →</span>
          </Link>)}
        </div>

        <div className="mt-8 rounded-[28px] border border-black/[.06] dark:border-white/[.08] bg-black/[.018] dark:bg-white/[.018] p-7 sm:p-9">
          <div className="otya-kicker">Integration access</div>
          <h2 className="mt-3 text-2xl sm:text-4xl font-black tracking-[-.045em]">One account. Clear permissions. Approved connections.</h2>
          <p className="mt-4 max-w-[820px] text-sm sm:text-base leading-7 otya-muted">Email and Google are supported sign-in choices for an Otya Account. Access to business or privileged features is granted separately and must be verified for the relevant service. Otya does not currently offer self-service access to live customer accounts or business data. Integration proposals are reviewed individually. Contact Otya to discuss your use case and requirements.</p>
          <a href="mailto:support@otya.site?subject=Otya%20developer%20or%20partnership%20enquiry" className="mt-6 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black cosmos-button">Discuss an integration</a>
          <p className="mt-3 text-xs leading-5 otya-muted">Never include passwords, verification codes, private keys or customer records in an enquiry.</p>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}

