import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../stores/auth.store.ts',import.meta.url),'utf8')
const begin=source.indexOf('    const currentUser = ref<AuthUser | null>(null)')
const end=source.indexOf('    async function register(',begin)
const logoutBegin=source.indexOf('    function logout(): void')
const logoutEnd=source.indexOf('    async function updateProfile(',logoutBegin)
const authSource=ts.transpileModule(source.slice(begin,end)+source.slice(logoutBegin,logoutEnd)+
  '\nmodule.exports={currentUser,isAuthenticated,authMode,cloudSessionStatus,applyServerUser,init,refreshSession,verifySessionIdentity,logout,logoutEverywhere}',{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText.replaceAll('import.meta.client','true')
const user=id=>({id,email:id+'@example.invalid',name:id,avatar:'',provider:'local'})
const defer=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}}
const error=status=>Object.assign(new Error('synthetic session failure'),{statusCode:status})
function fixture() {
  let fetch=async()=>({user:null})
  const storage=new Map(), profile={setProfileFromAuth(){},resetProfile(){}}
  const module={exports:{}}
  const context={module, exports:module.exports, ref:value=>({value}),computed:fn=>({get value(){return fn()}}),
    $fetch:(...args)=>fetch(...args),getBackendUrl:path=>path,getBackendFetchOptions:()=>({}),
    useUserStore:()=>profile,useAccessStore:()=>({syncSubscription(){}}),
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    window:{location:{search:''}},URLSearchParams,finishLoginHint(){},browserLog:{info(){},warn(){},error(){}},
    isUnauthorizedError:e=>Number(e?.statusCode??e?.status??0)===401,
  }
  runInNewContext(authSource,context)
  return {...module.exports, set fetch(handler){fetch=handler}, storage,
    login(id){module.exports.applyServerUser(user(id),undefined,true)},
    cached(id){module.exports.currentUser.value=user(id);module.exports.isAuthenticated.value=true;module.exports.authMode.value='cloud'}
  }
}
test('transient session unavailability preserves cached identity but does not authorize cloud verification',async()=>{
  const f=fixture();f.cached('fixture-a')
  f.fetch=async()=>{throw error(503)}
  await f.init({force:true})
  assert.equal(f.currentUser.value.id,'fixture-a')
  assert.equal(f.isAuthenticated.value,true)
  assert.equal(f.cloudSessionStatus.value,'unverified')
  assert.equal(await f.verifySessionIdentity('fixture-a'),false)
  assert.equal(f.currentUser.value.id,'fixture-a')
  f.fetch=async()=>({user:user('fixture-a')})
  assert.equal(await f.verifySessionIdentity('fixture-a'),true)
  assert.equal(f.cloudSessionStatus.value,'verified')
  f.fetch=async()=>{throw error(401)}
  assert.equal(await f.verifySessionIdentity('fixture-a'),false)
  assert.equal(f.currentUser.value,null)
  assert.equal(f.cloudSessionStatus.value,'none')
})
test('late stale verification error cannot clear newer account or renewed same-ID login',async()=>{
  for(const nextId of ['fixture-b','fixture-a']) {
    const f=fixture();f.login('fixture-a')
    const pending=defer();f.fetch=()=>pending.promise
    const verification=f.verifySessionIdentity('fixture-a')
    f.login(nextId);pending.reject(error(401))
    assert.equal(await verification,false)
    assert.equal(f.currentUser.value.id,nextId)
    assert.equal(f.cloudSessionStatus.value,'verified')
  }
})
test('late init or refresh response does not apply stale account after a new login',async()=>{
  for(const action of ['init','refreshSession']) {
    const f=fixture();f.cached('fixture-a')
    const pending=defer();f.fetch=()=>pending.promise
    const result=f[action]({force:true})
    f.login('fixture-b');pending.resolve({user:user('fixture-a')})
    await result
    assert.equal(f.currentUser.value.id,'fixture-b')
    assert.equal(f.cloudSessionStatus.value,'verified')
  }
})
test('confirmed cookie identity mismatch clears the old cached account; transient refresh does not',async()=>{
  const f=fixture();f.login('fixture-a')
  f.fetch=async()=>{throw error(503)}
  assert.equal((await f.refreshSession()).success,false)
  assert.equal(f.currentUser.value.id,'fixture-a')
  assert.equal(f.cloudSessionStatus.value,'unverified')
  f.fetch=async()=>({user:user('fixture-b')})
  assert.equal(await f.verifySessionIdentity('fixture-a'),false)
  assert.equal(f.currentUser.value,null)
})
test('local profile survives missing cloud session on startup',async()=>{
  const f=fixture();f.cached('fixture-local');f.authMode.value='local'
  await f.init({force:true})
  assert.equal(f.currentUser.value.id,'fixture-local')
  assert.equal(f.cloudSessionStatus.value,'local')
})
test('mobile OAuth route distinguishes true account absence from transient database unavailability',async()=>{
  const route=await readFile(new URL('../server/api/auth/mobile-oauth.post.ts',import.meta.url),'utf8')
  const body=route.slice(route.indexOf('export default defineEventHandler')).replace('export default defineEventHandler','module.exports = defineEventHandler')
  const compiled=ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
  let accountFailure=503, versionFailure=false
  const module={exports:null}
  const context={module,defineEventHandler:fn=>fn,createError:details=>Object.assign(new Error(details.statusMessage),details),readBody:async()=>({handoff:'synthetic-fixture'}),
    enforceRateLimit(){},isAuthDatabaseConfigured:()=>true,readMobileHandoffToken:()=>({id:'fixture-a',sv:1}),
    getAccountById:async()=>{if(accountFailure)throw error(accountFailure);return user('fixture-a')},
    getWorkspaceAccessSnapshot:async()=>({active:true}),getAccountSessionVersion:async()=>{if(versionFailure)throw error(503);return 1},
    matchesSessionVersion:(a,b)=>a===b,sessionTokenFor:()=> 'synthetic-result',
  }
  runInNewContext(compiled,context)
  await assert.rejects(module.exports({}),e=>e.statusCode===503)
  accountFailure=404;await assert.rejects(module.exports({}),e=>e.statusCode===404)
  accountFailure=0;versionFailure=true;await assert.rejects(module.exports({}),e=>e.statusCode===503)
  versionFailure=false;assert.equal((await module.exports({})).session,'synthetic-result')
})
