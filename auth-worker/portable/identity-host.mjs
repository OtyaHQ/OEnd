// Company-owned synthetic rehearsal. This deliberately cannot issue tokens,
// accept production identities, or replace the live OID signing authority.
import { createServer } from "node:http";
import { openSync, readFileSync, closeSync, fstatSync, constants, realpathSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { verifyJwt } from "../src/crypto.ts";

const syntheticId = /^synthetic-[a-z0-9-]{1,80}$/;
const reply = (res, status, body) => {
  res.writeHead(status, {"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'"});
  res.end(JSON.stringify(body));
};

export function readRehearsalKey(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 256) throw new Error("Use a private 0600 synthetic key file");
    const key = readFileSync(fd, "utf8").trim();
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error("Expected a 32-byte hex synthetic key");
    return key;
  } finally { closeSync(fd); }
}

export function createIdentityRehearsal({ database, key }) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error("Expected a 32-byte hex synthetic key");
  const file = realpathSync(database);
  if (!statSync(file).isFile()) throw new Error("Expected an existing synthetic OID database");
  const db = new DatabaseSync(file, { readOnly: true });
  let lookup;
  try {
    db.exec("PRAGMA query_only=ON");
    lookup = db.prepare("SELECT email, is_verified FROM users WHERE id=? LIMIT 1");
    // Reject a database that contains any normal account, including a mixed
    // production/synthetic snapshot. Do not use this service for real users.
    const ids = db.prepare("SELECT id FROM users").iterate();
    for (const row of ids) if (!syntheticId.test(row.id)) throw new Error("Non-synthetic identity detected");
  } catch (err) { db.close(); throw err; }
  const server = createServer({ maxHeaderSize: 16384, headersTimeout: 5000, requestTimeout: 10000 }, async (req,res) => {
    if (req.socket.remoteAddress !== "127.0.0.1" || req.headers.host !== "127.0.0.1:" + server.address().port) return reply(res,403,{error:"loopback_only"});
    if (req.method !== "GET") return reply(res,405,{error:"read_only"});
    if (req.headers["transfer-encoding"] || (req.headers["content-length"] && req.headers["content-length"] !== "0")) return reply(res,400,{error:"body_not_allowed"});
    if (req.url === "/health") return reply(res,200,{service:"OID",rehearsal:true,readOnly:true});
    if (req.url !== "/auth/verify") return reply(res,404,{error:"not_found"});
    const values = req.headersDistinct.authorization;
    if (values?.length !== 1 || !values[0].startsWith("Bearer ") || values[0].length > 8192) return reply(res,401,{ok:false,error:"unauthorized"});
    try {
      const payload = await verifyJwt(values[0].slice(7),key);
      if (!payload || !syntheticId.test(payload.sub)) return reply(res,401,{ok:false,error:"unauthorized"});
      const row = lookup.get(payload.sub);
      if (!row) return reply(res,401,{ok:false,error:"unauthorized"});
      const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : null;
      const claimed = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
      return reply(res,200,{ok:true,user_id:payload.sub,email,email_verified:row.is_verified===1 && Boolean(email) && email===claimed});
    } catch { return reply(res,503,{error:"identity_service_unavailable"}); }
  });
  server.maxConnections = 32;
  server.maxRequestsPerSocket = 100;
  let closed = false;
  const dispose = () => { if (!closed) { closed=true; db.close(); } };
  server.once("close",dispose);
  return Object.freeze({
    async listen(port=0) {
      if (closed) throw new Error("host closed");
      await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",()=>{server.off("error",reject);resolve();});});
      return "http://127.0.0.1:" + server.address().port;
    },
    async close() {
      if (closed) return;
      if (!server.listening) return dispose();
      await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
    }
  });
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [ack,database,keyFile,port="8789"] = process.argv.slice(2);
  if (ack!=="--synthetic-rehearsal" || !database || !keyFile || !/^\d+$/.test(port) || Number(port)<1 || Number(port)>65535) {
    console.error("Usage: node auth-worker/portable/identity-host.mjs --synthetic-rehearsal <synthetic.sqlite> <private-key-file> [port]");
    process.exitCode=1;
  } else {
    let host;
    try {
      host=createIdentityRehearsal({database,key:readRehearsalKey(keyFile)});
      console.log("OID read-only rehearsal: "+await host.listen(Number(port)));
      for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>host.close().catch(()=>{process.exitCode=1;}));
    } catch { await host?.close().catch(()=>{}); console.error("Unable to start synthetic identity rehearsal."); process.exitCode=1; }
  }
}
