// A signed URL from D1 may only be available on its first completed response.
// Consume it within the same Workflow step and return only archive metadata.
export async function consumeExportResponse(payload, databaseName, onComplete) {
  if (payload?.status === "error" || payload?.error) {
    throw new Error(`D1 export failed for ${databaseName}.`);
  }
  // Treat any non-terminal response as active, matching Wrangler polling.
  if (payload?.status !== "complete") return { status: "active" };
  if (typeof payload.result?.signed_url !== "string" || !payload.result.signed_url) {
    throw new Error(`Cloudflare did not return a completed export URL for ${databaseName}.`);
  }
  const archive = await onComplete({
    signedUrl: payload.result.signed_url,
    filename: typeof payload.result.filename === "string" ? payload.result.filename : `${databaseName}.sql`,
  });
  return { status: "complete", archive };
}
