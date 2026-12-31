import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

test('private OID staging consent routes isolate accounts and block provider actions', async () => {
  const output = mkdtempSync(join(tmpdir(), 'oid-stage-'))
  const db = new DatabaseSync(':memory:')
  const savedFetch = globalThis.fetch
  try {
    // Mirror the Workers module graph without invoking Wrangler or a live provider.
    const compiled = new Set()
    // The OAuth Worker shares transport guards with OEnd. Mirror that actual
    // module in this isolated fixture, rather than substituting a test double.
    writeFileSync(join(output, 'mcp-transport.mjs'), readFileSync(new URL('../../src/lib/mcp/transport.mjs', import.meta.url), 'utf8'))
    function compile(name) {
      if (compiled.has(name)) return
      assert.match(name, /^[a-z0-9_-]+$/i)
      compiled.add(name)
      const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
      const js = stripTypeScriptTypes(source, { mode: 'transform' }).replace(
        /(from\s*|import\s*)(['"])(\.\/[^'"]+?)(\2)/g,
        (_match, prefix, quote, path) => {
          const dependency = path.slice(2).replace(/\.ts$/, '')
          compile(dependency)
          return prefix + quote + './' + dependency + '.mjs' + quote
        },
      )
      const linked = js.replace(/from\s*(['"])\.\.\/\.\.\/src\/lib\/mcp\/transport\.mjs\1/g, "from './mcp-transport.mjs'")
      writeFileSync(join(output, name + '.mjs'), linked)
    }
    compile('staging-entrypoint')
    const { default: stage } = await import(pathToFileURL(join(output, 'staging-entrypoint.mjs')).href)
    const { signJwt } = await import(pathToFileURL(join(output, 'crypto.mjs')).href)
    db.exec('PRAGMA foreign_keys=ON')
    db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'))
    db.exec(readFileSync(new URL('../migrations/20261126_user_consent.sql', import.meta.url), 'utf8'))
    db.exec("INSERT INTO users (id,email) VALUES ('fixture-a','a@example.test'),('fixture-b','b@example.test')")
    const AUTH_DB = {
      prepare(sql) {
        const stmt = db.prepare(sql)
        const bind = (params = []) => ({
          bind: (...args) => bind(args),
          first: async column => {
            const row = stmt.get(...params)
            return column ? row?.[column] : row ?? null
          },
          all: async () => ({ results: stmt.all(...params) }),
          run: async () => ({ meta: { changes: Number(stmt.run(...params).changes) } }),
        })
        return bind()
      },
      exec: async sql => db.exec(sql),
      async batch(statements) {
        db.exec('BEGIN')
        try {
          const results = await Promise.all(statements.map(statement => statement.run()))
          db.exec('COMMIT')
          return results
        } catch (error) { db.exec('ROLLBACK'); throw error }
      },
    }
    const kv = new Map()
    const AUTH_KV = { get: async key => kv.get(key) ?? null, put: async (key, value) => { kv.set(key, value) }, delete: async key => { kv.delete(key) }, list: async () => ({ keys: [], list_complete: true }) }
    const env = { AUTH_DB, AUTH_KV, AUTH_JWT_SECRET: 'x'.repeat(64), OID_STAGING_ACCESS_TOKEN: 'y'.repeat(64), EGOSMS_ENABLED: 'false' }
    const now = Math.floor(Date.now() / 1000)
    const jwt = id => signJwt({ sub: id, email: id + '@example.test', iat: now, exp: now + 600 }, env.AUTH_JWT_SECRET)
    const a = await jwt('fixture-a')
    const b = await jwt('fixture-b')
    const call = (path, method = 'GET', token = a, body, gate = true) => stage.fetch(new Request('https://oid-staging.invalid' + path, {
      method, headers: {
        ...(gate ? { 'x-oid-staging-token': env.OID_STAGING_ACCESS_TOKEN } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}),
    }), env)
    globalThis.fetch = async () => { throw new Error('Unexpected external fetch in staging consent test') }
    assert.equal((await call('/health', 'GET', a, undefined, false)).status, 404)
    assert.equal((await call('/health')).status, 200)
    for (const path of ['/auth/register','/auth/login/otp/request','/auth/phone/request','/auth/google','/auth/delete-account']) {
      assert.equal((await call(path, 'POST')).status, 404)
    }
    assert.equal((await call('/auth/consent', 'GET', 'invalid')).status, 401)
    let res = await call('/auth/consent')
    assert.equal(res.status, 200)
    assert.equal((await res.json()).consent.marketing_consent, 0)
    assert.equal((await call('/auth/consent','PATCH',a,{terms_accepted:true,terms_version:'invalid'})).status, 409)
    res = await call('/auth/consent','PATCH',a,{marketing_consent:true})
    assert.equal(res.status, 200)
    let body = await res.json()
    assert.equal(body.consent.marketing_consent, 1)
    assert.ok(body.history.some(x => x.action === 'accepted'))
    res = await call('/auth/consent','GET',b)
    assert.equal(res.status, 200)
    body = await res.json()
    assert.equal(body.consent.marketing_consent, 0)
    assert.equal(body.history.length, 0)
    res = await call('/auth/consent','PATCH',a,{marketing_consent:false})
    assert.equal(res.status, 200)
    body = await res.json()
    assert.equal(body.consent.marketing_consent, 0)
    assert.ok(body.history.some(x => x.action === 'withdrawn'))

    // Dashboard broker stays disabled by default and cannot reuse the
    // consent/API gate. Its only eligible account is a separate owner fixture.
    db.exec("INSERT INTO users (id,email,is_verified) VALUES ('synthetic-owner','owner@example.test',1)")
    const dashboardEnv = {
      ...env, OID_STAGING_DASHBOARD_AUTH_ENABLED: 'true',
      OID_STAGING_DASHBOARD_TOKEN: 'z'.repeat(64),
      OID_STAGING_OWNER_EMAIL: 'owner@example.test',
      OID_STAGING_EMAIL_API_KEY: 'test-not-a-real-provider-key',
    }
    const dashboard = (path, method = 'GET', body, token, overrides = {}) =>
      stage.fetch(new Request('https://oid-staging.invalid'+path, {
        method, headers: {
          'x-oid-staging-dashboard-token': dashboardEnv.OID_STAGING_DASHBOARD_TOKEN,
          ...(token ? {Authorization:'Bearer '+token} : {}),
          ...(body ? {'Content-Type':'application/json'} : {}),
        }, ...(body ? {body:JSON.stringify(body)} : {}),
      }), {...dashboardEnv,...overrides})
    assert.equal((await dashboard('/auth/verify','GET',undefined,a,{OID_STAGING_DASHBOARD_AUTH_ENABLED:'false'})).status,404)
    assert.equal((await dashboard('/auth/verify','GET',undefined,a,{OID_STAGING_DASHBOARD_TOKEN:env.OID_STAGING_ACCESS_TOKEN})).status,404)
    assert.equal((await dashboard('/auth/verify','GET',undefined,a,{RESEND_API_KEY:'not-allowed'})).status,503)
    assert.equal((await dashboard('/auth/verify','GET',undefined,a,{OID_STAGING_OWNER_EMAIL:'not-owner@example.test'})).status,503)
    assert.equal((await dashboard('/auth/register','POST',{})).status,404)
    assert.equal((await dashboard('/auth/consent','GET')).status,404)
    assert.equal((await dashboard('/auth/login/otp/request','POST',{email:'fixture-a@example.test'})).status,202)
    assert.equal((await dashboard('/auth/login/otp/verify','POST',{email:'fixture-a@example.test',code:'A1234'})).status,401)
    assert.equal((await dashboard('/auth/verify','GET',undefined,a)).status,401)
    const ownerJwt = await signJwt({sub:'synthetic-owner',email:'owner@example.test',iat:now,exp:now+600},env.AUTH_JWT_SECRET)
    assert.equal((await dashboard('/auth/verify','GET',undefined,ownerJwt)).status,200)
    assert.equal((await dashboard('/auth/refresh','POST',{refresh_token:'not-issued'})).status,401)
    assert.equal((await dashboard('/auth/logout','POST',{refresh_token:'not-issued'})).status,401)

    await stage.scheduled({}, env)
    assert.equal(kv.size, 0, 'unarmed scheduled smoke must perform no writes')
    const nonce = 'a'.repeat(32)
    db.exec("INSERT INTO users(id,email) VALUES ('oid-fixture-2','fixture-2@example.test'),('oid-fixture-3','fixture-3@example.test')")
    kv.set('oid-staging:smoke:request', JSON.stringify({nonce,expires:Date.now()+60000}))
    await stage.scheduled({}, env)
    const result = JSON.parse(kv.get('oid-staging:smoke:result:' + nonce))
    assert.equal(result.ok, true, JSON.stringify(result))
    assert.equal(result.checks.length, 9)
    const eventCount = db.prepare("SELECT COUNT(*) AS n FROM consent_events WHERE user_id='oid-fixture-2'").get().n
    await stage.scheduled({}, env)
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM consent_events WHERE user_id='oid-fixture-2'").get().n, eventCount)

    // Exercise the real OID handlers and D1 challenge state via a fake email
    // transport. The random one-time code never leaves this test process.
    let deliveredCode;
    let deliveries=0;
    globalThis.fetch=async (url,init) => {
      assert.equal(String(url),'https://api.resend.com/emails');
      const message=JSON.parse(init.body);
      assert.deepEqual(message.to,['owner@example.test']);
      assert.match(message.subject,/^\[Atlas staging\]/);
      if(message.tags?.some(tag=>tag.name==='purpose'&&tag.value==='sign-in-otp')){
        deliveries++;
        deliveredCode=message.text.match(/\b[A-Z][0-9]{4}\b/)?.[0];
      }
      return Response.json({id:'synthetic-delivery'});
    };
    assert.equal((await dashboard('/auth/login/otp/request','POST',{email:'owner@example.test'})).status,202);
    assert.equal(deliveries,1);
    assert.match(deliveredCode,/^[A-Z][0-9]{4}$/);
    assert.equal((await dashboard('/auth/login/otp/request','POST',{email:'owner@example.test'})).status,202);
    assert.equal(deliveries,1,'resend cooldown must prevent duplicate delivery');
    const login=await dashboard('/auth/login/otp/verify','POST',{email:'owner@example.test',code:deliveredCode});
    assert.equal(login.status,200);
    const session=await login.json();
    assert.equal(session.user.id,'synthetic-owner');
    assert.equal((await dashboard('/auth/login/otp/verify','POST',{email:'owner@example.test',code:deliveredCode})).status,401);
    assert.equal((await dashboard('/auth/verify','GET',undefined,session.access_token)).status,200);
    assert.equal((await dashboard('/auth/refresh','POST',{refresh_token:session.refresh_token})).status,200);
    assert.equal((await dashboard('/auth/logout','POST',{refresh_token:session.refresh_token})).status,200);
    assert.equal((await dashboard('/auth/refresh','POST',{refresh_token:session.refresh_token})).status,401);

    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  } finally {
    globalThis.fetch = savedFetch
    db.close()
    rmSync(output, { recursive: true, force: true })
  }
})

