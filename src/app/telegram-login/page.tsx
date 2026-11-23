import Link from 'next/link'
import { OtyaBrandMark } from '@/components/OtyaBrandMark'

export default function TelegramLoginPage() {
  return <main className="min-h-screen grid place-items-center px-4 py-10 bg-[color:var(--cosmos-scaffold)] text-[color:var(--cosmos-text-primary)]">
    <section className="w-full max-w-[460px] rounded-[30px] border bg-[color:var(--cosmos-surface)] p-7 text-center">
      <div className="mx-auto mb-5"><OtyaBrandMark size={48} /></div>
      <h1 className="text-2xl font-black">Telegram is for Otya updates</h1>
      <p className="mt-3 text-sm leading-6 otya-muted">Telegram is no longer an account sign-in, account-linking, or one-time-code provider. Use your Otya email, password, Google sign-in, or authenticator instead.</p>
      <Link href="/sign-in" className="cosmos-button mt-6 inline-flex min-h-11 items-center justify-center rounded-full px-6 font-black">Go to Otya sign-in</Link>
      <p className="mt-5 text-xs otya-muted">Follow <a href="https://t.me/otyaplayer" rel="noreferrer" target="_blank" className="font-bold underline">@otyaplayer</a> for announcements, release posts and event notifications.</p>
    </section>
  </main>
}
