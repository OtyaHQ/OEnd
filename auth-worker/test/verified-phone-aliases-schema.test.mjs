import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { aliasCodeDigest, confirmVerifiedPhoneAlias } from '../src/verified-phone-aliases.mjs'
const source = readFileSync(new URL('../schema/proposed/verified_phone_aliases.sql', import.meta.url), 'utf8')
function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY, phone_number TEXT UNIQUE, phone_verified_at TEXT); INSERT INTO users VALUES ('a','+256700000001',CURRENT_TIMESTAMP),('b','+256700000002',CURRENT_TIMESTAMP),('c',NULL,NULL)")
  db.exec(source)
  return db
}
function proof(db,id,user,phone) {
  db.prepare("INSERT INTO oid_phone_alias_challenges(id,user_id,phone_e164,code_digest,expires_at,status,consumed_at) VALUES (?,?,?,?,datetime('now','+10 minutes'),'CONSUMED',CURRENT_TIMESTAMP)").run(id,user,phone,'hmac-sha256:'+'a'.repeat(64))
}
function attach(db,id,user,phone,proofId) {
  db.prepare("INSERT INTO oid_verified_phone_aliases(id,user_id,phone_e164,proof_id) VALUES (?,?,?,?)").run(id,user,phone,proofId)
}
test('one customer can hold multiple independently verified numbers without changing the primary', () => {
  const db=fixture()
  try {
    proof(db,'p1','a','+256700000003'); attach(db,'a1','a','+256700000003','p1')
    proof(db,'p2','a','+256700000004'); attach(db,'a2','a','+256700000004','p2')
    assert.equal(db.prepare("SELECT count(*) AS n FROM oid_verified_phone_aliases WHERE user_id='a'").get().n,2)
    assert.equal(db.prepare("SELECT phone_number FROM users WHERE id='a'").get().phone_number,'+256700000001')
    assert.equal(db.prepare("SELECT count(*) AS n FROM users").get().n,3)
    assert.throws(()=>db.exec("UPDATE users SET phone_number='+256700000003' WHERE id='b'"),/PHONE_ALREADY_ALIAS/)
  } finally {db.close()}
})
test('cannot attach a number from another identity, a primary, a reused proof or unverified account', () => {
  const db=fixture()
  try {
    proof(db,'p1','a','+256700000003')
    assert.throws(()=>attach(db,'bad','b','+256700000003','p1'),/ALIAS_REQUIRES_VERIFIED_OWNERSHIP/)
    assert.throws(()=>attach(db,'bad','a','+256700000004','p1'),/ALIAS_REQUIRES_VERIFIED_OWNERSHIP/)
    attach(db,'a1','a','+256700000003','p1')
    proof(db,'p2','b','+256700000003')
    assert.throws(()=>attach(db,'b1','b','+256700000003','p2'),/UNIQUE/)
    proof(db,'p3','a','+256700000002')
    assert.throws(()=>attach(db,'a2','a','+256700000002','p3'),/PHONE_ALREADY_PRIMARY/)
    proof(db,'p4','c','+256700000005')
    assert.throws(()=>attach(db,'c1','c','+256700000005','p4'),/ALIAS_REQUIRES_VERIFIED_OWNERSHIP/)
    assert.throws(()=>db.exec("UPDATE oid_verified_phone_aliases SET user_id='b' WHERE id='a1'"),/VERIFIED_ALIAS_IMMUTABLE/)
    db.exec("DELETE FROM oid_verified_phone_aliases WHERE id='a1'")
    assert.throws(()=>attach(db,'a2','a','+256700000003','p1'),/ALIAS_REQUIRES_VERIFIED_OWNERSHIP/)
  } finally {db.close()}
})

// This adapter executes the same conditional SQL and atomic batch used by D1.
function adapter(sql){return {
 prepare(query){let args=[];return {bind(...v){args=v;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return this.execute()},execute(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}}},
 async batch(stmts){sql.exec('BEGIN');try{const result=stmts.map(s=>s.execute());sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}
}}
test('an independently keyed OTP attaches an alias once and rejects wrong identity/code',async()=>{
 const sql=fixture(),db=adapter(sql),secret='test-only-secret-with-at-least-32-characters'
 try{
  const userId='a',challengeId='challenge',phone='+256700000003',otp='A1234'
  const digest=await aliasCodeDigest(secret,{userId,challengeId,phone,otp})
  sql.prepare("INSERT INTO oid_phone_alias_challenges(id,user_id,phone_e164,code_digest,expires_at) VALUES (?,?,?,?,datetime('now','+10 minutes'))").run(challengeId,userId,phone,digest)
  assert.equal(await confirmVerifiedPhoneAlias(db,{userId:'b',challengeId,otp,secret}),false)
  assert.equal(await confirmVerifiedPhoneAlias(db,{userId,challengeId,otp:'A1235',secret}),false)
  assert.equal(sql.prepare('SELECT attempt_count FROM oid_phone_alias_challenges').get().attempt_count,1)
  assert.equal(await confirmVerifiedPhoneAlias(db,{userId,challengeId,otp,secret}),true)
  assert.equal(await confirmVerifiedPhoneAlias(db,{userId,challengeId,otp,secret}),false)
  assert.equal(sql.prepare('SELECT phone_e164 FROM oid_verified_phone_aliases').get().phone_e164,phone)
  assert.equal(sql.prepare('SELECT status FROM oid_phone_alias_challenges').get().status,'ATTACHED')
 }finally{sql.close()}
})
