import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID,createECDH,randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { createError } from 'h3'
const databaseUrl=process.env.COF_TEST_POSTGRES_URL
const fixtureKeys=()=>{const key=createECDH('prime256v1'); key.generateKeys();return{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}

test('synthetic PostgreSQL: push endpoint cannot transfer without both keys, old owner cannot clean new owner records',{skip:!databaseUrl},async t=>{
  const url=new URL(databaseUrl)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  assert.match(url.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const old=globalThis.useRuntimeConfig, oldError=globalThis.createError
  globalThis.createError=createError;globalThis.useRuntimeConfig=()=>({databaseUrl})
  const root=fileURLToPath(new URL('../',import.meta.url)),jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const db=await jiti.import('../server/utils/database.ts');t.after(()=>{db.resetDatabasePool();globalThis.useRuntimeConfig=old;globalThis.createError=oldError})
  const {ensureAllSchemas}=await jiti.import('../server/utils/ensureSchema.ts');await ensureAllSchemas()
  const storage=await jiti.import('../server/utils/notificationsStorage.ts')
  const endpoint='https://fcm.googleapis.com/fcm/send/'+randomUUID(), owner='fixture-a-'+randomUUID(), other='fixture-b-'+randomUUID(), keys=fixtureKeys(), different=fixtureKeys()
  const authStorage=await jiti.import('../server/utils/authStorage.ts')
  await assert.rejects(authStorage.getAccountById('fixture-absent-user'),error=>error.statusCode===404)
  const sql=db.getDatabase()
  await sql`INSERT INTO cof_users(id,email,name,provider) VALUES (${owner},${owner+'@example.invalid'},'Push fixture','local'),(${other},${other+'@example.invalid'},'Push fixture','local')`
  try {
  const original=await storage.addPushSubscription(owner,{endpoint,...keys});assert.ok(original)
  assert.equal(await storage.addPushSubscription(other,{endpoint,...different}),null)
  assert.equal(await storage.addPushSubscription(other,{endpoint,p256dh:keys.p256dh,auth:different.auth}),null)
  assert.equal((await storage.listPushSubscriptions(owner)).length,1)
  assert.equal((await storage.listPushSubscriptions(other)).length,0)
  assert.equal(await storage.addPushSubscription(other,{endpoint,...keys}),original,'same device can transfer with matching endpoint + keys')
  assert.equal(await storage.removePushSubscription(owner,endpoint),false)
  assert.equal(await storage.markSubscriptionError(owner,endpoint),false)
  assert.equal((await storage.listPushSubscriptions(other)).length,1)
  assert.equal(await storage.removePushSubscription(other,endpoint),true)
  } finally {
    await sql`DELETE FROM cof_push_subscriptions WHERE user_id IN (${owner},${other})`
    await sql`DELETE FROM cof_users WHERE id IN (${owner},${other})`
  }
})
