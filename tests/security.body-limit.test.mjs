import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { createApp, toNodeListener, defineEventHandler, readBody, getRequestWebStream } from 'h3'
import { createJiti } from 'jiti'

test('real H3 server bounds chunked and fixed API bodies (including DELETE), preserves streaming route', async t=>{
  const prev={handler:globalThis.defineEventHandler,limit:process.env.BODY_LIMIT_BYTES}
  globalThis.defineEventHandler=defineEventHandler;process.env.BODY_LIMIT_BYTES='64'
  t.after(()=>{globalThis.defineEventHandler=prev.handler;if(prev.limit===undefined)delete process.env.BODY_LIMIT_BYTES;else process.env.BODY_LIMIT_BYTES=prev.limit})
  const jiti=createJiti(import.meta.url)
  const middleware=(await jiti.import('../server/middleware/02-body-limit.ts')).default
  const app=createApp()
  app.use(middleware)
  app.use('/api/echo',defineEventHandler(async e=>({body:await readBody(e)})))
  app.use('/api/ai/vision',defineEventHandler(async e=>{
    const reader=getRequestWebStream(e).getReader();let count=0
    for(;;){const item=await reader.read();if(item.done)break;count+=item.value.length}
    return {count}
  }))
  const server=createServer(toNodeListener(app));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const send=(path,method,chunks,declared)=>new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{'content-type':'application/json',...(declared===undefined?{'transfer-encoding':'chunked'}:{'content-length':declared})}},res=>{
      const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>resolve({status:res.statusCode,result:JSON.parse(Buffer.concat(parts).toString())}))
    });req.on('error',reject);for(const chunk of chunks)req.write(chunk);req.end()
  })
  for(const method of ['POST','PATCH','DELETE']){
    assert.deepEqual(await send('/api/echo',method,['{"a":','1}']),{status:200,result:{body:{a:1}}})
    assert.equal((await send('/api/echo',method,['a'.repeat(40),'b'.repeat(40)])).status,413)
  }
  assert.equal((await send('/api/echo','POST',['x'.repeat(80)],80)).status,413)
  assert.deepEqual(await send('/api/ai/vision','POST',['a'.repeat(40),'b'.repeat(40)]),{status:200,result:{count:80}})
})
