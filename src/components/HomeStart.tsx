import Link from 'next/link'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export function HomeStart() {
  return <section className="otya-shell py-10 sm:py-14" aria-labelledby="start-heading">
    <div className="grid gap-6">
      <div>
        <h2 id="start-heading" className="text-3xl sm:text-4xl font-bold tracking-[-.045em] leading-[1.1]">Find what you need</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Link href="/download/omy-play" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark product="omy-play" size={40}/><p className="text-xs font-black otya-muted">Omy Play · Android</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Play the media already on your phone.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Music and video playback, including core local playback offline.</p>
          <span className="otya-start-action inline-flex text-sm">Download Omy Play <span aria-hidden="true" className="ml-1">→</span></span>
        </Link>
        <a href="https://space.otya.site/account/" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark product="oid" size={40}/><p className="text-xs font-black otya-muted">OID · Space</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Manage your account in private.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Review account details, signed-in devices and security settings.</p>
          <span className="otya-start-action inline-flex text-sm">Open Space <span aria-hidden="true" className="ml-1">→</span></span>
        </a>
        <Link href="/shop" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark product="opoint" size={40}/><p className="text-xs font-black otya-muted">Opoint · Physical shop</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Visit us in Mbirizi.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Phones and accessories, electronics, and mobile-money agency services in the Old Market area.</p>
          <span className="otya-start-action inline-flex text-sm">Shop location and services <span aria-hidden="true" className="ml-1">→</span></span>
        </Link>
      </div>
    </div>
  </section>
}
