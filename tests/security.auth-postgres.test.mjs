import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { createError } from 'h3'
const databaseUrl=process.env.COF_TEST_POSTGRES_URL

test('synthetic PostgreSQL: login version is bound to password check and concurrent logout revocation is atomic',{skip:!databaseUrl},async t=>{
  const url=new URL(databaseUrl)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  assert.match(url.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const cfg=globalThis.useRuntimeConfig, oldError=globalThis.createError
  globalThis.createError=createError;globalThis.useRuntimeConfig=()=>({databaseUrl,authSessionSecret:randomBytes(48).toString('hex')})
  const root=fileURLToPath(new URL('../',import.meta.url))
  const jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const db=await jiti.import('../server/utils/database.ts');t.after(()=>{db.resetDatabasePool();globalThis.useRuntimeConfig=cfg;globalThis.createError=oldError})
  const {ensureAllSchemas}=await jiti.import('../server/utils/ensureSchema.ts');await ensureAllSchemas()
  const auth=await jiti.import('../server/utils/authStorage.ts')
  const guard=await jiti.import('../server/utils/sessionGuard.ts')
  const id='fixture-'+randomUUID(),email=id+'@example.test',password='synthetic-password-one',sql=db.getDatabase()
  // Exercise auth's lazy schema initializer on a fresh isolated database.
  await assert.rejects(()=>auth.loginAccount(email,password),{statusCode:401})
  await sql`INSERT INTO cof_users(id,email,name,provider,password_hash,email_verified_at,session_version) VALUES(${id},${email},'Fixture','local',${auth.hashPassword(password)},NOW(),5)`
  const login=await auth.loginAccount(email,password)
  assert.equal(login.user.id,id);assert.equal(login.sessionVersion,5)
  const results=await Promise.allSettled([auth.bumpAccountSessionVersion(id,5),auth.bumpAccountSessionVersion(id,5)])
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.statusCode===401).length,1)
  assert.equal(await auth.getAccountSessionVersion(id),6)
  assert.equal(await guard.isSessionCurrent({...login.user,sv:login.sessionVersion},true),false)
  await assert.rejects(()=>auth.bumpAccountSessionVersion(id,5),{statusCode:401})
})
