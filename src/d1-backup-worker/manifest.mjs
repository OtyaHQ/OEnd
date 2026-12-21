// Keep portable SQL and Time Travel manifest integrity checks identical.
// Only the small JSON manifest is buffered; never the SQL archive.
async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function writeVerifiedBackupManifest({ bucket, key, manifest, customMetadata = {} }) {
  if (typeof bucket?.put !== "function" || typeof bucket?.head !== "function" ||
      typeof bucket?.get !== "function") {
    throw new Error("Backup manifest storage is unavailable.");
  }

  const body = JSON.stringify(manifest);
  const bytes = new TextEncoder().encode(body);
  const digest = await sha256(bytes);
  const uploaded = await bucket.put(key, body, {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: { ...customMetadata, manifestSha256: digest },
  });
  if (!uploaded || uploaded.size !== bytes.byteLength || !uploaded.etag) {
    throw new Error("Backup manifest upload size or ETag verification failed.");
  }
  const stored = await bucket.head(key);
  if (!stored || stored.size !== bytes.byteLength || stored.etag !== uploaded.etag) {
    throw new Error("Backup manifest HEAD verification failed.");
  }
  // Use a conditional GET and independently verify the returned identity and body.
  const readBack = await bucket.get(key, { onlyIf: { etagMatches: stored.etag } });
  if (!readBack || typeof readBack.text !== "function" ||
      readBack.size !== bytes.byteLength || readBack.etag !== stored.etag) {
    throw new Error("Backup manifest GET verification failed.");
  }
  const readBackBody = await readBack.text();
  if (readBackBody !== body || await sha256(new TextEncoder().encode(readBackBody)) !== digest) {
    throw new Error("Backup manifest SHA-256 read-back verification failed.");
  }
  return { bytes: bytes.byteLength, etag: stored.etag, sha256: digest };
}
