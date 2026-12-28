import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import * as pinia from 'pinia'
const source = readFileSync(new URL('../stores/branches.store.ts', import.meta.url), 'utf8').replaceAll('import.meta.client','false')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const task=(id,done=false,type='TASK_WEEK')=>({id,done,type})
const branch=(id,ids)=>({id,taskIds:ids,directTaskIds:[],milestones:[{id:'m-'+id,status:'pending',taskIds:ids}]})
function fixture(tasks,branches){
 const taskStore=vue.reactive({tasks}),exports={}
 runInNewContext(outputText, {exports,require:id=>id==='vue'?vue:id==='pinia'?pinia:id==='./tasks.store'?{useTasksStore:()=>taskStore}:id==='~/utils/taskArchive'?{isHorizonTask:type=>type.startsWith('TASK_')}: {}})
 pinia.setActivePinia(pinia.createPinia())
 const store=exports.useBranchesStore();store.branches=branches
 return {store,taskStore}
}
test('index keeps first duplicate, excludes non-horizon tasks, updates live status and array membership',()=>{
 const {store,taskStore}=fixture([task('same'),task('same',true),task('second',true),task('habit',true,'HABIT')],[branch('b',['same','second','missing','habit'])])
 const read=()=>[store.getBranchTotalTasks('b'),store.getBranchCompletedTasks('b')]
 assert.deepEqual(read(),[2,1]);store.refreshAllBranches();assert.equal(store.branches[0].milestones[0].status,'active')
 taskStore.tasks[0].done=true;assert.deepEqual(read(),[2,2]);store.refreshAllBranches();assert.equal(store.branches[0].milestones[0].status,'completed')
 taskStore.tasks[0].type='HABIT';assert.deepEqual(read(),[1,1]) // first ID wins even if second is horizon
 taskStore.tasks.splice(0,1);assert.deepEqual(read(),[2,2])
 taskStore.tasks=[task('same'),task('replacement',true)];assert.deepEqual(read(),[1,0])
 taskStore.tasks[1].id='second';assert.deepEqual(read(),[2,1]);taskStore.tasks.pop();assert.deepEqual(read(),[1,0])
 taskStore.tasks.push(task('missing',true));assert.deepEqual(read(),[2,1])
})
test('repeated graph linked-task reads index task IDs once across nodes and status changes',()=>{
 let reads=0; const tasks=Array.from({length:1500},(_,i)=>({get id(){reads++;return 'synthetic-'+i},type:'TASK_WEEK',done:i%3===0}))
 const branches=Array.from({length:60},(_,s)=>branch('b'+s,Array.from({length:10},(_,i)=>'synthetic-'+((s*19+i*37)%tasks.length))))
 const {store,taskStore}=fixture(tasks,branches)
 reads=0;const summarize=()=>store.branches.reduce((sum,b)=>sum+store.getBranchTotalTasks(b.id)+store.getBranchCompletedTasks(b.id),0)
 assert.ok(summarize()>600);assert.ok(reads<=3100,'initial ID reads: '+reads)
 reads=0;summarize();taskStore.tasks[0].done=!taskStore.tasks[0].done;summarize();store.refreshAllBranches();assert.equal(reads,0)
})

test('no-op task refresh preserves graph identity, real membership and order changes still propagate',()=>{
 const {store,taskStore}=fixture([task('a'),task('b'),task('c')],[branch('b',['a','b'])])
 store.refreshAllBranches()
 const graph=store.branches[0], previous=graph.taskIds;let changes=0
 const stop=vue.watch(()=>store.branches,()=>{changes++},{deep:true,flush:'sync'})
 try {
  taskStore.tasks[2].title='unrelated title';store.refreshAllBranches()
  assert.equal(graph.taskIds,previous);assert.equal(changes,0)
  graph.milestones[0].taskIds=['b','a','c'];changes=0;store.refreshAllBranches()
  assert.deepEqual([...graph.taskIds],['b','a','c']);assert.ok(changes>0)
  graph.milestones[0].taskIds=['a','b'];changes=0;store.refreshAllBranches()
  assert.deepEqual([...graph.taskIds],['a','b']);assert.ok(changes>0)
 }finally{stop()}
})
