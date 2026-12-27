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

 it('continues a 30-stage / 60-task tree twice without moving existing nodes or losing the selected node beyond the 40-stage snapshot cap',async()=>{
   const boards=useBranchesStore(), timi=useTimi(), boardId=boards.activeBoardId
   const stageSet=(prefix:string,length:number)=>Array.from({length},(_,i)=>({title:`${prefix} ${i+1}`,description:`Outcome ${prefix} ${i+1}`,tasks:[`${prefix} Task ${i+1} A`,`${prefix} Task ${i+1} B`],parent:i<3?-1:Math.floor((i-3)/2)}))
   vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,stages:stageSet('Original',30)}}]},persisted:false} as never)
   expect(await timi.sendStarterPlan('Build a tree of 30 stages and 60 tasks',boardId)).toBe(true)
   const original=boards.branches[0]!
   const oldPositions=new Map(original.milestones.map(stage=>[stage.id,JSON.stringify(stage.position)]))
   const oldEdges=boards.edges.map(edge=>`${edge.source}:${edge.target}`)
   const first=original.milestones[29]!
   const firstStages=stageSet('First continuation',15)
   vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:first.id,stages:firstStages}}]},persisted:false} as never)
   await timi.continueCardPlan({id:first.id,kind:'milestone',title:first.name,boardId})
   expect(boards.branches).toHaveLength(1)
   expect(boards.branches[0]?.milestones).toHaveLength(45)
   expect(useTasksStore().tasks).toHaveLength(90)
   const current=boards.branches[0]!
   const newlyCreated=current.milestones.slice(30)
   expect(boards.edges.some(edge=>edge.source===first.id&&edge.target===newlyCreated[0]!.id)).toBe(true)
   const second=newlyCreated.at(-1)!
   const secondStages=stageSet('Second continuation',15)
   vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:second.id,stages:secondStages}}]},persisted:false} as never)
   await timi.continueCardPlan({id:second.id,kind:'milestone',title:second.name,boardId})
   const done=boards.branches[0]!
   expect(done.milestones).toHaveLength(60)
   expect(useTasksStore().tasks).toHaveLength(120)
   expect(boards.branches).toHaveLength(1)
   expect(boards.edges).toHaveLength(60)
   expect(boards.edges.some(edge=>edge.source===second.id&&edge.target===done.milestones[45]!.id)).toBe(true)
   expect(boards.edges.map(edge=>`${edge.source}:${edge.target}`)).toEqual(expect.arrayContaining(oldEdges))
   for(const stage of done.milestones.slice(0,30)) expect(JSON.stringify(stage.position)).toBe(oldPositions.get(stage.id))
   const requests=vi.mocked($fetch).mock.calls.filter(row=>row[0]==='/api/ai/act')
   const last=requests.at(-1)?.[1]?.body as {snapshot:{selectedCard:{id:string},boards:Array<{stages:Array<{id:string}>,stagesPartial:boolean}>,planning:{partial:boolean},tasksPartial:boolean}}
   expect(last.snapshot.selectedCard.id).toBe(second.id)
   expect(last.snapshot.boards[0]?.stages).toHaveLength(40)
   expect(last.snapshot.boards[0]?.stages[0]?.id).toBe(second.id)
   expect(last.snapshot.boards[0]?.stagesPartial).toBe(true)
   expect(last.snapshot.planning.partial).toBe(true)
   expect(last.snapshot.tasksPartial).toBe(false)
   // Repeated identical continuation is rejected locally, never duplicated.
   vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:second.id,stages:secondStages}}]},persisted:false} as never)
   await timi.continueCardPlan({id:second.id,kind:'milestone',title:second.name,boardId})
   expect(boards.branches[0]?.milestones).toHaveLength(60)
   expect(useTasksStore().tasks).toHaveLength(120)
 })

 it('deduplicates direct child trees by exact anchor rather than names anywhere in the branch',async()=>{
   const boards=useBranchesStore(), timi=useTimi(), boardId=boards.activeBoardId
   const branch=boards.addBranch('Root','target')
   const a=boards.addMilestone(branch.id,'A')
   const b=boards.addMilestone(branch.id,'B')
   const sendPlan=async(anchor:typeof a, stages:Array<{title:string,tasks:string[],parent?:number}>)=>{
     vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:anchor.id,stages}}]},persisted:false} as never)
     await timi.continueCardPlan({id:anchor.id,kind:'milestone',title:anchor.name,boardId})
   }
   await sendPlan(a,[{title:'Research',tasks:['A research']},{title:'Review',tasks:['A review'],parent:0}])
   expect(boards.branches[0]?.milestones).toHaveLength(4)
   await sendPlan(b,[{title:'Research',tasks:['B research']},{title:'Review',tasks:['B review'],parent:0}])
   const stages=boards.branches[0]!.milestones
   expect(stages).toHaveLength(6)
   expect(boards.edges.some(edge=>edge.source===a.id&&edge.target===stages[2]!.id)).toBe(true)
   expect(boards.edges.some(edge=>edge.source===b.id&&edge.target===stages[4]!.id)).toBe(true)
   expect(useTasksStore().tasks.map(task=>task.title)).toEqual(expect.arrayContaining(['A research','B research','A review','B review']))
   const before=JSON.stringify([boards.branches,boards.edges,useTasksStore().tasks])
   // One root is a duplicate sibling; the other is new. Never append a partial or duplicate tree.
   await sendPlan(a,[{title:'1. RESEARCH!',tasks:['Conflicting task']},{title:'Novel root',tasks:['Novel task']}])
   expect(JSON.stringify([boards.branches,boards.edges,useTasksStore().tasks])).toBe(before)
 })
 it('repeated single-stage continuation from one anchor does not duplicate stage, tasks or edges',async()=>{
   const boards=useBranchesStore(), timi=useTimi(), boardId=boards.activeBoardId
   const branch=boards.addBranch('Root','target')
   const stage=boards.addMilestone(branch.id,'Anchor')
   const reply={reply:{message:'Prepared',actions:[{kind:'createMilestone',payload:{boardId,sourceStageId:stage.id,title:'Next',tasks:['One task']}}]},persisted:false}
   for(let i=0;i<2;i++){
     vi.mocked($fetch).mockResolvedValueOnce(reply as never)
     await timi.continueCardPlan({id:stage.id,kind:'milestone',title:stage.name,boardId})
   }
   expect(boards.branches[0]?.milestones).toHaveLength(2)
   expect(useTasksStore().tasks).toHaveLength(1)
   expect(boards.edges).toHaveLength(2)
 })
 it('refuses a delayed plan from a standalone task that was removed while the request was running',async()=>{
   const boards=useBranchesStore(), tasks=useTasksStore(), timi=useTimi()
   boards.addBoard({name:'Other'},{claimUnlinked:false})
   const boardId=boards.activeBoardId
   const task=tasks.addTask({title:'Original',type:'TASK_WEEK',tagIds:[]})!
   let release!: (response:unknown)=>void
   vi.mocked($fetch).mockImplementationOnce((async()=>new Promise(resolve=>{release=resolve})) as unknown as typeof $fetch)
   const pending=timi.continueCardPlan({id:task.id,kind:'task',title:task.title,boardId})
   await vi.waitFor(()=>expect(release).toBeTypeOf('function'))
   expect(tasks.deleteTask(task.id)).toBe(true)
   release({reply:{message:'Создал план на доске',actions:[{kind:'createBoardPlan',payload:{boardId,stages:[{title:'Should not exist',tasks:['New task']}]}}]},persisted:false})
   await pending
   expect(boards.branches).toHaveLength(0)
   expect(tasks.tasks).toHaveLength(0)
   expect(timi.messages.value.at(-1)?.text).toMatch(/Действия не выполнены/)
 })
 it('unique task link attaches descendants to its existing stage; ambiguous multi-stage link refuses',async()=>{
   const boards=useBranchesStore(),tasks=useTasksStore(),timi=useTimi(),boardId=boards.activeBoardId
   const branch=boards.addBranch('Root','target')
   const a=boards.addMilestone(branch.id,'A'),b=boards.addMilestone(branch.id,'B')
   const task=tasks.addTask({title:'Linked',type:'TASK_WEEK',tagIds:[]})!
   boards.updateMilestone(a.id,{taskIds:[task.id]})
   const card={id:task.id,kind:'task' as const,title:task.title,boardId}
   const reply={reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:a.id,stages:[{title:'Unique child',tasks:['Child task']}]}}]},persisted:false}
   vi.mocked($fetch).mockResolvedValueOnce(reply as never)
   await timi.continueCardPlan(card)
   expect(boards.branches[0]?.milestones).toHaveLength(3)
   const created=boards.branches[0]!.milestones.at(-1)!
   expect(boards.edges.some(edge=>edge.source===a.id&&edge.target===created.id)).toBe(true)
   boards.updateMilestone(b.id,{taskIds:[task.id]})
   vi.mocked($fetch).mockResolvedValueOnce({...reply,reply:{...reply.reply,actions:[{...reply.reply.actions[0],payload:{...reply.reply.actions[0]!.payload,stages:[{title:'Not allowed',tasks:['No task']}]}}]}} as never)
   await timi.continueCardPlan(card)
   expect(boards.branches[0]?.milestones).toHaveLength(3)
   expect(tasks.tasks).toHaveLength(2)
 })

 it('rejects invalid plan shapes and rolls back an incomplete task allocation atomically',async()=>{
   const boards=useBranchesStore(),tasks=useTasksStore(),timi=useTimi(),boardId=boards.activeBoardId
   const branch=boards.addBranch('Root','target'),anchor=boards.addMilestone(branch.id,'Anchor')
   const card={id:anchor.id,kind:'milestone' as const,title:anchor.name,boardId}
   const baseline=JSON.stringify([boards.branches,boards.edges,tasks.tasks])
   const malformed=[
     [{title:'First',tasks:['A'],parent:1},{title:'Second',tasks:['B']}],
     [{title:'Same',tasks:['A']},{title:'same!',tasks:['B']}],
     [{title:'A',tasks:['Same task']},{title:'B',tasks:['same task!']}],
     [{title:'Missing tasks',tasks:[]}],
     Array.from({length:41},(_,i)=>({title:`Stage ${i}`,tasks:[`Task ${i}`]})),
   ]
   const sendPlan=async(stages:unknown)=>{
     vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Claimed success',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:anchor.id,stages}}]},persisted:false} as never)
     await timi.continueCardPlan(card)
   }
   for(const stages of malformed){
     await sendPlan(stages)
     expect(JSON.stringify([boards.branches,boards.edges,tasks.tasks])).toBe(baseline)
     expect(timi.appliedActions.value.every(action=>action.kind==='warn')).toBe(true)
   }
   const add=vi.spyOn(tasks,'addTask').mockReturnValueOnce(null)
   try {
     await sendPlan([{title:'Valid stage',tasks:['Task A','Task B']}])
     expect(JSON.stringify([boards.branches,boards.edges,tasks.tasks])).toBe(baseline)
     expect(timi.appliedActions.value.every(action=>action.kind==='warn')).toBe(true)
   } finally { add.mockRestore() }
 })
 it('continuation avoids occupied estimated card frames and keeps all pre-existing coordinates',async()=>{
   const boards=useBranchesStore(),timi=useTimi(),boardId=boards.activeBoardId
   const branch=boards.addBranch('Root','target'),anchor=boards.addMilestone(branch.id,'Anchor',{x:100,y:100})
   boards.addMilestone(branch.id,'Occupied 1',{x:400,y:100})
   boards.addMilestone(branch.id,'Occupied 2',{x:400,y:266})
   boards.addMilestone(branch.id,'Occupied 3',{x:400,y:432})
   const prior=boards.branches[0]!.milestones.map(stage=>({id:stage.id,...stage.position}))
   const stages=[{title:'New root one',tasks:['Task one']},{title:'New root two',tasks:['Task two']},{title:'New child',tasks:['Task three'],parent:0}]
   vi.mocked($fetch).mockResolvedValueOnce({reply:{message:'Prepared',actions:[{kind:'createBoardPlan',payload:{boardId,sourceStageId:anchor.id,stages}}]},persisted:false} as never)
   await timi.continueCardPlan({id:anchor.id,kind:'milestone',title:anchor.name,boardId})
   const final=boards.branches[0]!.milestones
   expect(final).toHaveLength(7)
   expect(final.slice(0,4).map(stage=>({id:stage.id,...stage.position}))).toEqual(prior)
   const frames=final.map(stage=>({id:stage.id,...stage.position,width:220,height:142}))
   for(const child of frames.slice(4)) for(const other of frames.filter(frame=>frame.id!==child.id)) {
     expect(child.x < other.x+other.width && child.x+child.width > other.x && child.y < other.y+other.height && child.y+child.height > other.y).toBe(false)
   }
 })

})
