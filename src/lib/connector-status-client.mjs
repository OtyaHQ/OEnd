// Private server-only MTN/Airtel status transport. No payment submission,
// retry, ledger mutation, or public route. Works with Web Crypto and fetch.
const providers = new Set(["mtn", "airtel"]);
const statuses = new Set(["accepted","queued","submitted","pending","succeeded","failed","unknown","blocked"]);
const encode = value => new TextEncoder().encode(value);
const hex = value => Array.from(new Uint8Array(value), n => n.toString(16).padStart(2,"0")).join("");
const unavailable = () => ({kind:"unknown", reason:"connector_unavailable"});

export function createConnectorStatusClient({origin, internalSecret, hmacSecret, fetchImpl=fetch}) {
  const url=new URL(origin);
  if (url.username || url.password || url.pathname!=="/" || url.search || url.hash ||
      !(url.protocol==="https:" || (url.protocol==="http:" && url.hostname==="127.0.0.1"))) {
    throw new Error("Use an explicit private HTTPS or IPv4 loopback origin");
  }
  if ([internalSecret,hmacSecret].some(key=>typeof key!=="string" || key.length<32 || /[\r\n]/.test(key)) || internalSecret===hmacSecret) {
    throw new Error("Two separate connector credentials are required");
  }
  return Object.freeze({
    async observe({referenceId,provider}) {
      if (!providers.has(provider) || typeof referenceId!=="string" || !/^[A-Za-z0-9_-]{8,96}$/.test(referenceId)) throw new Error("Invalid mobile-money status reference");
      const path="/api/operations/"+referenceId;
      try {
        const timestamp=String(Math.floor(Date.now()/1000));
        const nonce=hex(crypto.getRandomValues(new Uint8Array(24)));
        const emptyHash=hex(await crypto.subtle.digest("SHA-256",new Uint8Array()));
        const key=await crypto.subtle.importKey("raw",encode(hmacSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
        const canonical=["GET",path,timestamp,nonce,emptyHash].join("\n");
        const signature="sha256="+hex(await crypto.subtle.sign("HMAC",key,encode(canonical)));
        const result=await fetchImpl(new URL(path,url),{method:"GET",redirect:"error",signal:AbortSignal.timeout(5000),headers:{
          accept:"application/json","x-internal-secret":internalSecret,"x-internal-timestamp":timestamp,"x-internal-nonce":nonce,"x-internal-signature":signature
        }});
        if (!result.ok) {
          await result.body?.cancel();
          return {kind:"unknown",reason:result.status===404?"reference_unconfirmed":"connector_unavailable"};
        }
        if (!result.body || !/^application\/json(?:\s*;|$)/i.test(result.headers.get("content-type")||"")) {
          await result.body?.cancel(); return unavailable();
        }
        const reader=result.body.getReader();
        const decoder=new TextDecoder("utf-8",{fatal:true});
        let size=0, text="";
        try {
          for (;;) {
            const {done,value}=await reader.read();
            if (done) break;
            size+=value.byteLength;
            if(size>32768){await reader.cancel();return unavailable();}
            text+=decoder.decode(value,{stream:true});
          }
          text+=decoder.decode();
        } finally { reader.releaseLock(); }
        const op=JSON.parse(text).operation;
        if (!op || op.reference_id!==referenceId || op.provider!==provider ||
            !["collection","disbursement"].includes(op.operation_kind) || !statuses.has(op.status)) return unavailable();
        // This is a connector observation, NOT provider verification, settlement
        // proof, or permission to retry. Never pass raw payload or references.
        return {kind:"observation",referenceId,provider,status:op.status};
      } catch { return unavailable(); }
    }
  });
}
