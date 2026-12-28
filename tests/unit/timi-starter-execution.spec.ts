import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import BoardStart from '~/components/guided/BoardStart.vue'
import { useTimi } from '~/composables/useTimi'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { timiSyncGate } from '~/shared/timiSyncGuard'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
const owner = 'starter-qa-user'
const stages = Array.from({length: 30}, (_, i) => ({
  title: 'Stage ' + (i+1), description: 'Outcome ' + (i+1),
  tasks: ['Task ' + (i+1) + ' A', 'Task ' + (i+1) + ' B'],
  parent: i < 3 ? -1 : Math.floor((i-3)/2),
}))
const response = (boardId: string, requestId?: string) => ({
  reply: {message: 'Prepared', question: null, options: [], actions: [{
    kind: 'createBoardPlan', payload: {boardId, stages, planLabel: 'Coffee shop'},
  }]},
  persisted: false,
  ...(requestId ? {actionReceipt: {requestId, status: 'pending'}} : {}),
})
async function verifyCloudSession() {
  const auth = useAuthStore()
  Object.assign(auth, {authMode: 'cloud'})
  vi.mocked($fetch).mockResolvedValueOnce({user: {id: owner, email: 'fixture@example.invalid', name: 'Fixture', bio: '', avatar: '', createdAt: '2026-01-01T00:00:00.000Z'}, subscription: {active: true, expiresAt: ''}} as never)
  expect(await auth.refreshSession()).toEqual({success: true})
  expect(auth.cloudSessionStatus).toBe('verified')
}

describe('empty board uses real Timi action executor', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.assign(useAuthStore(), {currentUser: {id: owner}, isAuthenticated: true, authMode: 'local'})
    useBranchesStore().ensureBoardsHydrated()
    useTimi().clear()
  })
  afterEach(() => {
    useTimi().clear()
    vi.mocked($fetch).mockReset()
  })

  it('creates all 30 stages and 60 tasks on the chosen existing board, with exact edges', async () => {
    const boards = useBranchesStore()
    const old = boards.addBranch('Existing', 'target')
    const oldId = boards.activeBoardId
    const fresh = boards.addBoard({name:'QA fresh'}, {claimUnlinked:false})!
    vi.mocked($fetch).mockResolvedValue(response(fresh.id) as never)
    const result = await useTimi().sendStarterPlan('Открытие кофейни: 30 этапов и 60 задач, дерево', fresh.id)
    expect(result).toBe(true)
    const plan = boards.branches[0]!
    expect(plan.milestones).toHaveLength(30)
    expect(plan.milestones.flatMap(stage => stage.taskIds)).toHaveLength(60)
    expect(useTasksStore().tasks).toHaveLength(60)
    expect(boards.edges).toHaveLength(30)
    for (const [i, stage] of plan.milestones.entries()) {
      const parent = stages[i]!.parent
      expect(boards.edges.some(edge=>edge.source === (parent<0 ? plan.id : plan.milestones[parent]!.id) && edge.target===stage.id)).toBe(true)
    }
    expect(boards.boards.find(board=>board.id===oldId)?.branches.map(branch=>branch.id)).toEqual([old.id])
    const body = vi.mocked($fetch).mock.calls.find(row=>row[0]==='/api/ai/act')?.[1]?.body as {requestId:string,text:string,history:unknown[],snapshot:{activeBoardOnly:boolean,activeBoard:{id:string},boards:unknown[]}}
    expect(body.requestId).toBeTruthy()
    expect(body.snapshot.activeBoardOnly).toBe(true)
    expect(body.snapshot.activeBoard.id).toBe(fresh.id)
    expect(body.snapshot.boards).toHaveLength(1)
    expect(body.history).toEqual([])
    expect(body.text).not.toContain('тремя последовательными этапами')
  })

  it('refuses other-board replies and cancellation before applying', async () => {
    const boards = useBranchesStore()
    const selected = boards.activeBoardId
    vi.mocked($fetch).mockResolvedValue(response('wrong-board') as never)
    expect(await useTimi().sendStarterPlan('Build a plan', selected)).toBe(false)
    expect(boards.branches).toHaveLength(0)
    const controller = new AbortController()
    let release!: (value:unknown)=>void
    const deferred = new Promise(resolve=>{release=resolve})
    vi.mocked($fetch).mockImplementation((async()=>deferred) as unknown as typeof $fetch)
    const run = useTimi().sendStarterPlan('Build a plan', selected, controller.signal)
    controller.abort()
    release(response(selected))
    expect(await run).toBe(false)
    expect(boards.branches).toHaveLength(0)
    expect(useTasksStore().tasks).toHaveLength(0)
  })

  it('does not redirect a delayed plan when the selected board changes', async () => {
    const boards=useBranchesStore()
    const selected=boards.activeBoardId
    let release!: (value:unknown)=>void
    const deferred=new Promise(resolve=>{release=resolve})
    vi.mocked($fetch).mockImplementation((async()=>deferred) as unknown as typeof $fetch)
    const run=useTimi().sendStarterPlan('Build a plan',selected)
    const second=boards.addBoard({name:'Other'},{claimUnlinked:false})!
    release(response(selected))
    expect(await run).toBe(false)
    expect(boards.activeBoardId).toBe(second.id)
    expect(boards.branches).toHaveLength(0)
    expect(boards.boards.find(board=>board.id===selected)?.branches).toHaveLength(0)
  })

  it('does not send a starter plan while the cloud session is unverified', async () => {
    const auth = useAuthStore()
    Object.assign(auth, {authMode: 'cloud'})
    expect(auth.cloudSessionStatus).toBe('unverified')
    const board = useBranchesStore()
    vi.mocked($fetch).mockClear()
    expect(await useTimi().sendStarterPlan('Build a plan', board.activeBoardId)).toBe(false)
    expect(vi.mocked($fetch).mock.calls.some(row => row[0] === '/api/ai/act')).toBe(false)
    expect(board.branches).toHaveLength(0)
    expect(useTasksStore().tasks).toHaveLength(0)
  })

  it('requires a receipt in a cloud account and reports success only after server verification', async () => {
    await verifyCloudSession()
    const boards=useBranchesStore()
    const selected=boards.activeBoardId
    vi.mocked($fetch).mockResolvedValue(response(selected) as never)
    expect(await useTimi().sendStarterPlan('Build a plan',selected)).toBe(false)
    expect(boards.branches).toHaveLength(0)
    const publish=vi.fn(async()=> 'persisted' as const)
    const unregister=timiSyncGate.register(publish,async()=> 'a'.repeat(64))
    try {
      vi.mocked($fetch).mockImplementation((async (request:unknown,options?:{body?:{requestId?:string}})=>{
        if(String(request)==='/api/ai/act')return response(selected,options?.body?.requestId)
        if(String(request)==='/api/ai/receipt')return {status:'verified',verifiedCount:1,total:1}
        return {}
      }) as unknown as typeof $fetch)
      expect(await useTimi().sendStarterPlan('Build a plan',selected)).toBe(true)
      expect(boards.branches[0]?.milestones).toHaveLength(30)
      expect(publish).toHaveBeenCalledWith(owner,expect.any(String),'a'.repeat(64))
      expect(useTimi().messages.value.at(-1)?.receiptStatus).toBe('verified')
    } finally { unregister() }
  })

  it('submits the empty-board UI through the same executor, not the legacy three-card installer', async () => {
    const boards=useBranchesStore()
    const selected=boards.activeBoardId
    vi.mocked($fetch).mockResolvedValue(response(selected) as never)
    const wrapper=mount(BoardStart,{
      props:{boardId:selected,owner,demo:false},
      global:{stubs:{TimiHeroOrb:true}},
    })
    await wrapper.get('textarea').setValue('Открытие кофейни: 30 этапов и 60 задач')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.emitted('installed')).toEqual([[selected]])
    expect(boards.branches[0]?.milestones).toHaveLength(30)
    wrapper.unmount()
  })
  it('does not trust an internally inconsistent verified ACK and regeneration cannot repeat the plan', async () => {
    await verifyCloudSession()
    const boards=useBranchesStore(), timi=useTimi(), boardId=boards.activeBoardId
    const publish=vi.fn(async()=> 'persisted' as const)
    const unregister=timiSyncGate.register(publish,async()=> 'a'.repeat(64))
    try {
      vi.mocked($fetch).mockImplementation((async (request:unknown,options?:{body?:{requestId?:string,regenerate?:boolean}})=>{
        if(String(request)==='/api/ai/act')return response(boardId,options?.body?.requestId)
        if(String(request)==='/api/ai/receipt')return {status:'verified',verifiedCount:0,total:1}
        return {}
      }) as unknown as typeof $fetch)
      expect(await timi.sendStarterPlan('Build a plan',boardId)).toBe(false)
      expect(boards.branches[0]?.milestones).toHaveLength(30)
      expect(useTasksStore().tasks).toHaveLength(60)
      const answer=timi.messages.value.at(-1)!
      expect(answer.receiptStatus).not.toBe('verified')
      expect(answer.text).not.toBe('Изменения сохранены и проверены на сервере.')
      const graph=JSON.stringify([boards.branches,boards.edges,useTasksStore().tasks])
      await timi.regenerateReply(answer.id)
      expect(JSON.stringify([boards.branches,boards.edges,useTasksStore().tasks])).toBe(graph)
      expect(timi.messages.value.at(-1)?.receiptStatus).toBe(answer.receiptStatus)
      expect(publish).toHaveBeenCalledTimes(1)
    } finally { unregister() }
  })

})
