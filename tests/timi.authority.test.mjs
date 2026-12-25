import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
const jiti = createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url))}})
const { verifyTimiWorkspaceBatch } = await jiti.import('../server/utils/timiAuthority.ts')
const snapshot = {
  activeBoard:{id:'a',name:'A'},boards:[{id:'a',name:'A',updatedAt:'2026-12-25T01:00:00Z',role:'owner'}],
  tasks:[{id:'t',title:'Task',type:'TASK_DAY',boardIds:['a'],updatedAt:10}]
}
const authority={state:{branches:{boards:[{id:'a',name:'A',updatedAt:'2026-12-25T01:00:00Z',branches:[{id:'b',displayName:'B',taskIds:['t'],milestones:[{id:'s',name:'Stage',taskIds:['t']}]}]}]},tasks:{tasks:[{id:'t',title:'Task',type:'TASK_DAY',updatedAt:10}]}},shared:[]}
test('real synced target, exact board and task version accepted, unknown or stale rejected',()=>{
  const action={kind:'updateTask',payload:{id:'t',newTitle:'Updated',boardId:'a'}}
  assert.equal(verifyTimiWorkspaceBatch([action],snapshot,authority),true)
  assert.equal(verifyTimiWorkspaceBatch([{...action,payload:{...action.payload,boardId:'foreign'}}],snapshot,authority),false)
  assert.equal(verifyTimiWorkspaceBatch([action],{...snapshot,tasks:[{...snapshot.tasks[0],updatedAt:9}]},authority),false)
  assert.equal(verifyTimiWorkspaceBatch([action],snapshot,{state:{},shared:[]}),false)
  assert.equal(verifyTimiWorkspaceBatch([{kind:'updateMilestone',payload:{id:'unknown',boardId:'a'}}],snapshot,authority),false)
})
test('client role cannot override server shared membership or task links',()=>{
  const source={...snapshot,boards:[...snapshot.boards,{id:'shared',name:'Shared',role:'owner'}]}
  const state={...authority.state,tasks:{tasks:[{...authority.state.tasks.tasks[0],sharedBoardIds:['shared']}]}}
  const shared=[{id:'shared',name:'Shared',role:'viewer',branches:[]}]
  assert.equal(verifyTimiWorkspaceBatch([{kind:'updateTask',payload:{id:'t',boardId:'a'}}],source,{state,shared}),false)
  assert.equal(verifyTimiWorkspaceBatch([{kind:'createMilestone',payload:{title:'X',boardId:'shared'}}],source,{state,shared}),false)
})
test('no target board from a different account and no partial acceptance',()=>{
  const action={kind:'updateTask',payload:{id:'t',boardId:'a'}}
  assert.equal(verifyTimiWorkspaceBatch([action,{kind:'deleteBoard',payload:{id:'unknown'}}],snapshot,authority),false)
})
