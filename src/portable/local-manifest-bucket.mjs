// Local small-object subset needed by OBackup's real manifest writer.
// No SQL archive buffering, public access, encryption or cloud operations.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { openSync,closeSync,statSync,realpathSync,existsSync } from "node:fs";
import { join } from "node:path";
const LIMIT=1024*1024;
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
function keyName(key){
  if(typeof key!=="string"||key.length>512||!key.endsWith(".json")||!/^[-a-zA-Z0-9_./]+$/.test(key)||key.split("/").some(x=>!x||x==="."||x===".."))throw new Error("Invalid manifest key");
  return key;
}
function metadata(input){
  const obj=input??{};
  if(typeof obj!=="object"||Array.isArray(obj)||Object.values(obj).some(v=>typeof v!=="string"))throw new Error("Invalid metadata");
  const json=JSON.stringify(obj);
  if(Buffer.byteLength(json)>8192)throw new Error("Metadata limit");
  return json;
}
export function openLocalManifestBucket(directory){
  const root=realpathSync(directory),info=statSync(root);
  if(!info.isDirectory()||info.uid!==process.getuid()||(info.mode&0o077))throw new Error("Private local directory required");
  const file=join(root,"otya-manifests.sqlite");
  if(existsSync(file)){
    const st=statSync(file);if(realpathSync(file)!==file||!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077))throw new Error("Unsafe manifest database");
  }else closeSync(openSync(file,"wx",0o600));
  const db=new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS portable_manifest_objects(key TEXT PRIMARY KEY, body BLOB NOT NULL, size INTEGER NOT NULL, etag TEXT NOT NULL, http TEXT NOT NULL, custom TEXT NOT NULL)");
  const read=key=>{
    const row=db.prepare("SELECT * FROM portable_manifest_objects WHERE key=?").get(keyName(key));
    if(!row)return null;
    if(row.size!==row.body.byteLength||sha(row.body)!==row.etag)throw new Error("Manifest integrity failure");
    return row;
  };
  const description=r=>({key:r.key,size:r.size,etag:r.etag,httpMetadata:JSON.parse(r.http),customMetadata:JSON.parse(r.custom)});
  return Object.freeze({
    async put(key,input,options={}){
      keyName(key);
      if(typeof input!=="string"&&!(input instanceof Uint8Array))throw new Error("Small manifest body required");
      const body=Buffer.from(input);if(!body.length||body.length>LIMIT)throw new Error("Manifest size limit");
      const etag=sha(body),http=metadata(options.httpMetadata),custom=metadata(options.customMetadata);
      // No overwrite. Retrying identical content succeeds; a conflict is visible.
      db.prepare("INSERT OR IGNORE INTO portable_manifest_objects VALUES(?,?,?,?,?,?)").run(key,body,body.length,etag,http,custom);
      const stored=read(key);
      if(stored.etag!==etag||stored.http!==http||stored.custom!==custom)throw new Error("Manifest key conflict");
      return description(stored);
    },
    async head(key){const row=read(key);return row?description(row):null;},
    async get(key,options={}){
      const row=read(key);if(!row)return null;
      if(options.onlyIf?.etagMatches!==undefined&&options.onlyIf.etagMatches!==row.etag)return null;
      return {...description(row),text:async()=>Buffer.from(row.body).toString("utf8")};
    },
    close(){db.close();}
  });
}
