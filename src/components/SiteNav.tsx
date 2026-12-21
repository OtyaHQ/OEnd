'use client'

import Link from 'next/link'
import { OTYA } from '@/lib/constants'
import { signOutBrowser } from '@/lib/browser-sign-out.mjs'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import ThemeControl from '@/app/ThemeControl'

type User = { name?: string; email?: string; avatar_url?: string }
type Session = { authenticated?: boolean; user?: User }

const publicLinks = [
  ['Products', '/apps'],
  ['Opoint shop', '/shop'],
  ['Omy Play', '/omy-play'],
  ['Developers', '/developers'],
  ['Company', '/company'],
  ['Journal', '/blog'],
  ['Support', '/help'],
] as const

// Primary product and support destinations stay visible; documentation and
// less-frequent company resources remain available in the mobile menu and footer.
const primaryLinks = publicLinks.filter(([label]) => !['Developers', 'Journal'].includes(label))

function initials(user?: User) {
  const name = user?.name?.trim()
  if (name) return name.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('')
  return user?.email?.trim()?.[0]?.toUpperCase() || 'U'
}

function MenuGlyph() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg> }
function CloseGlyph() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg> }
function AccountGlyph() { return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.25"/><path d="M5.5 19c.75-3.2 3.1-5 6.5-5s5.75 1.8 6.5 5"/></svg> }
function SpaceGlyph() { return <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-6h5v6"/></svg> }

function Brand({ active = false, onClick }: { active?: boolean; onClick?: () => void }) {
  return <Link href={OTYA.website} onClick={onClick} className="inline-flex items-center gap-2 shrink-0" aria-label="Otya home — One ecosystem. Endless possibilities." aria-current={active ? 'page' : undefined}>
    <img src="/otya-app-icon-192.webp" width={36} height={36} alt="" className="block h-9 w-9 shrink-0 rounded-xl object-contain" fetchPriority="high" />
    <span className="text-[23px] font-extrabold tracking-[-.045em] leading-none text-[color:var(--cosmos-text-primary)]">Otya</span>
  </Link>
}

export function SiteNav() {
  const pathname = usePathname()
  const [user, setUser] = useState<User | null>(null)
  const [checked, setChecked] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const signingOut = useRef(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const accountWrap = useRef<HTMLDivElement>(null)
  const menuPanel = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeMenuButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const deadline = setTimeout(() => controller.abort(), 8000)
    fetch('/api/account-session/session', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json().catch(() => ({})) as Session
        if (!active) return
        setUser(response.ok && data.authenticated === true ? (data.user ?? {}) : null)
        setChecked(true)
      })
      .catch(() => { if (active) { setUser(null); setChecked(true) } })
      .finally(() => clearTimeout(deadline))
    return () => { active = false; clearTimeout(deadline); controller.abort() }
  }, [])

  useEffect(() => {
    if (!accountOpen) return
    const close = (event: MouseEvent) => { if (accountWrap.current && !accountWrap.current.contains(event.target as Node)) setAccountOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false)
        accountWrap.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [accountOpen])

  useEffect(() => {
    if (!menuOpen) return
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusable = () => Array.from(menuPanel.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') ?? [])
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
    return () => { document.body.style.overflow = old; window.removeEventListener('keydown', esc); window.removeEventListener('resize', resize); if (menuButton.current?.getClientRects().length) menuButton.current.focus() }
  }, [menuOpen])

  const signedIn = checked && user !== null
  const avatar = user?.avatar_url?.trim()

  async function signOut() {
    if (signingOut.current) return
    signingOut.current = true
    setIsSigningOut(true)
    setSignOutError('')
    try {
      await signOutBrowser()
      window.location.assign('/')
    } catch {
      setSignOutError('Could not sign out. Check your connection and try again.')
    } finally {
      signingOut.current = false
      setIsSigningOut(false)
    }
  }

  return <>
    {signOutError && <p role="alert" className="fixed bottom-4 left-4 right-4 z-[100] rounded-xl border bg-[color:var(--cosmos-surface)] p-4 text-sm shadow-lg">{signOutError}</p>}
    <header className="sticky top-0 z-50 border-b border-black/[.06] dark:border-white/[.08] bg-[color:var(--nav-bg)] backdrop-blur-2xl">
      <div className="otya-shell h-16 flex items-center gap-2 sm:gap-3">
        <button ref={menuButton} aria-expanded={menuOpen} aria-controls="otya-mobile-menu" onClick={() => { setAccountOpen(false); setMenuOpen(true) }} aria-label="Open menu" className="xl:hidden shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/[.05] dark:hover:bg-white/[.06]"><MenuGlyph/></button>
        <Brand active={pathname === '/'} />
        <nav className="hidden xl:flex ml-2 items-center gap-0.5 whitespace-nowrap" aria-label="Main navigation">{primaryLinks.map(([label, href]) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return <Link key={href} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} aria-current={active ? 'page' : undefined} className={`min-h-10 inline-flex items-center rounded-full px-2.5 text-[13px] font-extrabold otya-muted hover:bg-black/[.045] dark:hover:bg-white/[.06] ${active ? 'bg-black/[.05] text-[color:var(--cosmos-text-primary)] dark:bg-white/[.07]' : ''}`}>{label}</Link>
        })}</nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ThemeControl compact />
          {signedIn ? <a href="https://space.otya.site" className="hidden sm:inline-flex min-h-10 items-center gap-2 rounded-full border border-black/[.08] dark:border-white/[.10] px-3.5 text-xs font-black hover:bg-black/[.04] dark:hover:bg-white/[.05]" aria-label="Open Space"><SpaceGlyph/>Space</a> : <a href="https://space.otya.site/sign-in" className="hidden sm:inline-flex min-h-11 items-center rounded-full px-4 text-sm font-black cosmos-button">Sign in</a>}
          <div ref={accountWrap} className={`relative ${signedIn ? '' : 'sm:hidden'}`}>
            <button onClick={() => signedIn ? setAccountOpen(value => !value) : window.location.assign('https://space.otya.site/sign-in')} aria-label={signedIn ? 'Account menu' : 'Sign in'} aria-expanded={signedIn ? accountOpen : undefined} aria-controls={signedIn && accountOpen ? 'otya-account-menu' : undefined} className="inline-flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-black/[.08] dark:border-white/[.10] bg-black/[.025] dark:bg-white/[.04]">
              {!signedIn ? <AccountGlyph/> : avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer"/> : <span className="text-xs font-black">{initials(user ?? undefined)}</span>}
            </button>
            {signedIn && accountOpen && <div id="otya-account-menu" className="absolute right-0 mt-2 w-[min(280px,calc(100vw_-_32px))] overflow-hidden rounded-[22px] border border-black/[.08] dark:border-white/[.10] bg-[color:var(--cosmos-surface)] shadow-2xl">
              <div className="px-4 py-4 border-b border-black/[.06] dark:border-white/[.08]"><div className="font-black truncate">{user?.name || 'Otya account'}</div><div className="mt-1 text-xs otya-muted truncate">{user?.email}</div></div>
              <div className="p-2 text-sm"><a href="https://space.otya.site" onClick={() => setAccountOpen(false)} className="block rounded-xl px-3 py-2.5 font-bold hover:bg-black/[.04] dark:hover:bg-white/[.06]">Open Space</a><a href="https://space.otya.site/account/" onClick={() => setAccountOpen(false)} className="block rounded-xl px-3 py-2.5 font-bold hover:bg-black/[.04] dark:hover:bg-white/[.06]">Manage account</a><button onClick={() => void signOut()} disabled={isSigningOut} className="w-full text-left rounded-xl px-3 py-2.5 text-red-500 hover:bg-black/[.04] dark:hover:bg-white/[.06] disabled:opacity-60">{isSigningOut ? 'Signing out…' : 'Sign out'}</button></div>
            </div>}
          </div>
        </div>
      </div>
    </header>

    <div className={`fixed inset-0 z-[70] xl:hidden ${menuOpen ? 'pointer-events-auto' : 'pointer-events-none'}`} aria-hidden={!menuOpen} inert={!menuOpen}>
      <button onClick={() => setMenuOpen(false)} tabIndex={-1} aria-hidden="true" className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity ${menuOpen ? 'opacity-100' : 'opacity-0'}`}/>
      <aside ref={menuPanel} id="otya-mobile-menu" role="dialog" aria-modal={menuOpen} aria-label="Main navigation" className={`absolute inset-y-0 left-0 flex flex-col w-[88vw] max-w-[360px] border-r border-black/[.08] dark:border-white/[.10] bg-[color:var(--cosmos-surface)] shadow-2xl transition-transform ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 shrink-0 flex items-center px-4 border-b border-black/[.06] dark:border-white/[.08]"><Brand onClick={() => setMenuOpen(false)}/><button ref={closeMenuButton} onClick={() => setMenuOpen(false)} aria-label="Close menu" className="ml-auto h-11 w-11 shrink-0 grid place-items-center rounded-full"><CloseGlyph/></button></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm">
          {signedIn && <a href="https://space.otya.site" onClick={() => setMenuOpen(false)} className="mb-4 flex items-center gap-3 rounded-2xl px-3 py-3 font-black bg-black/[.035] dark:bg-white/[.05]"><SpaceGlyph/>Open Space</a>}
          {[{ title: 'Explore', links: publicLinks.slice(0, 3) }, { title: 'Company & support', links: publicLinks.slice(3) }].map(group => <nav key={group.title} aria-label={group.title} className="mb-4"><h2 className="px-3 pb-1 text-xs font-bold otya-muted">{group.title}</h2><div className="space-y-1">{group.links.map(([label, href]) => {
            const active = pathname === href || pathname.startsWith(`${href}/`)
            return <Link key={href} href={href.startsWith('/') ? `${OTYA.website}${href}` : href} aria-current={active ? 'page' : undefined} onClick={() => setMenuOpen(false)} className={`block rounded-2xl px-3 py-3 font-bold hover:bg-black/[.045] dark:hover:bg-white/[.06] ${active ? 'bg-black/[.05] text-[color:var(--cosmos-text-primary)] dark:bg-white/[.07]' : ''}`}>{label}</Link>
          })}</div></nav>)}
          <div className="mt-4 pt-4 border-t border-black/[.06] dark:border-white/[.08] space-y-1"><a href="https://otya.site/docs" className="block rounded-2xl px-3 py-3 font-bold">Documentation</a><a href="https://otya.site/status" className="block rounded-2xl px-3 py-3 font-bold">Service status</a></div>
          {signedIn ? <button onClick={() => void signOut()} disabled={isSigningOut} className="mt-4 w-full text-left rounded-2xl px-3 py-3 text-red-500 disabled:opacity-60">{isSigningOut ? 'Signing out…' : 'Sign out'}</button> : <a href="https://space.otya.site/sign-in" onClick={() => setMenuOpen(false)} className="cosmos-button mt-4 flex min-h-11 items-center justify-center rounded-full px-4 font-black">Sign in</a>}
        </div>
      </aside>
    </div>
  </>
}
