import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import { ref, computed, watch, nextTick, effectScope } from 'vue'

test('billing failure preserves shared board selection and offers explicit recovery', async () => {
  const source = await readFile(new URL('../pages/app.vue', import.meta.url),'utf8')
  assert.equal((source.match(/<template v-else-if="subscriptionFailed">/g)||[]).length,2)
  assert.equal((source.match(/@click="openPersonalWorkspace"/g)||[]).length,2)
  const friends = await readFile(new URL('../components/friends/FriendsPanel.vue', import.meta.url),'utf8')
  assert.match(friends,/v-else-if="canUse && subscriptionFailed"/)
  assert.match(friends,/@click="refreshSubscription\(true\)"/)
  const start=source.indexOf('const { hasAccess: hasPaidAccess')
  const end=source.indexOf('\nconst route = useRoute()',start)
  assert.ok(start>=0&&end>start)
  const {outputText}=ts.transpileModule(source.slice(start,end)+'\nexports.open=openPersonalWorkspace',{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  })
  const exports={},calls=[]
  const firstBoard=ref({shared:true,id:'shared'}),hasAccess=ref(false),pending=ref(true),checkFailed=ref(false)
  const branchesStore={boards:[{shared:true,id:'shared'},{shared:false,id:'personal'}],setActiveBoard:id=>{calls.push(id);firstBoard.value={shared:false,id}}}
  const scope=effectScope()
  try {
    scope.run(()=>runInNewContext(outputText,{exports,computed,watch,firstBoard,branchesStore,
      useSubscriptionAccess:()=>({hasAccess,pending,checkFailed,refresh(){}})}))
    await nextTick();assert.equal(calls.length,0)
    checkFailed.value=true;pending.value=false;await nextTick()
    assert.equal(calls.length,0);assert.equal(firstBoard.value.id,'shared')
    hasAccess.value=true;checkFailed.value=false;await nextTick();assert.equal(calls.length,0)
    hasAccess.value=false;await nextTick();assert.deepEqual(calls,['personal'])
    firstBoard.value={shared:true,id:'shared'};checkFailed.value=true;await nextTick();assert.deepEqual(calls,['personal'])
    exports.open();assert.deepEqual(calls,['personal','personal'])
  } finally { scope.stop() }
})
