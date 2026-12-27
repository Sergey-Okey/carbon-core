import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const { buildTimiRemovalAllowance, preservesUnrelatedTimiEntities: allowed } = await jiti.import('../server/utils/timiRemovalGuard.ts')
const salt='fixture-salted-removal'
const action=(kind,payload={})=>({kind,payload})
const proof=(state,...actions)=>({salt,removals:buildTimiRemovalAllowance(actions,state,'a',salt)})
const copy=structuredClone
const stage=(id,taskIds=[])=>({id,name:id,taskIds})
const branch=(id,milestones=[],other={})=>({id,displayName:id,milestones,taskIds:[],directTaskIds:[],...other})
const edge=(source,target)=>({id:source+target,source,target})
const board=(id,branches=[],edges=[])=>({id,name:id,branches,edges})
const task=(id,other={})=>({id,title:id,type:'TASK_DAY',done:false,...other})
const base={
  tasks:{tasks:[task('t1'),task('t2'),task('t3')],deletedTasks:[task('old-trash',{deletedAt:Date.now()})],completionLog:[{id:'log1',taskId:'t1',at:Date.now()}],completedTasksHistory:[{date:new Date().toISOString().slice(0,10),count:1}]},
  branches:{activeBoardId:'a',boards:[board('a',[branch('ba',[stage('s1',['t1']),stage('s2',['t2'])]),branch('other',[stage('s3',['t3'])])],[edge('ba','s1'),edge('s1','s2'),edge('other','s3')]),board('b',[branch('bb',[stage('s4')])],[edge('bb','s4')])]},
  calendarEvents:{events:[{id:'event'}]},tags:{tags:[{id:'tag'}]},rewards:{rewards:[{id:'reward'}]},
}

test('add, rename and plan preserve unrelated entities; stale local removals fail closed',()=>{
  const next=copy(base)
  next.tasks.tasks[0].title='Renamed'
  next.tasks.tasks.push(task('new'))
  next.branches.boards[0].branches.push(branch('plan',[stage('new-stage',['new'])]))
  const p=proof(base,action('updateTask',{id:'t1',newTitle:'Renamed'}),action('createTask',{title:'new'}),action('createBoardPlan',{boardId:'a'}))
  assert.equal(allowed(p,base,next),true)
  for(const lose of [
    n=>n.tasks.tasks.splice(1,1),n=>n.tasks.deletedTasks=[],n=>n.tasks.completionLog=[],n=>n.tasks.completedTasksHistory=[],
    n=>n.branches.boards.pop(),n=>n.branches.boards[0].branches.splice(1,1),n=>n.branches.boards[0].branches[0].milestones.pop(),
    n=>n.branches.boards[0].edges.pop(),n=>n.branches.boards[0].branches[0].milestones[0].taskIds=[],n=>n.calendarEvents.events=[],n=>n.tags.tags=[],n=>n.rewards.rewards=[],
  ]) { const broken=copy(next);lose(broken);assert.equal(allowed(p,base,broken),false) }
  assert.equal(allowed({salt,checks:[]},base,next),true,'old pending non-destructive receipt remains compatible')
  const missing=copy(next);missing.tasks.tasks.splice(1,1)
  assert.equal(allowed({salt,checks:[]},base,missing),false,'old pending removal needs a fresh proposal')
})

test('confirmed delete moves only the intended task into trash and removes its explicit link',()=>{
  const p=proof(base,action('deleteTask',{id:'t1',boardId:'a'}))
  const next=copy(base)
  const removed=next.tasks.tasks.shift()
  next.tasks.deletedTasks.unshift({...removed,deletedAt:Date.now()})
  next.branches.boards[0].branches[0].milestones[0].taskIds=[]
  assert.equal(allowed(p,base,next),true)
  const wrong=copy(next);wrong.tasks.tasks.shift();assert.equal(allowed(p,base,wrong),false)
  const noTrash=copy(next);noTrash.tasks.deletedTasks.shift();assert.equal(allowed(p,base,noTrash),false)
  const bulkProof=proof(base,action('deleteTasks',{ids:['t1','t2']}))
  const bulk=copy(next);bulk.tasks.deletedTasks.unshift({...bulk.tasks.tasks.shift(),deletedAt:Date.now()});bulk.branches.boards[0].branches[0].milestones[1].taskIds=[]
  assert.equal(allowed(bulkProof,base,bulk),true)
})

test('confirmed board, detached branch and milestone deletion do not authorize unrelated task or node removal',()=>{
  const p=proof(base,action('deleteBoard',{id:'a'}))
  const next=copy(base);next.branches.boards.shift();next.branches.activeBoardId='b'
  assert.equal(allowed(p,base,next),true)
  const missingTask=copy(next);missingTask.tasks.tasks.shift();assert.equal(allowed(p,base,missingTask),false)
  const missingStage=copy(next);missingStage.branches.boards[0].branches[0].milestones=[];assert.equal(allowed(p,base,missingStage),false)
  const branchProof=proof(base,action('deleteBranch',{id:'ba',boardId:'a'}))
  const detached=copy(base);detached.branches.boards[0].branches[0].detached=true;detached.branches.boards[0].edges.shift()
  assert.equal(allowed(branchProof,base,detached),true)
  detached.branches.boards[0].branches.shift();assert.equal(allowed(branchProof,base,detached),false)
  const stageProof=proof(base,action('deleteMilestone',{id:'s1',boardId:'a'}))
  const stageDeleted=copy(base);stageDeleted.branches.boards[0].branches[0].milestones.shift();stageDeleted.branches.boards[0].edges=stageDeleted.branches.boards[0].edges.slice(2)
  assert.equal(allowed(stageProof,base,stageDeleted),true)
})

test('move branch across boards requires the original root, stages, task memberships and internal links at the destination',()=>{
  const p=proof(base,action('moveBranchToBoard',{id:'ba',targetBoardId:'b'}))
  const next=copy(base),[a,b]=next.branches.boards
  b.branches.push(a.branches.shift());b.edges.push(...a.edges.splice(0,2))
  assert.equal(allowed(p,base,next),true)
  const missing=copy(next);missing.branches.boards[1].branches.at(-1).milestones.pop();assert.equal(allowed(p,base,missing),false)
  const missingEdge=copy(next);missingEdge.branches.boards[1].edges.pop();assert.equal(allowed(p,base,missingEdge),false)
  const detachedBase=copy(base);detachedBase.branches.boards[0].branches[0].detached=true
  const destination=proof(detachedBase,action('moveMilestone',{id:'s1',branch:'other',boardId:'a'}))
  const moved=copy(detachedBase),first=moved.branches.boards[0];first.branches[1].milestones.push(...first.branches.shift().milestones);first.edges=first.edges.slice(1);first.edges.push(edge('other','s1'))
  assert.equal(allowed(destination,detachedBase,moved),true)
})

test('restore, old trash expiry and explicitly confirmed analytics reset retain intended scope',()=>{
  const restored=copy(base);const deleted=restored.tasks.deletedTasks.shift();restored.tasks.tasks.push(deleted)
  assert.equal(allowed(proof(base,action('restoreTask',{id:'old-trash'})),base,restored),true)
  restored.tasks.tasks.pop();assert.equal(allowed(proof(base,action('restoreTask',{id:'old-trash'})),base,restored),false)
  const aged=copy(base);aged.tasks.deletedTasks[0].deletedAt=Date.now()-4*86400000
  const deletedNext=copy(aged);deletedNext.tasks.deletedTasks=[];deletedNext.tasks.deletedTasks.push({...deletedNext.tasks.tasks.shift(),deletedAt:Date.now()});deletedNext.branches.boards[0].branches[0].milestones[0].taskIds=[]
  assert.equal(allowed(proof(aged,action('deleteTask',{id:'t1'})),aged,deletedNext),true)
  const reset=copy(base);reset.tasks.completionLog=[];reset.tasks.completedTasksHistory=[]
  assert.equal(allowed(proof(base,action('resetAnalytics')),base,reset),true)
  reset.calendarEvents.events=[];assert.equal(allowed(proof(base,action('resetAnalytics')),base,reset),false)
})
