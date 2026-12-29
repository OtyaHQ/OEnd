'use client'

import Link from 'next/link'
import { visibleDialogItems, restoreDialogTrigger } from '@/lib/dialog-focus.mjs'
import { OtyaWordmark } from '@/components/OtyaWordmark'
import { OTYA } from '@/lib/constants'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import ThemeControl from '@/app/ThemeControl'

const publicLinks = [
  ['Otya app', '/apps'],
  ['Otya shop', '/shop'],
  ['Developers', '/developers'],
  ['Company', '/company'],
  ['Journal', '/blog'],
  ['Support', '/help'],
] as const

// Primary product and support destinations stay visible; documentation and
// less-frequent company resources remain available in the mobile menu and footer.
const primaryLinks = publicLinks.filter(([label]) => !['Developers', 'Journal'].includes(label))

function MenuGlyph() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg> }
function CloseGlyph() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg> }



function Brand({ active = false, onClick }: { active?: boolean; onClick?: () => void }) {
  return <Link href={OTYA.website} onClick={onClick} className="inline-flex items-center gap-2 shrink-0" aria-label="Otya home — One ecosystem. Endless possibilities." aria-current={active ? 'page' : undefined}>
    <OtyaWordmark />
  </Link>
}

export function SiteNav() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuPanel = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeMenuButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const trigger = menuButton.current
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusable = () => visibleDialogItems(menuPanel.current)
    closeMenuButton.current?.focus()
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMenuOpen(false) }
      if (event.key === 'Tab') {
        const items = focusable(), first = items[0], last = items[items.length - 1]
        if (!menuPanel.current?.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus() }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }
    }
    const resize = () => { if (window.matchMedia('(min-width: 1280px)').matches) setMenuOpen(false) }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', esc)
    return () => { document.body.style.overflow = old; window.removeEventListener('keydown', esc); window.removeEventListener('resize', resize); restoreDialogTrigger(trigger) }
  }, [menuOpen])

  return <>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:rounded-md focus:p-3 focus:bg-white focus:text-black focus:ring-2 focus:ring-black">Skip to content</a>
    <header className="sticky top-0 z-50 border-b border-black/[.06] dark:border-white/[.08] bg-[color:var(--nav-bg)] backdrop-blur-2xl">
      <div className="otya-shell h-16 flex items-center gap-2 sm:gap-3">
        <button ref={menuButton} aria-expanded={menuOpen} aria-controls="otya-mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="xl:hidden shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/[.05] dark:hover:bg-white/[.06]"><MenuGlyph/></button>
        <Brand active={pathname === '/'} />
        <nav className="hidden xl:flex ml-2 items-center gap-0.5 whitespace-nowrap" aria-label="Main navigation">{primaryLinks.map(([label, href]) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return <Link key={href} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} aria-current={active ? 'page' : undefined} className={`min-h-10 inline-flex items-center rounded-full px-2.5 text-[13px] font-extrabold otya-muted hover:bg-black/[.045] dark:hover:bg-white/[.06] ${active ? 'bg-black/[.05] text-[color:var(--cosmos-text-primary)] dark:bg-white/[.07]' : ''}`}>{label}</Link>
        })}</nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ThemeControl compact />
        </div>
      </div>
    </header>

    <div className={`fixed inset-0 z-[70] xl:hidden ${menuOpen ? 'pointer-events-auto' : 'pointer-events-none'}`} aria-hidden={!menuOpen} inert={!menuOpen}>
      <button onClick={() => setMenuOpen(false)} tabIndex={-1} aria-hidden="true" className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity ${menuOpen ? 'opacity-100' : 'opacity-0'}`}/>
      <aside ref={menuPanel} id="otya-mobile-menu" role="dialog" aria-modal={menuOpen} aria-label="Main navigation" className={`absolute inset-y-0 left-0 flex flex-col w-[88vw] max-w-[360px] border-r border-black/[.08] dark:border-white/[.10] bg-[color:var(--cosmos-surface)] shadow-2xl transition-transform ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 shrink-0 flex items-center px-4 border-b border-black/[.06] dark:border-white/[.08]"><Brand onClick={() => setMenuOpen(false)}/><button ref={closeMenuButton} onClick={() => setMenuOpen(false)} aria-label="Close menu" className="ml-auto h-11 w-11 shrink-0 grid place-items-center rounded-full"><CloseGlyph/></button></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm">
          {[{ title: 'Explore', links: publicLinks.slice(0, 2) }, { title: 'Company & support', links: publicLinks.slice(2) }].map(group => <nav key={group.title} aria-label={group.title} className="mb-4"><h2 className="px-3 pb-1 text-xs font-bold otya-muted">{group.title}</h2><div className="space-y-1">{group.links.map(([label, href]) => {
            const active = pathname === href || pathname.startsWith(`${href}/`)
            return <Link key={href} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} aria-current={active ? 'page' : undefined} onClick={() => setMenuOpen(false)} className={`block rounded-2xl px-3 py-3 font-bold hover:bg-black/[.045] dark:hover:bg-white/[.06] ${active ? 'bg-black/[.05] text-[color:var(--cosmos-text-primary)] dark:bg-white/[.07]' : ''}`}>{label}</Link>
          })}</div></nav>)}
          <div className="mt-4 pt-4 border-t border-black/[.06] dark:border-white/[.08] space-y-1"><a href="https://otya.site/docs" className="block rounded-2xl px-3 py-3 font-bold">Documentation</a><a href="https://otya.site/status" className="block rounded-2xl px-3 py-3 font-bold">Service status</a></div>
        </div>
      </aside>
    </div>
  </>
}
