import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'
import { SITE_CONFIG } from '@/lib/constants'

export const metadata: Metadata = {
  title: 'Help | Otya',
  description: 'Help with Otya shop services, account access, safety and legacy Omy Play support.',
  alternates: { canonical: 'https://otya.site/help/' },
}

const quickHelp = [
  ['Where can I visit Otya?', 'Our physical shop is in the Old Market area of Mbirizi, Lwengo District. See the shop page for services and directions.'],
  ['Can I purchase or send money online?', 'Purchases and mobile-money agency transactions are handled in person at Otya. This customer website does not process payments or transfers. Never share your mobile-money PIN or transaction code.'],
  ['I cannot sign in', 'Use your OTYA email and password, a passwordless email code, or Google if it is linked to your account. Telegram is used only for public announcements, release posts and event notifications; it cannot sign you in or send account verification codes.'],
  ['I did not receive a verification code', 'Registration sends one verification code automatically. Check spam or promotions first, then request a new code only if you still need one. When a newer code is issued, use that newest code.'],
  ['I did not receive a password-reset email', 'Request one fresh reset code and check spam or promotions. Avoid repeatedly requesting codes because only the newest valid reset request should be used.'],
  ['Music or videos are missing in the Android app', 'Allow the media permissions requested by Android, then refresh or rescan the local library. Local media scanning does not require an OID.'],
  ['Playback stops in the background', 'Omy Play uses Android media-session controls for playback. If playback is interrupted, review Android battery or background restrictions for Omy Play. Ordinary product or marketing notification permission is separate from starting local playback.'],
  ['Send is not connecting', 'Keep both devices on the same Wi-Fi or hotspot and start Send from Me. Nearby Send is local-network only and does not require mobile data or a cloud relay.'],
  ['How does Private work?', 'Private keeps supported local media inside Omy Play app-private storage until you restore it. Keep a separate backup of important files before moving or changing device storage.'],
  ['Security and safe downloads', 'Install Omy Play only from the official download page. Never share passwords, one-time codes, recovery codes, API keys, secret tokens or signing credentials.'],
] as const

export default function HelpPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-reading py-10 sm:py-14">
        <header className="mb-8">
          <div className="text-[11px] font-black uppercase tracking-[.15em] otya-muted">Otya support</div>
          <h1 className="mt-2 text-3xl sm:text-5xl font-black tracking-[-.055em]">How can we help?</h1>
          <p className="mt-3 text-sm sm:text-base leading-6 otya-muted">Start with shop services, account help or contact our team.</p>
        </header>

        <div className="grid sm:grid-cols-2 gap-3 mb-7">
          <Link href="https://space.otya.site/sign-in" className="rounded-[24px] border border-black/[.06] dark:border-white/[.08] bg-white/75 dark:bg-white/[.025] p-5 min-h-28 flex flex-col justify-between">
            <OtyaBrandMark size={40}/>
            <span><strong className="block text-base">OID</strong><span className="text-xs otya-muted">Sign in, create an account or recover access</span></span>
          </Link>
          <Link href="https://otya.site/docs" className="rounded-[24px] border border-black/[.06] dark:border-white/[.08] bg-white/75 dark:bg-white/[.025] p-5 min-h-28 flex flex-col justify-between">
            <OtyaBrandMark size={40}/>
            <span><strong className="block text-base">Documentation</strong><span className="text-xs otya-muted">Read official account and service guidance</span></span>
          </Link>
        </div>

        <section className="overflow-hidden rounded-[24px] border border-black/[.06] dark:border-white/[.08] bg-white/70 dark:bg-white/[.02]" aria-labelledby="quick-help">
          <h2 id="quick-help" className="sr-only">Quick help, including legacy media support</h2>
          {quickHelp.map(([title,text])=><details key={title} className="group border-b border-black/[.05] dark:border-white/[.07] last:border-b-0"><summary className="cursor-pointer list-none px-4 sm:px-5 py-4 flex items-center justify-between gap-4 font-black text-sm"><span>{title}</span><span className="otya-muted group-open:rotate-45 transition-transform">＋</span></summary><p className="px-4 sm:px-5 pb-5 text-sm leading-7 otya-muted">{text}</p></details>)}
        </section>

        <section id="security" className="mt-9" aria-labelledby="security-title">
          <h2 id="security-title" className="text-xl font-black">Report a security vulnerability</h2>
          <p className="mt-2 text-sm leading-6 otya-muted">Report concerns privately about Otya-operated products and services. Include the affected product or version, expected and observed behavior, safe reproduction steps, and a description of the impact. Share only non-sensitive evidence.</p>
          <p className="mt-2 text-sm leading-6 otya-muted">Do not access data that is not yours, disrupt services, use social engineering, or publish credentials or unresolved vulnerabilities. Third-party services have their own reporting policies.</p>
          <a href="mailto:support@otya.site?subject=Otya%20security%20report" className="mt-3 inline-flex font-bold text-sm underline underline-offset-4">Report privately to support@otya.site</a>
        </section>

        <section id="official-telegram" className="mt-9" aria-labelledby="official-telegram-title">
          <div className="mb-3">
            <div className="text-[11px] font-black uppercase tracking-[.15em] otya-muted">Official links</div>
            <h2 id="official-telegram-title" className="mt-1 text-xl font-black">Official Otya on Telegram</h2>
            <p className="mt-2 text-sm leading-6 otya-muted">Otya operates these official Otya Telegram properties. Use these exact links to avoid impersonation.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <a href={SITE_CONFIG.telegramChannel} target="_blank" rel="noopener noreferrer" className="rounded-[20px] border border-black/[.06] dark:border-white/[.08] bg-white/70 dark:bg-white/[.025] p-4 min-h-24 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full grid place-items-center bg-[#229ED9]/10 text-[#229ED9] font-black">➤</span>
              <span><strong className="block text-sm">Official Otya Channel</strong><span className="block mt-1 text-xs otya-muted">@otyaplayer · News, releases and community updates</span></span>
            </a>
            <a href={SITE_CONFIG.telegram} target="_blank" rel="noopener noreferrer" className="rounded-[20px] border border-black/[.06] dark:border-white/[.08] bg-white/70 dark:bg-white/[.025] p-4 min-h-24 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full grid place-items-center bg-[#229ED9]/10 text-[#229ED9] font-black">✦</span>
              <span><strong className="block text-sm">Official Otya Bot</strong><span className="block mt-1 text-xs otya-muted">@OtyaPlayerBot · Otya assistance and supported bot services</span></span>
            </a>
          </div>
        </section>

        <section id="contact" className="mt-9" aria-labelledby="contact-title">
          <div className="flex items-end justify-between gap-4 mb-3"><h2 id="contact-title" className="text-xl font-black">Contact Otya</h2><span className="text-xs otya-muted">Human support</span></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <a href="mailto:support@otya.site?subject=Otya%20Support" className="rounded-[20px] border border-black/[.06] dark:border-white/[.08] bg-white/70 dark:bg-white/[.025] p-4 min-h-20 flex items-center gap-3"><span className="w-9 h-9 rounded-full grid place-items-center bg-black/[.045] dark:bg-white/[.06] font-black">✉</span><span><strong className="block text-sm">Email support</strong><span className="block mt-1 text-xs otya-muted">support@otya.site</span></span></a>
            <a href={SITE_CONFIG.telegram} target="_blank" rel="noopener noreferrer" className="rounded-[20px] border border-black/[.06] dark:border-white/[.08] bg-white/70 dark:bg-white/[.025] p-4 min-h-20 flex items-center gap-3"><span className="w-9 h-9 rounded-full grid place-items-center bg-[#229ED9]/10 text-[#229ED9] font-black">➤</span><span><strong className="block text-sm">Telegram bot</strong><span className="block mt-1 text-xs otya-muted">@OtyaPlayerBot</span></span></a>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold">
          <Link href="https://otya.site/status">Status</Link>
          <Link href="https://otya.site/docs">Documentation</Link>
          <Link href="/privacy">Privacy</Link>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}

