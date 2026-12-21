import { OTYA } from '@/lib/constants'
import Link from 'next/link'
import ThemeControl from '@/app/ThemeControl'

const GROUPS = [
  { title: 'Products', links: [['Omy Play', '/omy-play'], ['Download Omy Play', '/download/omy-play'], ['Opoint shop', '/shop'], ['OID & Space', 'https://space.otya.site']] },
  { title: 'Company', links: [['All products', '/apps'], ['About Otya', '/company'], ['Press & media', '/press'], ['Developers', '/developers']] },
  { title: 'Support', links: [['Help', '/help'], ['Contact', '/contact'], ['Documentation', 'https://otya.site/docs'], ['Service status', 'https://otya.site/status'], ['Journal', '/blog']] },
] as const
const LEGAL_LINKS = [['Privacy', '/privacy'], ['Terms', '/terms'], ['Delete account', '/delete-account']] as const

export function SiteFooter() {
  return <footer className="otya-public-footer mt-16 border-t border-black/[.06] dark:border-white/[.08]">
    <div className="otya-shell py-7 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[.75fr_1.25fr] lg:items-start">
        <div>
          <Link href={OTYA.website} className="inline-flex items-center gap-2" aria-label="Otya home"><img src="/otya-app-icon-192.webp" width={36} height={36} alt="" className="h-9 w-9 rounded-xl object-contain" /><span className="text-[23px] font-extrabold tracking-[-.045em] leading-none">Otya</span></Link>
          <p className="mt-2 max-w-sm text-sm leading-6 otya-muted">Digital products and real-world services, built in Uganda.</p>
          <div className="mt-4"><ThemeControl /></div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-6 sm:gap-8">
          {GROUPS.map(group => <div key={group.title}>
            <div className="text-xs font-black uppercase tracking-[.12em] otya-muted">{group.title}</div>
            <div className="mt-3 grid gap-1">
              {group.links.map(([label, href]) => <Link key={label} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} className="inline-flex min-h-11 items-center text-sm font-semibold hover:text-[color:var(--cosmos-primary)]">{label}</Link>)}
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
      <nav className="mt-5 flex flex-wrap justify-center gap-4 text-xs otya-muted" aria-label="Legal information">
        {LEGAL_LINKS.map(([label, href]) => <Link key={href} href={`${OTYA.website}${href}`}>{label}</Link>)}
      </nav>
      <div className="mt-6 flex flex-col gap-1 border-t border-black/[.05] pt-4 text-xs otya-muted sm:flex-row sm:items-center sm:justify-between dark:border-white/[.06]">
        <span>© {new Date().getFullYear()} Otya</span>
        <Link href={`${OTYA.website}/company#operator`}>Operator &amp; company information</Link><span>Developed by OtyaHQ</span>
      </div>
    </div>
  </footer>
}
