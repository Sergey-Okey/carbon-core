import test from 'node:test'
import assert from 'node:assert/strict'
import { mergePersonalWorkspace } from '../shared/personalSyncMerge.ts'
import { personalSyncFingerprint, createPersonalSyncJournal } from '../shared/personalSyncPolicy.ts'

const base={tasks:{tasks:[{id:'a',title:'A',description:'D',done:false,tagIds:[],type:'TASK_DAY',createdAt:1}]},branches:{boards:[]},settings:{theme:'dark',volume:1},ui:{activeNav:'board'}}
const copy=structuredClone
const edit=(from,fn)=>{const a=copy(from);fn(a);return a}
test('three-way rebase preserves independent fields and never mutates its inputs',()=>{
 const local=edit(base,a=>{a.tasks.tasks[0].title='new title';a.settings.theme='light'})
 const remote=edit(base,a=>{a.tasks.tasks[0].description='new description';a.settings.volume=0.5})
 const before=copy([base,local,remote]), merged=mergePersonalWorkspace(base,local,remote)
 assert.equal(merged.tasks.tasks[0].title,'new title')
 assert.equal(merged.tasks.tasks[0].description,'new description')
 assert.deepEqual(merged.settings,{theme:'light',volume:0.5})
 assert.deepEqual([base,local,remote],before)
})
test('concurrent destructive relationships, completion and same field changes do not auto-merge',()=>{
 const local=edit(base,a=>{a.tasks.tasks[0].title='local'})
 const remote=edit(base,a=>{a.tasks.tasks[0].title='remote'})
 assert.equal(mergePersonalWorkspace(base,local,remote),undefined)
 assert.equal(mergePersonalWorkspace(base,local,edit(base,a=>{a.tasks.tasks=[]})),undefined)
 assert.equal(mergePersonalWorkspace(base,local,edit(base,a=>{a.tasks.tasks[0].done=true})),undefined)
 assert.equal(mergePersonalWorkspace(base,edit(base,a=>{a.tasks.tasks=[]}),remote),undefined)
 const shared=edit(base,a=>{a.tasks.tasks[0].sharedBoardIds=['shared']})
 assert.equal(mergePersonalWorkspace(shared,edit(shared,a=>{a.tasks.tasks[0].title='local'}),edit(shared,a=>{a.tasks.tasks[0].description='remote'})),undefined)
})
test('a validated active board projection does not become a business conflict',()=>{
 const boards=[{id:'one',branches:[{id:'a'}],edges:[]},{id:'two',branches:[{id:'b'}],edges:[]}]
 const ordinary={...base,branches:{boards,activeBoardId:'one',branches:boards[0].branches,edges:[],lastTouchedBranchId:'',graphRevision:1}}
 const local=edit(ordinary,a=>{a.branches.activeBoardId='two';a.branches.branches=a.branches.boards[1].branches;a.branches.graphRevision=2})
 const remote=edit(ordinary,a=>{a.tasks.tasks[0].title='new'})
 assert.deepEqual(mergePersonalWorkspace(ordinary,local,remote),remote)
 const inconsistent=edit(local,a=>{a.branches.branches=[{id:'unflushed'}]})
 assert.equal(mergePersonalWorkspace(ordinary,inconsistent,remote),undefined)
})
test('two unlinked new tasks merge without duplicated ids; linked and unknown creations do not',()=>{
 const make=(id)=>({id,title:id,done:false,type:'TASK_DAY',tagIds:[],createdAt:2})
 const local=edit(base,a=>{a.tasks.tasks.push(make('local'))})
 const remote=edit(base,a=>{a.tasks.tasks.push(make('remote'))})
 assert.deepEqual(mergePersonalWorkspace(base,local,remote).tasks.tasks.map(t=>t.id),['a','remote','local'])
 assert.equal(mergePersonalWorkspace(base,edit(local,a=>{a.tasks.tasks[1].tagIds=['tag']}),remote),undefined)
 assert.equal(mergePersonalWorkspace(base,local,edit(remote,a=>{a.tasks.tasks.push({...make('local'),title:'different'})})),undefined)
})
test('optional merge ancestor stays owner scoped and cannot be carried across an unrelated ack',async()=>{
 const store=()=>{const m=new Map();return{get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
 const tab=store(),disk=store(),journal=createPersonalSyncJournal(tab,disk)
 const hash=await personalSyncFingerprint(base)
 journal.acknowledge('owner',{cloud:hash,local:hash},base)
 assert.deepEqual(journal.readMergeAncestor('owner')?.workspace,base)
 assert.equal(journal.readMergeAncestor('other')?.workspace,undefined)
 const next=await personalSyncFingerprint({...base,settings:{theme:'light'}})
 journal.acknowledge('owner',{cloud:next,local:next})
 assert.equal(journal.readMergeAncestor('owner')?.workspace,undefined)
})
test('new-task rebase cannot resurrect a remote tombstone or implicit board link',()=>{
 const task={id:'new',title:'new',done:false,type:'TASK_DAY',tagIds:[],createdAt:2}
 const local=edit(base,a=>{a.tasks.tasks.push(task)})
 const remote=edit(base,a=>{a.tasks.purgedTaskIds=['new']})
 assert.equal(mergePersonalWorkspace(base,local,remote),undefined)
 const linked=edit(base,a=>{a.branches.boards=[{id:'one',branches:[{id:'x',taskIds:['new']}],edges:[]}]})
 assert.equal(mergePersonalWorkspace(base,local,linked),undefined)
})
test('a failed optional baseline snapshot does not discard an otherwise valid durable acknowledgement',async()=>{
 const make=()=>{const m=new Map();return{get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
 const inner=make(), tab={...inner,setItem(k,v){if(k.endsWith(':base-snapshot'))throw Error('quota');inner.setItem(k,v)}}
 const journal=createPersonalSyncJournal(tab,make()), hash=await personalSyncFingerprint(base)
 assert.doesNotThrow(()=>journal.acknowledge('owner',{cloud:hash,local:hash},base))
 assert.equal(journal.tab('owner').cloud,hash)
 assert.equal(journal.readMergeAncestor('owner'),undefined)
})
