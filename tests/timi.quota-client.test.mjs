import ts from 'typescript'
import { runInNewContext } from 'node:vm'
import { readFile } from 'node:fs/promises'
import * as vue from 'vue'
import * as pinia from 'pinia'
import assert from 'node:assert/strict'
import test from 'node:test'

test('quota uses bounded authoritative refresh and ignores malformed or late snapshots', async () => {
  const source=(await readFile(new URL('../composables/useTimiDemoQuota.ts', import.meta.url),'utf8')).replaceAll('import.meta.client','true')
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const exports={},auth=vue.reactive({isAuthenticated:true,currentUser:{id:'fixture'}}),access=vue.reactive({isDemo:false})
  let now=Date.parse('2026-12-28T00:00:00Z'),nextId=0
  const timers=new Map(),calls=[]
  let answer=()=>Promise.resolve({limit:3,remaining:0,resetAt:now+1000})
  const setTimeout=(fn,delay)=>{const id=++nextId;timers.set(id,{fn,at:now+delay});return id}
  const clearTimeout=id=>timers.delete(id)
  const doc={hidden:false,addEventListener(){},removeEventListener(){}}
  runInNewContext(outputText,{exports,require:n=>n==='vue'?vue:n==='pinia'?pinia:n.includes('auth.store')?{useAuthStore:()=>auth}:{useAccessStore:()=>access},
    AbortController,Date:{now:()=>now},setTimeout,clearTimeout,document:doc,$fetch:(url,opt)=>{calls.push({url,opt});return answer()}})
  const instance=pinia.createPinia();pinia.setActivePinia(instance)
  const store=exports.useTimiDemoQuota()
  async function flush(){await Promise.resolve();await vue.nextTick();await Promise.resolve();await vue.nextTick()}
  async function advance(ms){now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn()}await flush()}
  try {
    await flush();assert.equal(store.exhausted.value,true)
    answer=()=>new Promise(()=>{});await advance(1100);assert.equal(calls.length,2)
    await advance(8001);assert.equal(calls[1].opt.signal.aborted,true)
    answer=()=>Promise.resolve({limit:3,remaining:3,resetAt:0});await advance(60001)
    assert.equal(calls.length,3);assert.equal(store.exhausted.value,false);assert.equal(store.remaining.value,3)
    answer=()=>Promise.resolve({limit:3,remaining:-1,resetAt:0});await store.refresh()
    assert.equal(store.remaining.value,3)
    store.captureSession()({limit:3,remaining:999,resetAt:0});assert.equal(store.remaining.value,3)
    store.captureSession()({limit:3,remaining:0,resetAt:now+60000});assert.equal(store.exhausted.value,true)
    let resolveOld;answer=()=>new Promise(r=>resolveOld=r);const old=store.refresh()
    assert.equal(store.exhausted.value,true)
    answer=()=>Promise.resolve({limit:3,remaining:null,resetAt:0});await store.refresh(true)
    assert.equal(calls.at(-2).opt.signal.aborted,true);assert.equal(store.limited.value,false)
    resolveOld({limit:3,remaining:0,resetAt:now+60000});await old
    assert.equal(store.remaining.value,null)
    const panel=await readFile(new URL('../components/ai/TimiPanel.vue', import.meta.url),'utf8')
    assert.match(panel,/watch\(hasMediaAccess, paid => \{\s*if \(paid && timiLimited\.value\) void refreshQuota\(true\)/)
  } finally { pinia.disposePinia(instance) }
})
