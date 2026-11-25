export interface RecoveryCodeRecord {
  user_id: string;
  recovery_hashes: string;
}

export interface RecoveryCodeStatement {
  bind(...values: unknown[]): RecoveryCodeStatement;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface RecoveryCodeDatabase {
  prepare(query: string): RecoveryCodeStatement;
}

/** Recovery codes are high-entropy one-time secrets; only their SHA-256 digests are stored. */
export async function hashRecoveryCode(code: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.toUpperCase())),
  );
  return Array.from(digest).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Consume one recovery code with compare-and-swap semantics.
 *
 * The row supplied by the caller is a snapshot. The UPDATE succeeds only if
 * the recovery_hashes value is still exactly that snapshot. When two requests
 * attempt to consume the same code concurrently, only the first write can
 * match; the second observes zero changed rows and fails closed.
 */
export async function consumeRecoveryCode(
  db: RecoveryCodeDatabase,
  row: RecoveryCodeRecord,
  rawCode: string,
): Promise<boolean> {
  if (typeof rawCode !== 'string' || !rawCode.trim()) return false;

  const hash = await hashRecoveryCode(rawCode.trim());
  let hashes: unknown;
  try {
    hashes = JSON.parse(row.recovery_hashes);
  } catch {
    return false;
  }
  if (!Array.isArray(hashes) || !hashes.every((value) => typeof value === 'string')) return false;

  const index = hashes.indexOf(hash);
  if (index < 0) return false;
  hashes.splice(index, 1);

  const result = await db.prepare(
    "UPDATE account_two_factor SET recovery_hashes = ?, updated_at = datetime('now') WHERE user_id = ? AND recovery_hashes = ?",
  ).bind(JSON.stringify(hashes), row.user_id, row.recovery_hashes).run();

  return Number(result.meta?.changes ?? 0) === 1;
}
