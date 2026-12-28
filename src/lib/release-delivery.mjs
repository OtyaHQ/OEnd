import { sendOtyaOperationalReport } from './operational-report-mail.mjs'
// Queue acceptance is not device delivery. Keep both concepts separate.
export async function queueReleaseOnce(env, tag, message) {
  if (!env.PUSH_QUEUE?.send || !env.DB) {
    return { queued: false, duplicate: false, status: 'not-configured' }
  }
  const marker = `release:push:${tag}`
  // Honor releases sent by older deployments while moving coordination to D1.
  if (await env.KV?.get(marker)) {
    return { queued: false, duplicate: true, status: 'queued-legacy' }
  }
  // release_push_dispatch is owned by the Core D1 migration ledger. Runtime
  // delivery code must not mutate production schema while handling a release.
  const reservation = await env.DB.prepare(
    "INSERT OR IGNORE INTO release_push_dispatch (tag, status) VALUES (?, 'pending-review')",
  ).bind(tag).run()
  if (reservation.meta?.changes !== 1) {
    const existing = await env.DB.prepare('SELECT status FROM release_push_dispatch WHERE tag = ?').bind(tag).first()
    return { queued: false, duplicate: true, status: existing?.status || 'pending-review' }
  }
  try {
    await env.PUSH_QUEUE.send(message)
  } catch {
    // The service may have accepted the message before the connection failed.
    // Never automatically send another copy after an ambiguous outcome.
    return { queued: false, duplicate: false, status: 'pending-review' }
  }
  try {
    await env.DB.prepare("UPDATE release_push_dispatch SET status = 'queued', updated_at = CURRENT_TIMESTAMP WHERE tag = ?")
      .bind(tag).run()
  } catch {
    return { queued: true, duplicate: false, status: 'queued-record-pending-review' }
  }
  return { queued: true, duplicate: false, status: 'queued' }
}

export async function sendReleaseReport(env, subject, text, request = fetch) {
  return sendOtyaOperationalReport(env, 'release-report', subject, text, { request })
}
