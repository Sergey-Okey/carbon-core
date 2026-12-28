import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createJiti } from 'jiti'
import { createError } from 'h3'
import { fileURLToPath } from 'node:url'

const url=process.env.COF_TEST_POSTGRES_URL
test('isolated PostgreSQL: verified address rotation invalidates old reset links, unchanged address retains current link', {skip:!url}, async()=>{
  const parsed=new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname),'fixture DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  globalThis.useRuntimeConfig=()=>({databaseUrl:url})
  globalThis.createError=createError
  const root=fileURLToPath(new URL('../',import.meta.url))
  const jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const auth=await jiti.import('../server/utils/authStorage.ts')
  const db=await jiti.import('../server/utils/database.ts')
  const {TERMS_VERSION}=await jiti.import('../shared/legal.ts')
  const oldEmail='old-'+randomUUID()+'@example.invalid', newEmail='new-'+randomUUID()+'@example.invalid'
  const profile={id:'google:'+randomUUID(),provider:'google',name:'Synthetic OAuth fixture',avatar:'',email:oldEmail}
  let user
  try {
    user=(await auth.upsertOAuthAccount(profile,TERMS_VERSION)).user
    const unchangedLink=await auth.createPasswordResetToken(oldEmail)
    assert.ok(unchangedLink?.token)
    assert.equal((await auth.upsertOAuthAccount({...profile,name:'Same verified address'},TERMS_VERSION)).user.id,user.id)
    assert.equal((await auth.resetAccountPassword(unchangedLink.token,'synthetic-password-one')).email,oldEmail)
    const outstanding=await auth.createPasswordResetToken(oldEmail)
    assert.ok(outstanding?.token)
    const rotated=(await auth.upsertOAuthAccount({...profile,email:newEmail},TERMS_VERSION)).user
    assert.equal(rotated.id,user.id)
    assert.equal(rotated.email,newEmail)
    await assert.rejects(auth.resetAccountPassword(outstanding.token,'synthetic-password-two'),e=>e.statusCode===400)
    assert.equal(await auth.createPasswordResetToken(oldEmail),null)
    assert.equal(await auth.getAccountSessionVersion(user.id),1,'address update does not silently change session policy')
    const newLink=await auth.createPasswordResetToken(newEmail)
    assert.ok(newLink?.token)
    assert.equal((await auth.resetAccountPassword(newLink.token,'synthetic-password-new')).email,newEmail)
    assert.equal(await auth.getAccountSessionVersion(user.id),2)
    // Issuance competing with the verified rotation is either refused or
    // invalidated by that rotation. It cannot leave a valid old-address link.
    const finalEmail='final-'+randomUUID()+'@example.invalid'
    const [issued,final]=await Promise.all([
      auth.createPasswordResetToken(newEmail),
      auth.upsertOAuthAccount({...profile,email:finalEmail},TERMS_VERSION),
    ])
    assert.equal(final.user.id,user.id)
    assert.equal(final.user.email,finalEmail)
    if(issued) await assert.rejects(auth.resetAccountPassword(issued.token,'synthetic-password-race'),e=>e.statusCode===400)
    assert.equal((await auth.getAccountById(user.id)).email,finalEmail)
    const linkedProfile={id:'yandex:'+randomUUID(),provider:'yandex',name:'Synthetic linked profile',avatar:'',email:finalEmail}
    assert.equal((await auth.upsertOAuthAccount(linkedProfile,TERMS_VERSION)).user.id,user.id,'unchanged verified email linking remains compatible')
    // A concurrent address change must invalidate the selected by-email
    // account before the linking UPDATE, rather than authenticate stale identity.
    let linking
    const newerEmail='newer-'+randomUUID()+'@example.invalid'
    await db.withDatabaseTransaction(async tx=>{
      await tx`SELECT id FROM cof_users WHERE id=${user.id} FOR UPDATE`
      linking=auth.upsertOAuthAccount(linkedProfile,TERMS_VERSION).then(
        () => ({status:200}), e => ({status:e.statusCode})
      )
      let blocked=0
      for(let attempt=0;attempt<100&&blocked<1;attempt++){
        await tx`SELECT pg_stat_clear_snapshot()`
        blocked=Number((await tx`SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%name = COALESCE(NULLIF%'`)[0].count)
        if(blocked<1)await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(blocked,1,'wait for the actual concurrent owner-row update')
      await tx`UPDATE cof_users SET email=${newerEmail} WHERE id=${user.id}`
    })
    assert.deepEqual(await linking,{status:409})
    assert.equal((await auth.getAccountById(user.id)).email,newerEmail)
  } finally {
    if(user) await db.getDatabase()`DELETE FROM cof_users WHERE id=${user.id}`
    db.resetDatabasePool()
  }
})
