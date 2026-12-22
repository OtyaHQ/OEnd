import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { getKV } from '@/lib/d1'

export const metadata: Metadata = {
  title: 'Omy Play — Offline Music & Video for Android',
  description:
    'Omy Play is an offline-first Android music and video app for local media, nearby Send, Private media, playlists, subtitles and practical media tools.',
  keywords: [
    'Otya',
    'Omy Play',
    'Omy Play Android',
    'offline music player Android',
    'offline video player Android',
    'local music player Android',
    'local video player Android',
    'Android media player Uganda',
    'Omy Play',
  ],
  alternates: { canonical: 'https://otya.site/omy-play/' },
  openGraph: {
    type: 'website',
    url: 'https://otya.site/omy-play/',
    title: 'Omy Play — Offline Music & Video for Android',
    description:
      'Play local music and video offline, send supported media nearby, protect Private media and use practical media tools with Omy Play.',
    images: [
      {
        url: 'https://assets.otya.site/brand/otya/v4/icons/omy-play.webp',
        width: 150,
        height: 140,
        alt: 'Omy Play',
        type: 'image/webp',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Omy Play — Offline Music & Video for Android',
    description: 'Official Omy Play for local Android music and video.',
    images: ['https://assets.otya.site/brand/otya/v4/icons/omy-play.webp'],
  },
}

const FEATURES = [
  ['Send', 'Move supported media directly over nearby Wi-Fi or hotspot without uploading personal media to Otya.'],
  ['Private', 'Keep supported media inside app-private storage behind your device authentication and Private controls.'],
  ['Tools', 'Trim, extract audio and use practical media utilities when you need them.'],
  ['Together', 'Use an optional connected session when you choose to watch with an invited Otya user.'],
]

export default async function OmyPlayPage() {
  let appVersion = '1.0.0'
  try {
    const { env } = await getCloudflareContext()
    const raw = await getKV(env as Record<string, unknown>).get('LATEST_BUILD_INFO')
    if (raw) appVersion = (JSON.parse(raw) as { version?: string }).version || appVersion
  } catch {}

  return <div className="min-h-screen flex flex-col otya-ambient" style={{ color: 'var(--cosmos-text-primary)' }}>
    <SiteNav />
    <main className="flex-1 pb-24 md:pb-0">
      <aside className="otya-shell pt-6" aria-label="Product lifecycle"><div className="rounded-2xl border border-[color:var(--cosmos-divider)] p-5"><h2 className="text-xl font-bold">Omy Play retirement notice</h2><p className="mt-2 text-sm leading-6 otya-muted">Omy Play is entering retirement as Otya focuses on its customer and company services. Existing users should keep their local media and backups; account support remains available; historical Android downloads are subject to release recovery and verification. Otya is a separate customer experience, not a media player update.</p><Link href="/help" className="mt-3 inline-flex min-h-11 items-center font-semibold underline">Get help with existing installations</Link></div></aside>
      <section data-otya-enter className="otya-shell py-10 sm:py-14 grid lg:grid-cols-[.9fr_1.1fr] gap-9 lg:gap-14 items-center">
        <div>
          <div className="otya-kicker mb-4">Omy Play · Android · v{appVersion}</div>
          <h1 className="otya-catalog-title"><span className="sr-only">Omy Play: </span><span style={{ color: 'var(--cosmos-primary)' }}>Your media. Still yours.</span></h1>
          <p className="mt-5 max-w-xl text-base sm:text-lg otya-muted">Play music and videos on your Android device, even offline. Send supported media nearby and keep Private media protected. No account is needed for core playback.</p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <Link href="/download/omy-play" className="cosmos-button rounded-full px-6 py-3.5 text-sm font-extrabold text-center">Check Android availability</Link>
            <Link href="/help" className="otya-quiet-button rounded-full px-6 py-3.5 text-sm font-bold text-center">Help & support</Link>
          </div>
          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm otya-muted"><span>Offline-first</span><span>Local music & video</span><span>Nearby Send</span><span>Sign-in optional</span></div>
        </div>
        <div className="overflow-hidden rounded-[30px] border border-white/10 bg-[#071326] p-3 "><Image src="/brand/otya-app-preview.svg" alt="Illustrative Omy Play interface showing Video, Music and Me with a local media library" width={900} height={720} priority sizes="(max-width: 1024px) 92vw, 560px" className="h-auto w-full rounded-[22px]"/><p className="px-2 pb-2 pt-3 text-center text-[11px] text-slate-300">Illustrative interface preview · not an in-app screenshot</p></div>
      </section>

      <section className="border-y" style={{ borderColor: 'var(--cosmos-divider)', background: 'linear-gradient(120deg,color-mix(in srgb,var(--cosmos-primary) 7%,var(--cosmos-surface)),color-mix(in srgb,var(--cosmos-cyan) 6%,var(--cosmos-surface)))' }}>
        <div className="otya-shell py-10 sm:py-14">
          <div className="max-w-2xl mb-6"><h2 className="text-2xl sm:text-3xl font-extrabold">Video. Music. Me.</h2><p className="mt-2 text-sm otya-muted">Find your library and personal media tools in three places.</p></div>
          <div className="grid md:grid-cols-3 gap-3">
            <CoreCard title="Video" text="Browse videos and folders; use subtitles, audio tracks and Picture-in-Picture." />
            <CoreCard title="Music" text="Find songs, artists, albums and playlists; listen in the background." />
            <CoreCard title="Me" text="Send, Files, Private, account and settings in one personal area." />
          </div>
        </div>
      </section>

      <section className="otya-shell py-10 sm:py-14">
        <h2 className="mb-5 text-2xl font-bold">More ways to use your media</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FEATURES.map(([title,text]) => <div key={title} className="modern-card p-5"><h3 className="font-extrabold">{title}</h3><p className="mt-2 text-sm leading-relaxed otya-muted">{text}</p></div>)}
        </div>
        <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t pt-6" style={{ borderColor: 'var(--cosmos-divider)' }}>
          <div><div className="font-extrabold">The internet is an enhancement, not a requirement.</div><div className="mt-1 text-sm otya-muted">Local playback, library access and nearby sending remain at the center of Omy Play.</div></div>
          <Link href="/download/omy-play" className="cosmos-button rounded-full px-6 py-3 text-sm font-extrabold text-center shrink-0">Check Android availability</Link>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}

function CoreCard({ title, text }: { title: string; text: string }) {
  return <div className="modern-card p-5"><h3 className="text-xl font-extrabold">{title}</h3><p className="mt-2 text-sm leading-relaxed otya-muted">{text}</p></div>
}


