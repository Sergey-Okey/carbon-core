import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import { buildTimiSnapshot, useTimi } from '~/composables/useTimi'
import BranchNode from '~/components/branch/BranchNode.vue'
import TimiAskButton from '~/components/ai/TimiAskButton.vue'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUIStore } from '~/stores/ui.store'

vi.mock('#build/fetch',()=>({$fetch:vi.fn()}))
const wheelStub={props:['actions'],emits:['action'],template:'<div><button v-for="action in actions" :key="action.id" :disabled="action.disabled" @click="$emit(\'action\',action.id,$event.currentTarget)">{{action.label}}</button></div>'}
describe('one-click contextual Timi actions',()=>{
 beforeEach(()=>{
   setActivePinia(createPinia())
   Object.assign(useAuthStore(),{currentUser:{id:'wheel-qa'},isAuthenticated:true,authMode:'local'})
   useBranchesStore().ensureBoardsHydrated()
   useTimi().clear()
   useUIStore().closeAiAgent()
 })
 afterEach(()=>{useTimi().clear();vi.mocked($fetch).mockReset()})
 it('branch plus directly adds an attached tree, never opens a manual editor or chat',async()=>{
   const boards=useBranchesStore()
   const branch=boards.addBranch('Coffee shop','target')
   const previous=boards.addMilestone(branch.id,'Existing')
   const before=JSON.stringify(previous.position)
   const originalEdges=boards.edges.map(edge=>edge.source+':'+edge.target)
   const stages=[{title:'Demand',tasks:['Survey']},{title:'Costs',tasks:['Calculate']},{title:'Result',tasks:['Review'],parent:0}]
   vi.mocked($fetch).mockResolvedValue({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId:boards.activeBoardId,sourceBranchId:branch.id,stages}}]},persisted:false} as never)
   const wrapper=mount(BranchNode,{props:{data:{type:'branch',branchId:branch.id,milestone:null},showWheel:true,canEdit:true},global:{stubs:{Handle:true,BoardTimiWheel:wheelStub}}})
   const button=wrapper.findAll('button').find(btn=>btn.text()==='Продолжить ветку с Тими')!
   expect(button).toBeTruthy()
   await button.trigger('click')
   await flushPromises()
   expect(boards.branches).toHaveLength(1)
   const actual=boards.branches[0]!
   const created=actual.milestones.filter(item=>item.id!==previous.id)
   expect(created).toHaveLength(3)
   expect(JSON.stringify(actual.milestones.find(item=>item.id===previous.id)?.position)).toBe(before)
   expect(boards.edges.map(edge=>edge.source+':'+edge.target)).toEqual(expect.arrayContaining(originalEdges))
   expect(boards.edges.some(edge=>edge.source===branch.id&&edge.target===created[0]!.id)).toBe(true)
   expect(boards.edges.some(edge=>edge.source===branch.id&&edge.target===created[1]!.id)).toBe(true)
   expect(boards.edges.some(edge=>edge.source===created[0]!.id&&edge.target===created[2]!.id)).toBe(true)
   expect(wrapper.emitted('edit')).toBeUndefined()
   expect(useUIStore().showAiAgent).toBe(false)
   const request=vi.mocked($fetch).mock.calls.find(row=>row[0]==='/api/ai/act')?.[1]?.body as {snapshot:{selectedCard:{id:string,kind:string}}}
   expect(request.snapshot.selectedCard).toMatchObject({id:branch.id,kind:'branch'})
   await wrapper.findAll('button').find(btn=>btn.text()==='Спросить Тими о ветке')!.trigger('click')
   expect(useTimi().pendingCard.value).toMatchObject({id:branch.id,kind:'branch'})
   wrapper.unmount()
 })
 it('selected standalone task is included without unrelated tasks or foreign-board linkage',async()=>{
   const boards=useBranchesStore()
   const tasks=useTasksStore()
   const prior=boards.addBranch('Previous','target')
   const linked=tasks.addTask({title:'Previous board task',type:'TASK_DAY',tagIds:[]})!
   boards.linkTaskToActiveBoard(linked.id)
   boards.addBoard({name:'Other'},{claimUnlinked:false})
   const selected=tasks.addTask({title:'Standalone',type:'TASK_WEEK',tagIds:[]})!
   const unrelated=tasks.addTask({title:'Other standalone',type:'TASK_MONTH',tagIds:[]})!
   const snapshot=buildTimiSnapshot(true,false,selected.id)
   expect(snapshot.tasks.map(task=>task.id)).toContain(selected.id)
   expect(snapshot.tasks.map(task=>task.id)).not.toContain(unrelated.id)
   expect(snapshot.tasks.map(task=>task.id)).not.toContain(linked.id)
   expect(snapshot.tasks.find(task=>task.id===selected.id)?.boardIds).toEqual([])
   expect(prior.id).toBeTruthy()
   const wrapper=mount(TimiAskButton,{props:{card:selected}})
   await wrapper.get('button').trigger('click')
   expect(useTimi().pendingCard.value).toMatchObject({id:selected.id,kind:'task',boardId:boards.activeBoardId})
   expect(useUIStore().showAiAgent).toBe(true)
   wrapper.unmount()
 })
 it('refuses a model response that loses the selected branch anchor',async()=>{
   const boards=useBranchesStore()
   const branch=boards.addBranch('Anchor','target')
   const boardId=boards.activeBoardId
   vi.mocked($fetch).mockResolvedValue({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,stages:[{title:'Detached',tasks:['Unwanted']}]}}]},persisted:false} as never)
   await useTimi().continueCardPlan({id:branch.id,title:branch.displayName,kind:'branch',boardId})
   expect(boards.branches).toHaveLength(1)
   expect(boards.branches[0]?.milestones).toHaveLength(0)
   expect(useTasksStore().tasks).toHaveLength(0)
 })

})
