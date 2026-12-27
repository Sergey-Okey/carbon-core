import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { randomBytes, randomUUID } from 'node:crypto'

const databaseUrl=process.env.COF_TEST_POSTGRES_URL

test('PostgreSQL: concurrent bootstrap accepts exactly one admin', {skip:!databaseUrl}, async t=>{
  const url=new URL(databaseUrl)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  assert.match(url.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const old=globalThis.useRuntimeConfig
  globalThis.useRuntimeConfig=()=>({databaseUrl,authSessionSecret:randomBytes(48).toString('hex')})
  const jiti=createJiti(import.meta.url)
  const db=await jiti.import('../server/utils/database.ts')
  const admin=await jiti.import('../server/utils/adminStorage.ts')
  t.after(()=>{db.resetDatabasePool();globalThis.useRuntimeConfig=old})
  const sql=db.getDatabase()
  await admin.countAdmins()
  assert.equal(await admin.countAdmins(),0,'fixture database must have no admins')
  try {
    const results=await Promise.allSettled(Array.from({length:6},()=>admin.createAdmin('fixture-'+randomUUID(),'fixture-password-1234')))
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
    assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.statusCode===409).length,5)
    assert.equal(await admin.countAdmins(),1)
  } finally {
    await sql`DELETE FROM cof_admins WHERE login LIKE 'fixture-%'`
  }
})
