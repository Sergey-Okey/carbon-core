import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

const source = readFileSync(new URL('../server/utils/timiAttachmentStore.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const meta = { name: 'fixture.txt', mimeType:'text/plain',kind:'text',size:3 }
const stream = () => new ReadableStream({ start(c) { c.enqueue(Uint8Array.from([97,98,99])); c.close() } })
function fixture(behavior = {}) {
  const calls = { mkdir:0, marker:0, unlink:0, rmdir:0, open:0, warn:0 }
  let seq=0, now=1000
  const exports = {}
  const modules = {
    'node:crypto': { randomUUID: () => 'fixture-'+(++seq) },
    'node:os': { tmpdir: () => '/private-synthetic' },
    'node:path': { join:(...parts)=>parts.join('/') },
    'node:fs': { createReadStream:()=>{throw Error('not used')} },
    'node:fs/promises': {
      mkdtemp: async () => { calls.mkdir++; if (behavior.mkdir) await behavior.mkdir(calls.mkdir); return '/private-synthetic/dir-'+calls.mkdir },
      writeFile: async () => { calls.marker++; if (behavior.marker) await behavior.marker(calls.marker) },
      rmdir: async () => { calls.rmdir++ },
      open: async () => { calls.open++; return { write:async (_,offset,length)=>({bytesWritten:length}), close:async()=>{} } },
      unlink: async () => { calls.unlink++; if(behavior.unlink) await behavior.unlink(calls.unlink) },
    },
    './timiAttachmentPolicy': {
      MAX_TIMI_ATTACHMENT_BYTES: 300*1024*1024, TIMI_ATTACHMENT_TTL_MS:15*60_000,TIMI_ATTACHMENT_CHUNK_BYTES:768*1024,VIDEO_MAGIC_BYTES:12,
      textAttachmentSample:()=>({add(){},finish(){return {head:'abc',complete:true}}}),videoMagic:()=>true,
    }
  }
  runInNewContext(outputText, { exports,Buffer,Date,process:{},setInterval:()=>({unref(){}}),setTimeout,clearTimeout,console:{warn(){calls.warn++}},require:id=>{
    assert.ok(Object.hasOwn(modules,id),id);return modules[id]
  } })
  return { store:new exports.TimiAttachmentStore(()=>now), calls, advance:ms=>{now+=ms} }
}

test('temporary directory creation failure retries on the next ordinary upload, not until restart', async()=>{
  const f=fixture({mkdir:async n=>{if(n===1)throw Error('synthetic disk unavailable')}})
  await assert.rejects(f.store.init('owner',meta),/disk unavailable/)
  const ready=await f.store.init('owner',meta)
  assert.equal(ready.offset,0)
  assert.equal(f.calls.mkdir,2)
})

test('temporary marker failure only attempts local empty-dir cleanup and allows a fresh directory', async()=>{
  const f=fixture({marker:async n=>{if(n===1)throw Error('synthetic marker failure')}})
  await assert.rejects(f.store.init('owner',meta),/marker failure/)
  assert.equal(f.calls.rmdir,1)
  await f.store.init('owner',meta)
  assert.equal(f.calls.mkdir,2)
  assert.equal(f.calls.marker,2)
})

test('failed reader acquisition cannot consume permanent attachment slots', async()=>{
  const f=fixture(), locked=stream(), reader=locked.getReader()
  try {
    await assert.rejects(f.store.upload('owner',meta,locked))
    await assert.rejects(f.store.upload('owner',meta,locked))
  } finally { reader.releaseLock() }
  assert.equal(f.calls.open,0)
  await f.store.init('owner',meta)
  await f.store.init('owner',meta)
})

test('successful one-use analysis is returned even if unlink fails; sweep retries cleanup',async()=>{
  const f=fixture({unlink:async n=>{if(n===1)throw Object.assign(Error('synthetic unlink denied'),{code:'EACCES'})}})
  const uploaded=await f.store.upload('owner',meta,stream())
  let analyzes=0
  assert.equal(await f.store.analyze('owner',uploaded.id,async()=>{analyzes++;return 'complete answer'}),'complete answer')
  await assert.rejects(f.store.analyze('owner',uploaded.id,async()=>{analyzes++;return 'duplicate'}),error=>error.statusCode===404)
  assert.equal(analyzes,1)
  await f.store.sweep()
  assert.equal(f.calls.unlink,2)
  await f.store.init('owner',meta)
  await f.store.init('owner',meta)
  assert.equal(f.calls.warn,1)
})

test('failed explicit discard remains an error and successful analysis retry behavior is unchanged',async()=>{
  const f=fixture({unlink:async n=>{if(n===1)throw Object.assign(Error('synthetic unlink denied'),{code:'EACCES'})}})
  const uploaded=await f.store.upload('owner',meta,stream())
  await assert.rejects(f.store.analyze('owner',uploaded.id,async()=>{throw Error('synthetic model failure')}),/model failure/)
  assert.equal(f.store.status('owner',uploaded.id).state,'ready')
  await assert.rejects(f.store.discard('owner',uploaded.id),/unlink denied/)
  await f.store.sweep()
  assert.equal(f.calls.unlink,2)
})


test('concurrent root waiters share one attempt and a rejected attempt does not poison the next', async()=> {
  let reject, started
  const entered=new Promise(resolve=>{started=resolve})
  const failed=new Promise((_,no)=>{reject=no})
  const f=fixture({mkdir:async n=>{if(n===1){started();await failed}}})
  const a=f.store.init('owner-a',meta),b=f.store.init('owner-b',meta)
  await entered
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.calls.mkdir,1)
  reject(Error('synthetic concurrent I/O failure'))
  await Promise.all([assert.rejects(a,/concurrent I\/O failure/),assert.rejects(b,/concurrent I\/O failure/)])
  await Promise.all([f.store.init('owner-a',meta),f.store.init('owner-b',meta)])
  assert.equal(f.calls.mkdir,2)
})
