// Server-only alias verification proof helper. This is not a public API and
// does not send SMS. The eventual route must authenticate the OID subject,
// apply the existing SMS rate limits, and send the server-generated code.
const validPhone = value => typeof value === 'string' && /^\+256[0-9]{9}$/.test(value)
const validOtp = value => typeof value === 'string' && /^[A-Z][0-9]{4}$/.test(value)
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128
const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
export async function aliasCodeDigest(secret, { userId, challengeId, phone, otp }) {
  if (typeof secret !== 'string' || secret.length < 32 || !validId(userId) ||
      !validId(challengeId) || !validPhone(phone) || !validOtp(otp)) throw new Error('Invalid alias proof')
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const bytes = await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify(['otya-phone-alias-v1',userId,challengeId,phone,otp])))
  return 'hmac-sha256:'+hex(new Uint8Array(bytes))
}
export async function confirmVerifiedPhoneAlias(db, { userId, challengeId, otp, secret }) {
  if (!validId(userId) || !validId(challengeId) || !validOtp(otp) || typeof secret !== 'string' || secret.length < 32) return false
  const challenge=await db.prepare(
    "SELECT phone_e164 FROM oid_phone_alias_challenges WHERE id=?1 AND user_id=?2 AND status='PENDING' AND attempt_count<5 AND datetime(expires_at)>CURRENT_TIMESTAMP"
  ).bind(challengeId,userId).first()
  if (!challenge || !validPhone(challenge.phone_e164)) return false
  const digest=await aliasCodeDigest(secret,{userId,challengeId,phone:challenge.phone_e164,otp})
  // Invalid attempts are counted by the database, not by untrusted request data.
  const incorrect=await db.prepare(
    "UPDATE oid_phone_alias_challenges SET attempt_count=attempt_count+1,status=CASE WHEN attempt_count+1>=5 THEN 'LOCKED' ELSE 'PENDING' END WHERE id=?1 AND user_id=?2 AND status='PENDING' AND attempt_count<5 AND datetime(expires_at)>CURRENT_TIMESTAMP AND code_digest<>?3"
  ).bind(challengeId,userId,digest).run()
  if (Number(incorrect.meta?.changes || 0)!==0) return false
  // Consume and attach atomically. Unique constraints prevent a competing
  // primary or alias assignment from committing, and proof cannot be reused.
  const at=new Date().toISOString()
  try {
    const result=await db.batch([
      db.prepare("UPDATE oid_phone_alias_challenges SET status='CONSUMED',consumed_at=?1 WHERE id=?2 AND user_id=?3 AND status='PENDING' AND attempt_count<5 AND datetime(expires_at)>CURRENT_TIMESTAMP AND code_digest=?4").bind(at,challengeId,userId,digest),
      db.prepare("INSERT INTO oid_verified_phone_aliases(id,user_id,phone_e164,proof_id,verified_at) SELECT ?1,user_id,phone_e164,id,?2 FROM oid_phone_alias_challenges WHERE id=?3 AND user_id=?4 AND status='CONSUMED' AND consumed_at=?2 AND code_digest=?5").bind(crypto.randomUUID(),at,challengeId,userId,digest),
    ])
    return Number(result[0]?.meta?.changes || 0)===1 && Number(result[1]?.meta?.changes || 0)===1
  } catch { return false }
}
