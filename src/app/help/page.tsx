import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'
import { SITE_CONFIG } from '@/lib/constants'

export const metadata: Metadata = {
  title: 'Help | Omy Play',
  description: 'Get help with Omy Play, your Otya account and Space, Next and Opoint shop services.',
  alternates: { canonical: 'https://otya.site/help' },
}

const quickHelp = [
  ['I cannot sign in', 'Use your OTYA email and password, a passwordless email code, or Google if it is linked to your account. Telegram is used only for public announcements, release posts and event notifications; it cannot sign you in or send account verification codes.'],
  ['I need to manage my Otya account', 'Open Otya Space to review your account, sign-in methods, devices and security settings. Use the account recovery flow if you cannot sign in.'],
  ['I did not receive a verification code', 'Registration sends one verification code automatically. Check spam or promotions first, then request a new code only if you still need one. When a newer code is issued, use that newest code.'],
  ['I did not receive a password-reset email', 'Request one fresh reset code and check spam or promotions. Avoid repeatedly requesting codes because only the newest valid reset request should be used.'],
  ['Music or videos are missing in Omy Play', 'Allow the media permissions requested by Android, then refresh or rescan the local library. Local media scanning does not require an Otya account.'],
  ['Playback stops in the background', 'Omy Play uses Android media-session controls for playback. If playback is interrupted, review Android battery or background restrictions for Omy Play. Notification permission is separate from starting local playback.'],
  ['Send is not connecting', 'Keep both devices on the same Wi-Fi or hotspot and start Send from Me. Nearby Send is local-network only and does not require mobile data or a cloud relay.'],
  ['How does Private work?', 'Private keeps supported local media inside Omy Play app-private storage until you restore it. Keep a separate backup of important files before moving or changing device storage.'],
  ['Where can I find Opoint shop details?', 'The Opoint page explains the shop location area and service categories in Mbirizi. Availability can change, so contact support before travelling when you need to confirm a particular item or service.'],
  ['How do I use Next?', 'Open Next from Otya Space to ask supported questions and get Otya guidance. Next is separate from the private owner workspace and does not provide access to owner-only tools.'],
  ['Security and safe downloads', 'Install Omy Play only from the official Otya download page. Never share passwords, one-time codes, recovery codes, API keys, secret tokens or signing credentials.'],
] as const

export default function HelpPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-reading py-10 sm:py-14">
        <header className="mb-8">
          <div className="text-[11px] font-black uppercase tracking-[.15em] otya-muted">Otya · Help and support</div>
          <h1 className="mt-2 text-3xl font-black tracking-[-.055em] sm:text-5xl">How can we help?</h1>
          <p className="mt-3 text-sm leading-6 otya-muted sm:text-base">Find help for Omy Play, your Otya account and Space, Next, or Opoint shop services. Start with a topic below or contact the support team.</p>
        </header>

        <div className="mb-7 grid sm:grid-cols-2 gap-3">
          <Link href="/omy-play" className="flex min-h-28 flex-col justify-between rounded-[24px] border border-black/[.06] bg-white/75 p-5 dark:border-white/[.08] dark:bg-white/[.025]">
            <OtyaBrandMark product="omy-play" size={40}/>
            <span><strong className="block text-base">Omy Play</strong><span className="text-xs otya-muted">Product information, downloads and local media help</span></span>
          </Link>
          <Link href="https://space.otya.site/sign-in" className="flex min-h-28 flex-col justify-between rounded-[24px] border border-black/[.06] bg-white/75 p-5 dark:border-white/[.08] dark:bg-white/[.025]">
            <OtyaBrandMark product="oid" size={40}/>
            <span><strong className="block text-base">OID</strong><span className="block text-xs font-bold">Otya Account & Space</span><span className="text-xs otya-muted">Sign in, recover access and manage security</span></span>
          </Link>
          <Link href="https://space.otya.site/ask" className="flex min-h-28 flex-col justify-between rounded-[24px] border border-black/[.06] bg-white/75 p-5 dark:border-white/[.08] dark:bg-white/[.025]">
            <OtyaBrandMark size={40} label="Next by OTYA"/>
            <span><strong className="block text-base">Next</strong><span className="text-xs otya-muted">Ask supported questions and get Otya guidance</span></span>
          </Link>
          <Link href="/shop" className="flex min-h-28 flex-col justify-between rounded-[24px] border border-black/[.06] bg-white/75 p-5 dark:border-white/[.08] dark:bg-white/[.025]">
            <OtyaBrandMark product="opoint" size={40}/>
            <span><strong className="block text-base">Opoint shop</strong><span className="text-xs otya-muted">Find shop location information and service details</span></span>
          </Link>
        </div>

        <section className="mb-7" aria-labelledby="docs-title">
          <div className="flex flex-col gap-3 rounded-[22px] border border-black/[.06] bg-white/70 p-5 dark:border-white/[.08] dark:bg-white/[.02] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="docs-title" className="font-black">Prefer step-by-step guides?</h2>
              <p className="mt-1 text-sm leading-6 otya-muted">Read official setup, playback, Send, Private and account guidance.</p>
            </div>
            <Link href="/docs" className="cosmos-button inline-flex min-h-10 shrink-0 items-center justify-center rounded-full px-5 text-sm font-black">Open documentation</Link>
          </div>
        </section>

        <section className="overflow-hidden rounded-[24px] border border-black/[.06] bg-white/70 dark:border-white/[.08] dark:bg-white/[.02]" aria-labelledby="quick-help">
          <h2 id="quick-help" className="sr-only">Quick help</h2>
          {quickHelp.map(([title,text])=><details key={title} id={title.startsWith('Security')?'security':undefined} className="group border-b border-black/[.05] last:border-b-0 dark:border-white/[.07]"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-sm font-black sm:px-5"><span>{title}</span><span className="otya-muted transition-transform group-open:rotate-45">＋</span></summary><p className="px-4 pb-5 text-sm leading-7 otya-muted sm:px-5">{text}</p></details>)}
        </section>

        <section id="official-telegram" className="mt-9" aria-labelledby="official-telegram-title">
          <div className="mb-3">
            <div className="text-[11px] font-black uppercase tracking-[.15em] otya-muted">Official links</div>
            <h2 id="official-telegram-title" className="mt-1 text-xl font-black">Official Otya on Telegram</h2>
            <p className="mt-2 text-sm leading-6 otya-muted">Use these official links for Otya announcements and supported bot services. Telegram is not an account sign-in, verification or recovery method.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <a href={SITE_CONFIG.telegramChannel} target="_blank" rel="noopener noreferrer" className="flex min-h-24 items-center gap-3 rounded-[20px] border border-black/[.06] bg-white/70 p-4 dark:border-white/[.08] dark:bg-white/[.025]">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#229ED9]/10 font-black text-[#229ED9]">➤</span>
              <span><strong className="block text-sm">Official Otya Channel</strong><span className="mt-1 block text-xs otya-muted">@otyaplayer · News, releases and updates</span></span>
            </a>
            <a href={SITE_CONFIG.telegram} target="_blank" rel="noopener noreferrer" className="flex min-h-24 items-center gap-3 rounded-[20px] border border-black/[.06] bg-white/70 p-4 dark:border-white/[.08] dark:bg-white/[.025]">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#229ED9]/10 font-black text-[#229ED9]">✦</span>
              <span><strong className="block text-sm">Official Otya Bot</strong><span className="mt-1 block text-xs otya-muted">@OtyaPlayerBot · Announcements and supported bot services</span></span>
            </a>
          </div>
        </section>

        <section id="contact" className="mt-9" aria-labelledby="contact-title">
          <div className="mb-3 flex items-end justify-between gap-4"><h2 id="contact-title" className="text-xl font-black">Contact Otya</h2><span className="text-xs otya-muted">Human support</span></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <a href="mailto:support@otya.site?subject=Otya%20Support" className="flex min-h-20 items-center gap-3 rounded-[20px] border border-black/[.06] bg-white/70 p-4 dark:border-white/[.08] dark:bg-white/[.025]"><span className="grid h-9 w-9 place-items-center rounded-full bg-black/[.045] font-black dark:bg-white/[.06]">✉</span><span><strong className="block text-sm">Email support</strong><span className="mt-1 block text-xs otya-muted">support@otya.site</span></span></a>
            <a href={SITE_CONFIG.telegram} target="_blank" rel="noopener noreferrer" className="flex min-h-20 items-center gap-3 rounded-[20px] border border-black/[.06] bg-white/70 p-4 dark:border-white/[.08] dark:bg-white/[.025]"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#229ED9]/10 font-black text-[#229ED9]">➤</span><span><strong className="block text-sm">Telegram bot</strong><span className="mt-1 block text-xs otya-muted">@OtyaPlayerBot</span></span></a>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold">
          <Link href="/status">Status</Link>
          <Link href="/docs">Documentation</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
