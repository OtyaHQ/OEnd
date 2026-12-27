// Compute a digest using a runtime-provided writable digest stream.
// Wait for both writers on every chunk, avoiding unbounded tee buffering.
function hex(buffer) {
  return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");
}

export async function streamDigest(readable, writable, digestStream) {
  const reader = readable.getReader();
  const output = writable.getWriter();
  const digest = digestStream.getWriter();
  // Register a rejection handler before any writes; await it below.
  const digestResult = digestStream.digest;
  digestResult.catch(() => {});
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      await Promise.all([output.write(value), digest.write(value)]);
    }
    await Promise.all([output.close(), digest.close()]);
    return hex(await digestResult);
  } catch (error) {
    await Promise.allSettled([reader.cancel(), output.abort(), digest.abort()]);
    throw error;
  } finally {
    reader.releaseLock();
    output.releaseLock();
    digest.releaseLock();
  }
}

export async function sha256Stream(readable, digestStream) {
  const digestResult = digestStream.digest;
  digestResult.catch(() => {});
  await readable.pipeTo(digestStream);
  return hex(await digestResult);
}
