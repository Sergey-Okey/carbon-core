import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createWorkspaceCollapseGuard, workspaceInventory, workspaceBranchKey } from '../utils/workspaceCollapseGuard.ts'
const owner='account-a'
const branch=id=>({id,milestones:[]})
const board=(id,branches=[],shared=false)=>({id,branches:branches.map(branch),...(shared?{shared:true}:{})})
const snapshot=(boards,activeBoardId,extra={})=>({
 branches:{boards,activeBoardId,branches:boards.find(board=>board.id===activeBoardId)?.branches??[]},
 tasks:{tasks:[]},calendarEvents:{events:[]},...extra,
})
test('switching from populated board to empty one preserves total personal branches without double counting mirror',()=>{
 const guard=createWorkspaceCollapseGuard()
 const boards=[board('full',['one','two']),board('empty'),board('shared',['s1','s2','s3'],true)]
 const populated=snapshot(boards,'full'),empty=snapshot(boards,'empty')
 assert.equal(workspaceInventory(populated).active.branches.size,2)
 assert.equal(workspaceInventory(empty).active.branches.size,2)
 guard.reset(owner,populated)
 assert.equal(guard.accept(guard.assess(owner,empty)),null)
 assert.equal(guard.accept(guard.assess(owner,snapshot(boards,'shared'))),null)
 const actualLoss=snapshot([board('full'),board('empty'),boards[2]],'empty')
 assert.deepEqual(guard.accept(guard.assess(owner,actualLoss)),{
  kind:'branches',before:{tasks:0,events:0,branches:2},current:{tasks:0,events:0,branches:0},
 })
})
test('explicit board/branch removals suppress only matching IDs, not unrelated graph disappearance',()=>{
 const guard=createWorkspaceCollapseGuard()
 const boards=[board('one',['a','b']),board('two',['c','d','e','f'])]
 guard.reset(owner,snapshot(boards,'one'))
 // Deleting first board intentionally cannot hide unexpected destruction of second.
 guard.markRemoval(owner,'branches',[workspaceBranchKey('one','a'),workspaceBranchKey('one','b')])
 const legitimate=snapshot([boards[1]],'two')
 assert.equal(guard.accept(guard.assess(owner,legitimate)),null)
 const loss=snapshot([board('two')],'two')
 assert.deepEqual(guard.accept(guard.assess(owner,loss)),{
  kind:'branches',before:{tasks:0,events:0,branches:4},current:{tasks:0,events:0,branches:0},
 })
 const guard2=createWorkspaceCollapseGuard()
 guard2.reset(owner,snapshot(boards,'one'))
 guard2.markRemoval(owner,'branches',[workspaceBranchKey('one','a'),workspaceBranchKey('one','b')])
 assert.equal(guard2.assess(owner,loss).warning.before.branches,4)
})
test('a known task deletion/purge or calendar removal is not called lost data; unknown removals still warn',()=>{
 const guard=createWorkspaceCollapseGuard()
 const taskIds=['a','b','c','d'].map(id=>({id})),eventIds=['x','y'].map(id=>({id}))
 const initial=snapshot([board('empty')],'empty',{tasks:{tasks:taskIds},calendarEvents:{events:eventIds}})
 guard.reset(owner,initial)
 guard.markRemoval(owner,'events',['x','y'])
 const deliberate=snapshot([board('empty')],'empty',{tasks:{tasks:[],deletedTasks:[{id:'a'},{id:'b'}],purgedTaskIds:['c','d']},calendarEvents:{events:[]}})
 assert.equal(guard.accept(guard.assess(owner,deliberate)),null)
 guard.reset(owner,initial)
 const disappeared=snapshot([board('empty')],'empty',{tasks:{tasks:[]},calendarEvents:{events:[]}})
 assert.equal(guard.accept(guard.assess(owner,disappeared)).kind,'tasks')
})
test('unexpected cumulative shrinkage remains protected, accepted additions establish new baseline',()=>{
 const guard=createWorkspaceCollapseGuard()
 const withBranches=(ids)=>snapshot([board('a',ids)],'a')
 guard.reset(owner,withBranches([]))
 assert.equal(guard.accept(guard.assess(owner,withBranches(['1','2','3','4']))),null)
 assert.equal(guard.accept(guard.assess(owner,withBranches(['1','2','3']))),null)
 assert.equal(guard.accept(guard.assess(owner,withBranches(['1','2']))),null)
 assert.deepEqual(guard.accept(guard.assess(owner,withBranches(['1']))),{
  kind:'branches',before:{tasks:0,events:0,branches:4},current:{tasks:0,events:0,branches:1},
 })
})
test('account changes, explicit reset, transfers and stale in-flight assessments do not create false alarms',()=>{
 const guard=createWorkspaceCollapseGuard()
 guard.reset(owner,snapshot([board('a',['x','y']),board('b')],'a'))
 const transfer=snapshot([board('a'),board('b',['x','y'])],'b')
 assert.equal(guard.accept(guard.assess(owner,transfer)),null)
 const movedAndDeleted=createWorkspaceCollapseGuard()
 movedAndDeleted.reset(owner,snapshot([board('a',['x','y']),board('b')],'a'))
 movedAndDeleted.markRemoval(owner,'branches',[workspaceBranchKey('b','x'),workspaceBranchKey('b','y')])
 assert.equal(movedAndDeleted.accept(movedAndDeleted.assess(owner,snapshot([board('a'),board('b')],'b'))),null)
 const stale=guard.assess(owner,snapshot([board('a'),board('b')],'b'))
 guard.reset('account-b',snapshot([board('fresh')],'fresh'))
 assert.equal(guard.accept(stale),null)
 assert.equal(guard.accept(guard.assess('account-b',snapshot([board('fresh')],'fresh'))),null)
})
test('legacy mirror fallback counts once; explicit absent board collection is not silently hidden',()=>{
 assert.equal(workspaceInventory({branches:{branches:[branch('legacy-1'),branch('legacy-2')]}}).active.branches.size,2)
 assert.equal(workspaceInventory({branches:{boards:[],branches:[branch('orphan')]}}).active.branches.size,0)
})
test('app compares frozen outbound snapshot, accepts only persisted pushes, still uses cloud backup restore guard',async()=>{
 const app=await readFile(new URL('../app.vue',import.meta.url),'utf8')
 assert.doesNotMatch(app,/cloudBaselineCounts|cloudCollapseWarned|function countWorkspace/)
 assert.match(app,/const collapseAssessment = workspaceCollapseGuard\.assess\(requestUserId, workspace\)/)
 assert.match(app,/const fingerprint = JSON\.stringify\(buildCloudWorkspaceSnapshot\(\{ persist: false \}\)\)/)
 assert.match(app,/const workspace = JSON\.parse\(fingerprint\)/)
 assert.match(app,/if \(intent === "reset"\) rememberCloudBaseline\(workspace, requestUserId\)/)
 assert.match(app,/blocked-empty-overwrite/)
 assert.match(app,/notifyWorkspaceCollapse\(collapse\)/)
 assert.match(app,/workspaceCollapseGuard\.assess\(owner, frozen\)/)
})
