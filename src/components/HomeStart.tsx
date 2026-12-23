import Link from 'next/link'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export function HomeStart() {
  return <section className="otya-shell py-8 sm:py-12" aria-labelledby="start-heading">
    <div className="grid gap-6">
      <div>
        <h2 id="start-heading" className="text-3xl sm:text-4xl font-bold tracking-[-.045em] leading-[1.1]">What would you like to do?</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Link href="/help" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark label="Otya support" size={40}/><p className="text-xs font-black otya-muted">Support</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Get help when you need it.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Find answers, contact Otya and check service information.</p>
          <span className="otya-start-action inline-flex text-sm">Get support <span aria-hidden="true" className="ml-1">→</span></span>
        </Link>
        <Link href="/apps" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark product="oid" size={40}/><p className="text-xs font-black otya-muted">Otya for Android</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Discover the Otya app.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Customer accounts belong inside the Android app. Check availability and release information here.</p>
          <span className="otya-start-action inline-flex text-sm">App information <span aria-hidden="true" className="ml-1">→</span></span>
        </Link>
        <Link href="/shop" className="otya-start-card">
          <div className="flex items-center gap-3"><OtyaBrandMark label="Otya" size={40}/><p className="text-xs font-black otya-muted">Otya · Physical shop</p></div>
          <h3 className="mt-1 text-xl font-black tracking-[-.03em]">Visit the Otya shop.</h3>
          <p className="mt-2 text-sm leading-6 otya-muted">Phones, electronics and mobile-money agency services in Mbirizi’s Old Market area.</p>
          <span className="otya-start-action inline-flex text-sm">Shop location and services <span aria-hidden="true" className="ml-1">→</span></span>
        </Link>
      </div>
    </div>
  </section>
}
