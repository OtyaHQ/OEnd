// Single-process synthetic OID rehearsal store. Not a multi-writer,
// production D1/KV replacement. Only repository-owned SQL is accepted.
import { DatabaseSync } from "node:sqlite";
import { openSync, closeSync, unlinkSync, statSync, realpathSync, existsSync, chmodSync } from "node:fs";
import { join } from "node:path";

const syntheticId = /^synthetic-[a-z0-9-]{1,80}$/;

export function openIdentityStorage(directory, { now = Date.now } = {}) {
  const root=realpathSync(directory);
  const info=statSync(root);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error("Use an operator-owned private 0700 rehearsal directory");
  const lock=join(root,"oid-rehearsal.lock");
  const fd=openSync(lock,"wx",0o600);
  const filename=join(root,"oid-rehearsal.sqlite");
  let sqlite;
  try {
    if (existsSync(filename)) {
      if(realpathSync(filename)!==filename || !statSync(filename).isFile() || (statSync(filename).mode & 0o077)) throw new Error("Invalid private rehearsal file");
    } else { closeSync(openSync(filename,"wx",0o600)); }
    sqlite=new DatabaseSync(filename,{enableForeignKeyConstraints:true});
    chmodSync(filename,0o600);
    sqlite.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
    const objects=sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").get().n;
    if (objects===0) sqlite.exec("CREATE TABLE _otya_rehearsal_marker (version INTEGER PRIMARY KEY CHECK(version=1)); INSERT INTO _otya_rehearsal_marker VALUES(1); CREATE TABLE _otya_rehearsal_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER);");
    if (sqlite.prepare("SELECT version FROM _otya_rehearsal_marker").get()?.version!==1) throw new Error("Not a synthetic rehearsal database");
    if(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='users' AND type='table'").get()){
      for(const {id,email} of sqlite.prepare("SELECT id,email FROM users").iterate()) {
        const allowedEmail=typeof email==="string" && /^synthetic-[a-z0-9-]+@local\.invalid$/.test(email);
        if(!allowedEmail||(!syntheticId.test(id)&&! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)))throw new Error("Non-synthetic account present");
      }
    }
  } catch(e) { sqlite?.close(); closeSync(fd); unlinkSync(lock); throw e; }
  let closed=false;
  const plans=new WeakMap();
  function prepared(sql,values=[]){
    const statement=Object.freeze({
      bind(...bound){return prepared(sql,bound);},
      async first(column){const row=sqlite.prepare(sql).get(...values); if(!row)return null; if(column!==undefined){if(!Object.hasOwn(row,column))throw new Error("Unknown column");return row[column];}return {...row};},
      async all(){return execute(sql,values);},
      async run(){return execute(sql,values);}
    });
    plans.set(statement,{sql,values});
    return statement;
  }
  function execute(sql,values){
    const s=sqlite.prepare(sql);
    if(s.columns().length)return {success:true,results:s.all(...values).map(r=>({...r})),meta:{changes:0}};
    const res=s.run(...values);
    return {success:true,results:[],meta:{changes:Number(res.changes),last_row_id:Number(res.lastInsertRowid)}};
  }
  const DB=Object.freeze({
    prepare(sql){return prepared(sql);},
    async exec(sql){const started=performance.now();sqlite.exec(sql);return {count:0,duration:performance.now()-started};},
    async batch(statements){
      const work=statements.map(s=>{const p=plans.get(s);if(!p)throw new Error("Foreign database statement");return p;});
      sqlite.exec("BEGIN IMMEDIATE");
      try{const results=work.map(p=>execute(p.sql,p.values));sqlite.exec("COMMIT");return results;}
      catch(e){try{sqlite.exec("ROLLBACK");}catch{}throw e;}
    }
  });
  const validKey=k=>{if(typeof k!=="string" || !k.length || Buffer.byteLength(k)>512 || k.includes("\0"))throw new Error("Invalid KV key");return k;};
  const KV=Object.freeze({
    async get(key){const row=sqlite.prepare("SELECT value FROM _otya_rehearsal_kv WHERE key=? AND (expires IS NULL OR expires>?)").get(validKey(key),now());return row?.value??null;},
    async put(key,value,options={}){
      validKey(key);
      if(typeof value!=="string" || Buffer.byteLength(value)>1048576)throw new Error("Invalid KV value");
      const ttl=options.expirationTtl;
      if(ttl!==undefined&&(!Number.isSafeInteger(ttl)||ttl<=0||ttl>31536000))throw new Error("Invalid KV TTL");
      sqlite.prepare("INSERT INTO _otya_rehearsal_kv(key,value,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires=excluded.expires").run(key,value,ttl===undefined?null:now()+ttl*1000);
    },
    async delete(key){sqlite.prepare("DELETE FROM _otya_rehearsal_kv WHERE key=?").run(validKey(key));},
    async list({prefix="",limit=1000,cursor}={}){
      if(prefix!=="")validKey(prefix);
      if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw new Error("Invalid KV limit");
      let after="";
      if(cursor!==undefined){
        if(typeof cursor!=="string"||cursor.length>2048)throw new Error("Invalid cursor");
        const payload=JSON.parse(Buffer.from(cursor,"base64url").toString("utf8"));
        if(payload.prefix!==prefix||typeof payload.after!=="string"||!payload.after.startsWith(prefix))throw new Error("Invalid cursor");
        after=validKey(payload.after);
      }
      const rows=sqlite.prepare("SELECT key FROM _otya_rehearsal_kv WHERE substr(key,1,length(?))=? AND key>? AND (expires IS NULL OR expires>?) ORDER BY key LIMIT ?").all(prefix,prefix,after,now(),limit+1);
      const keys=rows.slice(0,limit).map(row=>({name:row.key}));
      return {keys,list_complete:rows.length<=limit,...(rows.length>limit?{cursor:Buffer.from(JSON.stringify({prefix,after:keys.at(-1).name})).toString("base64url")}:{})};
    }
  });
  return { DB, KV, sqlite, filename,
    close(){if(closed)return;closed=true;try{sqlite.close();}finally{closeSync(fd);unlinkSync(lock);}}
  };
}
