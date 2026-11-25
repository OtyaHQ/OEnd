import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: config.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined
});

export async function consumeNonce(nonce: string, expiresAt: Date): Promise<boolean> {
  const result = await pool.query(
    "INSERT INTO connector_internal_nonces (nonce, expires_at) VALUES ($1, $2) ON CONFLICT (nonce) DO NOTHING RETURNING nonce",
    [nonce, expiresAt]
  );
  return result.rowCount === 1;
}

export async function checkDatabase(): Promise<void> {
  await pool.query("SELECT 1");
}
