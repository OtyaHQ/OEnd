import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'

export const metadata: Metadata = {
  title: 'Privacy | Otya',
  description: 'How Otya handles accounts, local media, Next and connected services.',
  alternates: { canonical: 'https://otya.site/privacy' },
}

const SECTIONS = [
  ['About Otya', 'Otya is a product and services ecosystem developed in Uganda. This notice explains how information is handled across Otya websites, Omy Play, Otya Account and connected services. Privacy requests can be sent to support@otya.site.'],
  ['Who is responsible', 'For services currently operated or contracted in an individual capacity, the current individual operator and data controller is Peter Katabira. Otya is the public brand. Otya Holdings Limited is the intended parent entity and its URSB registration is in progress; it is not yet represented as an incorporated data controller or merchant-account holder. This notice will be updated before any change to the responsible controller.'],
  ['Your choices and account information', 'Local playback in Omy Play does not require an account. Creating an Otya Account is optional for local playback but required for account-based features. The account service uses details such as your email address, Otya ID, optional profile name, linked sign-in methods, account preferences and security records. Your email address is required for account sign-in, verification and recovery. Optional profile details and connected features can be left unused.'],
  ['Information on your device', 'Omy Play normally keeps your local music and video files, library paths and metadata, playlists, playback history, Private media and local transfer activity on your device. Otya does not upload raw music or video files simply because you play, browse, search or organise them. Core local playback remains available without an Otya Account or internet connection.'],
  ['Device, diagnostics and support information', 'When you use connected features, Otya may process a randomly generated app/device identifier, device model, Android version, app version, language/region settings, notification registration data, security events, ratings, feedback, support messages and diagnostic reports. Diagnostic reports may include error details and technical traces needed to investigate a problem. Do not include passwords, sign-in codes or recovery codes in support requests.'],
  ['Sign-in and communications', 'Otya Account supports email sign-in and verification codes. Google sign-in is optional. Telegram is used only for public announcements, product and release updates, posts and event notices; it is not used for account identity, sign-in, linking accounts, verification codes, two-step verification or recovery.'],
  ['Optional playlist recovery', 'If you choose to back up or restore playlists, Omy Play asks for permission to use the private app-specific data area in the Google Account you select. The recovery snapshot contains playlist names, saved media references and supported playlist details; it does not contain raw music or video files or Private media. The snapshot is encrypted before it is stored. It remains in your Google Account until you delete it separately. To remove it, open Omy Play → Me → Playlist backup → Delete Drive backup. Deleting your Otya Account does not automatically delete this separate backup.'],
  ['How information is used', 'Otya uses information to provide the features you request, maintain your account, verify sign-in, protect against abuse, deliver essential service messages, respond to support requests, improve reliability and maintain security. Optional product news is separate from essential account and security messages. Otya does not sell personal information.'],
  ['Service providers and international processing', 'Otya uses external service providers in these categories: website and application hosting, storage and security; notification delivery and app-integrity checks; diagnostics and performance measurement where enabled; transactional email for verification and essential account notices; optional external account sign-in and playlist recovery; and public announcements. These providers support Otya features and are not separate accounts you need to create for normal use. When you choose Google sign-in or playlist recovery, Google processes the information needed for that feature. Telegram is used only for public announcements and release updates. Some providers may process information outside Uganda. Otya reviews provider roles, relevant data categories and applicable safeguards for international processing; the precise location can vary by provider and service.'],
  ['Retention and deletion', 'Local media and other local app information remain on your device until you remove them, clear Omy Play storage or uninstall the app. Sign-in and verification codes expire after 10 minutes and can be used once. Otya Account and connected product records are kept while needed to provide the service; when an account deletion request completes, associated Otya server-side account data and sessions are removed through the deletion process. Some security, fraud-prevention, dispute or legally required records may be retained for the period needed for that purpose. Optional playlist backups in your Google Account must be deleted separately as described above.'],
  ['Your privacy choices and rights', 'You may request access to or correction of personal information linked to your Otya Account, ask for deletion, or object to processing where applicable under law. You may turn off optional product news without disabling essential account-security messages. Some information may need to be retained where the law requires it or where it is needed to protect the service and resolve a dispute.'],
  ['Children', 'Otya is not directed to children under 13. The current individual operator does not knowingly collect personal information from children under 13. If you believe a child has provided personal information, contact support@otya.site so the request can be reviewed.'],
  ['Contact', 'For privacy questions or requests, email support@otya.site. Please describe the request and the Otya service involved. Never send passwords, sign-in codes, recovery codes or other secret credentials.'],
]

export default function PrivacyPage() {
  return <div className="min-h-screen flex flex-col otya-ambient" style={{ color: 'var(--cosmos-text-primary)' }}>
    <SiteNav />
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <header className="mb-7">
        <div className="otya-kicker mb-2">Otya · Privacy</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-[-.04em]">Privacy without the wall of text.</h1>
        <p className="mt-2 text-sm otya-muted">Last updated November 24, 2026. Open only the section you need.</p>
      </header>
      <section className="overflow-hidden rounded-[24px] border backdrop-blur-xl" style={{ borderColor:'var(--cosmos-divider)', background:'color-mix(in srgb,var(--cosmos-card) 82%,transparent)' }}>
        {SECTIONS.map(([title, body]) => <details key={title} className="group border-b last:border-b-0" style={{ borderColor:'var(--cosmos-divider)' }}>
          <summary className="cursor-pointer list-none px-4 sm:px-5 py-4 flex items-center justify-between gap-4 font-bold text-sm"><span>{title}</span><span className="text-lg otya-muted group-open:rotate-45 transition-transform">＋</span></summary>
          <p className="px-4 sm:px-5 pb-5 text-sm leading-7 otya-muted">{body}</p>
        </details>)}
      </section>
      <div className="mt-6 flex flex-wrap gap-3 text-sm font-semibold"><Link href="/delete-account">Delete Otya account</Link><Link href="/terms">Terms</Link><Link href="/help">Help</Link></div>
    </main>
    <SiteFooter />
  </div>
}
