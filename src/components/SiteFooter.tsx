import { OTYA } from '@/lib/constants'
import Link from 'next/link'

const GROUPS = [
  { title: 'Products', links: [['Omy Play', '/omy-play'], ['Download Omy Play', '/download/omy-play'], ['Next', 'https://space.otya.site/ask'], ['Opoint shop', '/shop'], ['OTYA Space', 'https://space.otya.site']] },
  { title: 'Company', links: [['Products', '/apps'], ['Company', '/company'], ['Developers', '/developers'], ['Journal', '/blog']] },
  { title: 'Support', links: [['Help', '/help'], ['Documentation', '/docs'], ['Service status', '/status'], ['Contact', '/contact'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Delete account', '/delete-account']] },
] as const

export function SiteFooter() {
  return <footer className="mt-16 border-t border-black/[.06] dark:border-white/[.08]">
    <div className="otya-shell py-7 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[1.15fr_.85fr] lg:items-start">
        <div>
          <Link href={OTYA.website} className="inline-block" aria-label="Otya home"><img src="/otya-master-lockup.webp" width="190" height="71" alt="Otya — One ecosystem. Endless possibilities. Developed by OtyaHQ" className="h-auto w-[190px] max-w-full object-contain" /></Link>
          <p className="mt-2 max-w-sm text-sm leading-6 otya-muted">One ecosystem. Endless possibilities. Innovate | Connect | Grow.</p>
        </div>
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 sm:gap-8">
          {GROUPS.map(group => <div key={group.title}>
            <div className="text-xs font-black uppercase tracking-[.12em] otya-muted">{group.title}</div>
            <div className="mt-3 grid gap-1">
              {group.links.map(([label, href]) => <Link key={label} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} className="inline-flex min-h-9 items-center text-sm font-semibold hover:text-[color:var(--cosmos-primary)]">{label}</Link>)}
            </div>
          </div>)}
        </div>
      </div>
      <nav className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-black/[.05] pt-5 text-sm dark:border-white/[.06]" aria-label="Official Otya social channels">
        <span className="font-bold otya-muted">Follow Otya</span>
        <a href="https://www.tiktok.com/@otyahq" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-[color:var(--cosmos-primary)]">TikTok</a>
        <a href="https://www.youtube.com/@otyahq" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-[color:var(--cosmos-primary)]">YouTube</a>
        <a href="https://www.instagram.com/otyahq/" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-[color:var(--cosmos-primary)]">Instagram</a>
        <a href="https://x.com/otyahq" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-[color:var(--cosmos-primary)]">X</a>
      </nav>
      <div className="mt-7 flex justify-center"><img src="/otya-company-footer.webp" width="560" height="85" alt="Otya Holdings Limited — Powering a smarter, more connected world." className="h-auto w-full max-w-[560px] object-contain" /></div>
      <p className="mt-2 text-center text-[11px] leading-5 otya-muted">Otya Holdings Limited is the intended parent entity. URSB registration is in progress.</p>
      <div className="mt-6 flex flex-col gap-1 border-t border-black/[.05] pt-4 text-xs otya-muted sm:flex-row sm:items-center sm:justify-between dark:border-white/[.06]">
        <span>© {new Date().getFullYear()} Otya</span>
        <span>Developed by OtyaHQ</span>
      </div>
    </div>
  </footer>
}
