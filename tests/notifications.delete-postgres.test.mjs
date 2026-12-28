import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const url=process.env.COF_TEST_POSTGRES_URL
test('real loopback HTTP + PostgreSQL: only absent notification id clears the inbox', {skip:!url}, async t=>{
  const parsed=new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname),'fixture DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const runtime={runtimeMode:'production',databaseUrl:url,authSessionSecret:randomBytes(48).toString('hex'),public:{webAppUrl:'http://127.0.0.1'}}
  Object.assign(globalThis,{useRuntimeConfig:()=>runtime,createError,defineEventHandler})
  const root=fileURLToPath(new URL('../',import.meta.url)),jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const db=await jiti.import('../server/utils/database.ts')
  const auth=await jiti.import('../server/utils/authStorage.ts')
  const oauth=await jiti.import('../server/utils/oauth.ts')
  const storage=await jiti.import('../server/utils/notificationsStorage.ts')
  await (await jiti.import('../server/utils/ensureSchema.ts')).ensureAllSchemas()
  await assert.rejects(auth.getAccountById('fixture-absent-user'),error=>error.statusCode===404)
  const A='fixture-a-'+randomUUID(),B='fixture-b-'+randomUUID(),sql=db.getDatabase()
  await sql`INSERT INTO cof_users(id,email,name,provider) VALUES (${A},${A+'@example.invalid'},'Fixture A','local'),(${B},${B+'@example.invalid'},'Fixture B','local')`
  const token=oauth.sessionTokenFor(await auth.getAccountById(A),await auth.getAccountSessionVersion(A))
  const headers={authorization:'Bearer '+token}
  const a=await storage.emitNotification({userId:A,kind:'system',title:'Fixture one',body:'Synthetic only'})
  const b=await storage.emitNotification({userId:A,kind:'system',title:'Fixture two',body:'Synthetic only'})
  const other=await storage.emitNotification({userId:B,kind:'system',title:'Other fixture',body:'Synthetic only'})
  assert.ok(a.created&&b.created&&other.created)
  const router=createRouter(),app=createApp()
  router.get('/api/notifications',(await jiti.import('../server/api/notifications/index.get.ts')).default)
  router.delete('/api/notifications',(await jiti.import('../server/api/notifications/index.delete.ts')).default)
  app.use((await jiti.import('../server/middleware/04-session-guard.ts')).default)
  app.use(router)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve))
    await sql`DELETE FROM cof_notifications WHERE user_id IN (${A},${B})`
    await sql`DELETE FROM cof_users WHERE id IN (${A},${B})`
    db.resetDatabasePool()
  })
  const origin='http://127.0.0.1:'+server.address().port
  async function call(suffix='',method='GET'){
    const response=await fetch(origin+'/api/notifications'+suffix,{method,headers})
    return {status:response.status,data:await response.json()}
  }
  assert.equal((await call()).data.items.length,2)
  for(const suffix of ['?id','?id=','?id=%20','?id=invalid','?id='+a.id+'&id='+a.id]){
    assert.equal((await call(suffix,'DELETE')).status,400)
    assert.equal((await call()).data.items.length,2)
  }
  const removed=await call('?id='+a.id,'DELETE')
  assert.deepEqual(removed,{status:200,data:{removed:true,cleared:0}})
  assert.deepEqual((await call()).data.items.map(item=>item.id),[b.id])
  assert.deepEqual(await call('?id='+other.id,'DELETE'),{status:200,data:{removed:false,cleared:0}})
  assert.deepEqual(await call('','DELETE'),{status:200,data:{removed:true,cleared:1}})
  assert.equal((await call()).data.items.length,0)
  assert.equal((await storage.listNotifications(B,{limit:10})).length,1)
})
