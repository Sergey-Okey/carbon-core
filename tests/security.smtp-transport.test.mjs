import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { createJiti } from 'jiti'

const payload={to:'fixture@example.invalid',subject:'Fixture',text:'Fixture'}
const jiti=createJiti(import.meta.url)
const {sendMail}=await jiti.import('../server/utils/smtp.ts')

test('mail API has absolute abort deadline and never exposes provider response bodies', async t=>{
  const prev={cfg:globalThis.useRuntimeConfig,fetch:globalThis.fetch}
  globalThis.useRuntimeConfig=()=>({smtpApiUrl:'https://mail.example.invalid',smtpApiKey:'fixture-only',smtpFrom:'fixture@example.invalid'})
  t.after(()=>{globalThis.useRuntimeConfig=prev.cfg;globalThis.fetch=prev.fetch})
  t.mock.timers.enable({apis:['setTimeout']})
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,'https://mail.example.invalid')
    assert.equal(options.redirect,'error')
    return await new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('private provider details')),{once:true}))
  }
  const request=sendMail(payload)
  const rejected=assert.rejects(request,{message:'Mail transport failed'})
  t.mock.timers.tick(20_001)
  await rejected
  globalThis.fetch=async()=>new Response('private provider details',{status:503})
  await assert.rejects(sendMail(payload),{message:'Mail transport failed'})
  await assert.rejects(sendMail({...payload,to:'fixture@example.invalid\r\nX-Test: injected'}),{message:'Invalid mail envelope'})
})

test('SMTP early close fails promptly, stalled greeting is destroyed by absolute deadline', async t=>{
  const prev=globalThis.useRuntimeConfig
  // Local fake transport; never receives an envelope, auth or message.
  let close=true
  const sockets=new Set()
  const server=net.createServer(socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));if(close)socket.destroy()})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{globalThis.useRuntimeConfig=prev;for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve))})
  globalThis.useRuntimeConfig=()=>({smtpHost:'127.0.0.1',smtpPort:server.address().port,smtpUser:'fixture@example.invalid',smtpPassword:'fixture-only',smtpFrom:'fixture@example.invalid',smtpApiKey:''})
  // Avoid accidentally selecting a configured environment transport; tests never access external mail.
  delete process.env.SMTP_API_KEY
  await assert.rejects(sendMail(payload),{message:'Mail transport failed'})
  close=false
  t.mock.timers.enable({apis:['setTimeout']})
  const req=sendMail(payload), rejection=assert.rejects(req,{message:'Mail transport failed'})
  await new Promise(resolve=>server.once('connection',resolve))
  t.mock.timers.tick(20_001)
  await rejection
})
