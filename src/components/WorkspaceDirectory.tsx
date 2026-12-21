'use client'

import { useEffect, useState } from 'react'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

type Access = { owner: boolean; opoint: 'active' | 'none' | 'unavailable' }

export function WorkspaceDirectory() {
  const [access, setAccess] = useState<Access | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setAccess(null)
    const timeout = setTimeout(() => controller.abort(), 12000)
    void fetch('/api/account-session/workspace-access', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        const workspace = data.workspace
        if (!response.ok || data.authenticated !== true || typeof workspace?.owner !== 'boolean' ||
          !['active', 'none', 'unavailable'].includes(workspace.opoint)) throw new Error('Access unavailable')
        if (active) setAccess(workspace)
      })
      .catch(() => {})
      .finally(() => { clearTimeout(timeout); if (active) setLoading(false) })
    return () => { active = false; clearTimeout(timeout); controller.abort() }
  }, [attempt])

  return <section id="applications" className="scroll-mt-24 mt-7" aria-labelledby="applications-heading">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div><h2 id="applications-heading" className="text-2xl font-black tracking-[-.04em]">Your applications</h2>
        <p className="mt-1 text-sm otya-muted">Your available apps and resources.</p></div>
      <a href="https://otya.site/apps" className="min-h-11 inline-flex items-center text-sm font-bold">Product information ↗</a>
    </div>
    <div className="space-y-6">
      {(access?.owner || access?.opoint === 'active') && <section aria-labelledby="company-tools-heading">
        <h3 id="company-tools-heading" className="mb-3 text-base font-bold">Company workspace</h3>
        <div className="grid gap-3 sm:grid-cols-2">
      {(access?.owner || access?.opoint === 'active') && <ProductCard product="opoint" title="OPoint" status={access.opoint === 'active' ? 'Company membership active' : access.opoint === 'unavailable' ? 'Membership status unavailable' : 'Membership required'} detail={access.opoint === 'active' ? 'Retail, inventory, finance and workforce tools. Open your installed OPoint app with the same account.' : 'Company business data remains restricted to active OPoint members. Contact your company administrator if access is missing.'} action={access.opoint === 'active' ? 'Use your installed OPoint app' : undefined} />}
      {(access?.owner || access?.opoint === 'active') && <ProductCard title="OWeb" status="Private · Company browser workspace" detail="OPoint for computer users. The company browser workspace is not published yet; use your installed OPoint app until its authenticated browser release is verified." />}
        </div>
      </section>}
      {access?.owner && <section aria-labelledby="owner-tools-heading">
        <h3 id="owner-tools-heading" className="mb-3 text-base font-bold">Owner tools</h3>
        <div className="grid gap-3 sm:grid-cols-2">
      {access?.owner && <ProductCard title="O" status="Private · Owner" detail="Company oversight, system operations and approvals in the private owner app. Trusted-device and authenticator verification remain required." action="Use your installed O app" />}
      {access?.owner && <ProductCard title="OEnd" status="Private · Platform services" detail="Identity, integrations and shared backend services. Use the owner app for approved platform operations; direct backend administration is not available from this directory." action="Managed through O" />}
        </div>
      </section>}
      <section aria-labelledby="personal-apps-heading">
        <h3 id="personal-apps-heading" className="mb-3 text-base font-bold">Media &amp; support</h3>
        <div className="grid gap-3 sm:grid-cols-2">
      <ProductCard product="omy-play" title="Omy Play" status="Public · Android" detail="Music, video and local media. Use your Otya account for supported connected features." href="https://otya.site/omy-play" action="Explore Omy Play" />
      <ProductCard product="ohub" title="OHub" status="Public documentation" detail="Product guides, help and ecosystem documentation." href="https://otya.site/docs" action="Open documentation" />
        </div>
      </section>
    </div>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
      <a href="https://otya.site" className="inline-flex min-h-11 items-center">Otya corporate website ↗</a>
      <a href="https://otya.site/shop" className="inline-flex min-h-11 items-center">Opoint physical shop ↗</a>
    </div>
    {loading ? <p role="status" className="mt-3 text-sm otya-muted">Checking company application access…</p> :
      (!access || access.opoint === 'unavailable') && <div role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm otya-muted"><span>Company application access could not be fully checked.</span><button type="button" className="min-h-11 font-bold underline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>}
  </section>
}

function ProductCard({ product, title, status, detail, href, action }: {
  product?: 'omy-play' | 'opoint' | 'ohub'; title: string; status: string; detail: string; href?: string; action?: string
}) {
  return <article className="flex min-w-0 flex-col gap-3 rounded-[20px] border p-4 sm:p-5" style={{ borderColor: 'var(--cosmos-divider)', background: 'var(--cosmos-card)' }}>
    <div className="flex items-center gap-3"><OtyaBrandMark size={44} product={product ?? (title === 'OWeb' ? 'opoint' : undefined)} ai={title === 'O'} label={title}/><div className="min-w-0"><h4 className="text-lg font-black">{title}</h4><p className="text-xs font-bold otya-muted">{status}</p></div></div>
    <p className="text-sm leading-6 otya-muted flex-1">{detail}</p>
    {href && action ? <a href={href} className="otya-quiet-button inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-bold">{action} ↗</a> : action && <p className="border-t pt-3 text-sm font-semibold" style={{ borderColor: 'var(--cosmos-divider)' }}>{action}</p>}
  </article>
}
