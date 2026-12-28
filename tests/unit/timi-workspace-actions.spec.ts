import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTimi } from '~/composables/useTimi'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { $fetch } from '#build/fetch'
vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
const originalWidth=window.innerWidth
const action=(kind:string,payload:Record<string,unknown>)=>({kind,payload})
function stub(actions: ReturnType<typeof action>[], question:string|null=null, options:{label:string}[]=[]){
  vi.mocked($fetch).mockResolvedValue({chatId:'workspace-test',reply:{message:question?'Удалить доску «Работа». Ничего пока не изменено.':'Предложено изменение.',question,options,actions},persisted:false,memory:[]} as never)
}
describe('Timi actual workspace store actions',()=>{
  beforeEach(()=>{
    setActivePinia(createPinia())
    Object.assign(useAuthStore(),{currentUser:{id:'workspace-unit-user'},isAuthenticated:true,authMode:'local'})
    Object.defineProperty(window,'innerWidth',{configurable:true,value:1440})
    useBranchesStore().ensureBoardsHydrated()
    useTimi().clear()
  })
  afterEach(()=>{useTimi().clear();vi.mocked($fetch).mockReset();Object.defineProperty(window,'innerWidth',{configurable:true,value:originalWidth})})
  it('creates new personal board, renames another board, and preserves explicit delete scope after confirmation',async()=>{
    const boards=useBranchesStore(), timi=useTimi(), initial=boards.activeBoardId
    stub([action('createBoard',{name:'Работа'})]);await timi.send('Тими, создай мне новую доску Работа')
    const created=boards.boards.find(b=>b.name==='Работа');expect(created).toBeTruthy();expect(created?.id).not.toBe(initial)
    stub([action('updateBoard',{id:initial,name:'Главная'})]);await timi.send('Переименуй доску '+boards.boards.find(b=>b.id===initial)!.name+' в Главная')
    expect(boards.boards.find(b=>b.id===initial)?.name).toBe('Главная')
    stub([], 'Подтверди эти изменения?', [{label:'Подтверждаю действие'}]);await timi.send('Удали доску Работа')
    expect(boards.boards.find(b=>b.id===created!.id)).toBeTruthy()
    stub([action('deleteBoard',{id:created!.id})]);await timi.send('Подтверждаю действие')
    expect(boards.boards.find(b=>b.id===created!.id)).toBeUndefined();expect(boards.activeBoardId).toBe(initial)
    const requests=vi.mocked($fetch).mock.calls.filter(([url])=>url==='/api/ai/act')
    for(const [,options] of requests) expect((options as {body:{snapshot:{activeBoardOnly?:boolean}}}).body.snapshot.activeBoardOnly).not.toBe(true)
  })
  it('refuses shared viewer deletion and keeps habits separate from scoped tasks/horizon',async()=>{
    const boards=useBranchesStore(), tasks=useTasksStore(),timi=useTimi()
    const shared=boards.addBoard({name:'Чужая'})!;boards.updateBoard(shared.id,{shared:true,role:'viewer'})
    stub([action('deleteBoard',{id:shared.id})]);await timi.send('Удали доску Чужая')
    expect(boards.boards.some(b=>b.id===shared.id)).toBe(true)
    boards.setActiveBoard(boards.boards.find(b=>b.id!==shared.id)!.id)
    stub([action('createHabit',{title:'Зарядка',frequency:'daily'})]);await timi.send('Создай привычку зарядка ежедневно')
    stub([action('createTask',{title:'Отчёт',type:'TASK_MONTH'})]);await timi.send('Создай задачу отчёт на месяц')
    expect(tasks.tasks.find(t=>t.title==='Зарядка')?.type).toBe('HABIT')
    expect(tasks.tasks.find(t=>t.title==='Отчёт')?.type).toBe('TASK_MONTH')
    expect(timi.appliedActions.value.some(row=>row.text.includes('месяц'))).toBe(true)
  })
  it('refuses cloud-account mutations with no authenticated action receipt',async()=>{
    const auth = useAuthStore()
    auth.authMode = 'cloud'
    vi.mocked($fetch).mockResolvedValueOnce({user: {id: 'workspace-unit-user', email: 'fixture@example.invalid', name: 'Fixture', bio: '', avatar: '', createdAt: '2026-01-01T00:00:00.000Z'}, subscription: {active: true, expiresAt: ''}} as never)
    expect(await auth.refreshSession()).toEqual({success: true})
    expect(auth.cloudSessionStatus).toBe('verified')
    const boards=useBranchesStore(),tasks=useTasksStore(),timi=useTimi()
    const before=JSON.stringify({boards:boards.boards,tasks:tasks.tasks})
    stub([action('createTask',{title:'Unverified cloud write'})])
    await timi.send('Create task')
    expect(JSON.stringify({boards:boards.boards,tasks:tasks.tasks})).toBe(before)
    expect(timi.appliedActions.value.length).toBeGreaterThan(0)
    expect(timi.appliedActions.value.every(row=>row.kind==='warn')).toBe(true)
    expect(timi.messages.value.at(-1)?.text).toBe('Действия не выполнены.')
  })

})