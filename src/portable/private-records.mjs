// Operator-owned encrypted objects and in-app notifications. Server derives
// owner from a verified identity; never accept caller-selected owners in HTTP.
import {DatabaseSync} from "node:sqlite";
import {createCipheriv,createDecipheriv,createHmac,randomBytes} from "node:crypto";
import {statSync,realpathSync,existsSync,openSync,closeSync} from "node:fs";
import {join} from "node:path";
export const PRIVATE_OBJECT_LIMITS=Object.freeze({active:512,bytes:8*1024*1024,lifetimeIds:4096});
const identifier=/^[a-zA-Z0-9_-]{1,96}$/;
export function openPrivateRecords(directory,{key}={}){
  if(typeof key!=="string"||!/^[a-f0-9]{64}$/.test(key))throw new Error("Separate records key required");
  const secret=Buffer.from(key,"hex"),root=realpathSync(directory),s=statSync(root);
  if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077))throw new Error("Private records directory required");
  const file=join(root,"otya-records.sqlite");
  if(existsSync(file)){
    const info=statSync(file);
    if(realpathSync(file)!==file||!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077))throw new Error("Unsafe records file");
  }else closeSync(openSync(file,"wx",0o600));
  const db=new DatabaseSync(file);
  const hash=(value)=>createHmac("sha256",secret).update(value).digest("hex");
  try{
    db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS record_key (id INTEGER PRIMARY KEY CHECK(id=1),check_value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS records (owner TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,digest TEXT NOT NULL,iv BLOB NOT NULL,tag BLOB NOT NULL,data BLOB NOT NULL,seen INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,kind,id)); CREATE UNIQUE INDEX IF NOT EXISTS receipt_owner_unique ON records(id) WHERE kind='receipt'; CREATE TABLE IF NOT EXISTS object_tombstones (owner TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(owner,id))");
    db.prepare("INSERT OR IGNORE INTO record_key VALUES(1,?)").run(hash("otya-records-v1"));
    if(db.prepare("SELECT check_value FROM record_key WHERE id=1").get().check_value!==hash("otya-records-v1"))throw new Error("Incorrect records key");
  }catch(e){db.close();throw e;}
  function scope(owner,id){if(typeof owner!=="string"||!identifier.test(owner)||(id!==undefined&&(typeof id!=="string"||!identifier.test(id))))throw new Error("Invalid record scope");return hash("owner:"+owner);}
  function decode(row){
    const d=createDecipheriv("aes-256-gcm",secret,row.iv,{authTagLength:16});
    d.setAAD(Buffer.from([row.owner,row.kind,row.id].join(":")));d.setAuthTag(row.tag);
    return Buffer.concat([d.update(row.data),d.final()]);
  }
  function put(owner,kind,id,data){
    const o=scope(owner,id);
    if(!Buffer.isBuffer(data)||data.length>1048576)throw new Error("Record must be a buffer up to 1 MiB");
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",secret,iv,{authTagLength:16}),digest=hash(data);
    cipher.setAAD(Buffer.from([o,kind,id].join(":")));
    const encrypted=Buffer.concat([cipher.update(data),cipher.final()]);
    db.exec("BEGIN IMMEDIATE");
    try{
      if(kind==="object"&&db.prepare("SELECT 1 FROM object_tombstones WHERE owner=? AND id=?").get(o,id))throw new Error("Record idempotency conflict");
      // Existing exact replays remain possible even when at capacity. New objects
      // check count and encrypted byte length in the same write transaction.
      if(kind==="object"&&!db.prepare("SELECT 1 FROM records WHERE owner=? AND kind='object' AND id=?").get(o,id)){
        const active=db.prepare("SELECT count(*) AS n,coalesce(sum(length(data)),0) AS bytes FROM records WHERE owner=? AND kind='object'").get(o);
        const deleted=db.prepare("SELECT count(*) AS n FROM object_tombstones WHERE owner=?").get(o).n;
        if(active.n>=PRIVATE_OBJECT_LIMITS.active||active.bytes+data.length>PRIVATE_OBJECT_LIMITS.bytes||active.n+deleted>=PRIVATE_OBJECT_LIMITS.lifetimeIds)throw new Error("Private object quota exceeded");
      }
      db.prepare("INSERT OR IGNORE INTO records(owner,kind,id,digest,iv,tag,data) VALUES(?,?,?,?,?,?,?)").run(o,kind,id,digest,iv,cipher.getAuthTag(),encrypted);
      if(db.prepare("SELECT digest FROM records WHERE owner=? AND kind=? AND id=?").get(o,kind,id)?.digest!==digest)throw new Error("Record idempotency conflict");
      db.exec("COMMIT");return id;
    }catch(e){db.exec("ROLLBACK");throw e;}
  }
  return Object.freeze({
    putObject(owner,id,data){return put(owner,"object",id,data);},
    getObject(owner,id){const row=db.prepare("SELECT * FROM records WHERE owner=? AND kind='object' AND id=?").get(scope(owner,id),id);return row?decode(row):null;},
    listObjects(owner,{after="",limit=25}={}){
      if(typeof after!=="string"||(after&&!identifier.test(after))||!Number.isInteger(limit)||limit<1||limit>100)throw new Error("Invalid pagination");
      return db.prepare("SELECT id,length(data) AS bytes FROM records WHERE owner=? AND kind='object' AND id>? ORDER BY id LIMIT ?").all(scope(owner),after,limit).map(({id,bytes})=>({id,bytes}));
    },
    deleteObject(owner,id){
      const o=scope(owner,id);db.exec("BEGIN IMMEDIATE");
      try{
        const existing=db.prepare("SELECT 1 FROM records WHERE owner=? AND kind='object' AND id=?").get(o,id);
        const deleted=db.prepare("SELECT 1 FROM object_tombstones WHERE owner=? AND id=?").get(o,id);
        if(existing){
          db.prepare("INSERT OR IGNORE INTO object_tombstones(owner,id) VALUES(?,?)").run(o,id);
          db.prepare("DELETE FROM records WHERE owner=? AND kind='object' AND id=?").run(o,id);
        }
        db.exec("COMMIT");return Boolean(existing||deleted);
      }catch(e){db.exec("ROLLBACK");throw e;}
    },
    publishReceipt(owner,receipt){
      if(!receipt||typeof receipt!=="object"||!identifier.test(receipt.id||"")||typeof receipt.receiptNumber!=="string"||receipt.receiptNumber.length>128||
        receipt.currency!=="UGX"||!Number.isSafeInteger(receipt.totalAmount)||receipt.totalAmount<0||
        receipt.statusAtCapture!=="COMPLETED"||typeof receipt.completedAt!=="string"||!receipt.completedAt||
        typeof receipt.capturedAt!=="string"||!Number.isFinite(Date.parse(receipt.capturedAt)))throw new Error("Invalid receipt projection");
      const {id,receiptNumber,currency,totalAmount,statusAtCapture,completedAt,capturedAt}=receipt;
      return put(owner,"receipt",id,Buffer.from(JSON.stringify({id,receiptNumber,currency,totalAmount,statusAtCapture,completedAt,capturedAt})));
    },
    getReceipt(owner,id){const r=db.prepare("SELECT * FROM records WHERE owner=? AND kind='receipt' AND id=?").get(scope(owner,id),id);return r?JSON.parse(decode(r).toString("utf8")):null;},
    listReceipts(owner,{after="",limit=25}={}){
      if(typeof after!=="string"||(after&&!identifier.test(after))||!Number.isInteger(limit)||limit<1||limit>100)throw new Error("Invalid pagination");
      return db.prepare("SELECT * FROM records WHERE owner=? AND kind='receipt' AND id>? ORDER BY id LIMIT ?").all(scope(owner),after,limit).map(row=>JSON.parse(decode(row).toString("utf8")));
    },
    publishNotice(owner,id,text){
      if(typeof text!=="string"||!text.trim()||Buffer.byteLength(text)>4096)throw new Error("Invalid notice");
      return put(owner,"notice",id,Buffer.from(text));
    },
    listNotices(owner,{after="",limit=50}={}){
      if(typeof after!=="string"||(after&&!identifier.test(after))||!Number.isInteger(limit)||limit<1||limit>100)throw new Error("Invalid pagination");
      return db.prepare("SELECT * FROM records WHERE owner=? AND kind='notice' AND id>? ORDER BY id LIMIT ?").all(scope(owner),after,limit).map(row=>({id:row.id,text:decode(row).toString("utf8"),read:row.seen===1}));
    },
    markRead(owner,id){return Number(db.prepare("UPDATE records SET seen=1 WHERE owner=? AND kind='notice' AND id=?").run(scope(owner,id),id).changes)===1;},
    close(){db.close();}
  });
}
