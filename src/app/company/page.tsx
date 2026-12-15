import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteNav } from '@/components/SiteNav'
import { SiteFooter } from '@/components/SiteFooter'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export const metadata: Metadata = {
  title: 'About Otya | Company and ecosystem',
  description: 'Learn about Otya, a Uganda-built technology and services ecosystem behind Omy Play, Next, OTYA Space and Opoint shop services.',
  alternates: { canonical: 'https://otya.site/company' },
}

const experiences = [
  {
    name: 'Omy Play',
    type: 'Android product',
    description: 'A local-first media experience for music and video already stored on an Android device.',
    href: '/omy-play',
    icon: 'omy-play',
  },
  {
    name: 'Next',
    type: 'Otya assistant',
    description: 'A user-facing assistant for Otya guidance, product information and supported questions.',
    href: 'https://space.otya.site/ask',
    icon: 'next',
  },
  {
    name: 'OTYA Space',
    type: 'Account environment',
    description: 'One signed-in place for Otya account details, sign-in methods, devices and security.',
    href: 'https://space.otya.site',
    icon: 'space',
  },
  {
    name: 'Opoint',
    type: 'Physical shop · Mbirizi',
    description: 'In-person shop services for phones, accessories, electronics and mobile-money agency needs.',
    href: '/shop',
    icon: 'opoint',
  },
] as const

const principles = [
  ['Useful before impressive', 'Products should solve a clear everyday problem before adding complexity.'],
  ['Secure by default', 'Identity, permissions and private data are protected through server-side controls, not UI assumptions.'],
  ['Designed for real conditions', 'Experiences should remain understandable and responsive on ordinary mobile devices and variable networks.'],
  ['Clear product boundaries', 'Otya is the public umbrella brand. Otya Holdings Limited is the intended parent entity and is currently in the URSB registration process. Each public experience has a clear purpose and access boundary.'],
] as const

export default function CompanyPage() {
  return <div className="min-h-screen flex flex-col bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <SiteNav />
    <main className="flex-1">
      <section className="otya-shell py-16 sm:py-24">
        <div className="max-w-[900px]">
          <div className="otya-kicker">Otya · Built in Uganda</div>
          <h1 className="mt-4 text-[clamp(44px,7vw,84px)] font-black tracking-[-.065em] leading-[.94]">Practical technology, built with care.</h1>
          <p className="mt-6 max-w-[760px] text-base leading-8 otya-muted sm:text-xl">Otya is a technology and services ecosystem developed in Uganda. We bring together digital experiences and local services with a focus on usefulness, clear information, privacy and dependable everyday use.</p>
        </div>
      </section>

      <section className="otya-shell pb-14 sm:pb-20" aria-labelledby="company-experiences">
        <div className="max-w-[760px]">
          <div className="otya-kicker">What people can use</div>
          <h2 id="company-experiences" className="mt-3 text-3xl font-black tracking-[-.05em] sm:text-4xl">A connected brand. Different experiences.</h2>
          <p className="mt-4 text-sm leading-7 otya-muted sm:text-base">Otya's public portfolio brings together products, account services and a local shop. Supporting platform components are part of how the ecosystem is built; they are not presented as separate consumer products.</p>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {experiences.map(item => <Link key={item.name} href={item.href} className="group flex min-h-[190px] flex-col rounded-[24px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-5 transition-colors hover:border-black/[.16] dark:border-white/[.08] dark:hover:border-white/[.16] sm:p-6">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-black/[.035] dark:bg-white/[.05]">
                {item.icon === 'next'
                  ? <OtyaBrandMark size={38} label="Next by OTYA" />
                  : <OtyaBrandMark product={item.icon === 'omy-play' ? 'omy-play' : item.icon === 'opoint' ? 'opoint' : 'oid'} size={38} label={item.name} />}
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-[.1em] otya-muted">{item.type}</div>
                <h3 className="mt-0.5 text-xl font-black tracking-[-.035em]">{item.name}</h3>
              </div>
            </div>
            <p className="mt-4 flex-1 text-sm leading-7 otya-muted">{item.description}</p>
            <span className="mt-4 text-sm font-black">Learn more <span aria-hidden="true">→</span></span>
          </Link>)}
        </div>
      </section>

      <section className="border-y border-black/[.05] bg-black/[.018] dark:border-white/[.07] dark:bg-white/[.018]">
        <div className="otya-shell grid gap-4 py-14 sm:py-20 md:grid-cols-2">
          {principles.map(([title, text]) => <article key={title} className="rounded-[26px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:p-8">
            <h2 className="text-xl font-black tracking-[-.035em] sm:text-2xl">{title}</h2>
            <p className="mt-3 text-sm leading-7 otya-muted sm:text-base">{text}</p>
          </article>)}
        </div>
      </section>

      <section className="otya-shell py-14 sm:py-20">
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_.9fr]">
          <div>
            <div className="otya-kicker">Based in Uganda</div>
            <h2 className="mt-3 text-3xl font-black tracking-[-.055em] sm:text-5xl">Build locally. Design for real-world use.</h2>
            <p className="mt-4 max-w-[680px] text-sm leading-7 otya-muted sm:text-base">Otya develops software for practical daily tasks and operates local shop services through Opoint. We aim to keep product behavior clear, protect account access and explain what each service does before people use it.</p>
          </div>
          <div className="rounded-[28px] border border-black/[.06] bg-[color:var(--cosmos-surface)] p-6 dark:border-white/[.08] sm:p-8">
            <div className="text-sm font-black">Otya Holdings Limited</div>
            <p className="mt-2 text-xs leading-6 otya-muted">Intended parent entity · URSB registration in progress. Until incorporation and formal account transfers are complete, provider and merchant accounts remain with their verified individual holders.</p>
            <div className="mt-4 grid gap-3 text-sm">
              <Link href="/apps" className="font-bold">Products and services →</Link>
              <Link href="/developers" className="font-bold">Developer resources →</Link>
              <Link href="/docs" className="font-bold">Documentation →</Link>
              <Link href="/contact" className="font-bold">Contact →</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
}
