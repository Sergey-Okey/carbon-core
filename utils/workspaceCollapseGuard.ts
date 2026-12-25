/** Loss checks must compare the exact personal cloud payload, not the selected
 * board's live mirror. Intentional deletions are acknowledged by exact IDs. */
export type WorkspaceEntity = 'tasks' | 'events' | 'branches'
export type WorkspaceCounts = Record<WorkspaceEntity, number>
type Inventory = Record<WorkspaceEntity, Set<string>>
type Row = Record<string, unknown>
const kinds: WorkspaceEntity[] = ['tasks','events','branches']
const row = (value:unknown):Row => value && typeof value==='object'&&!Array.isArray(value)?value as Row:{}
const rows = (value:unknown):Row[] => Array.isArray(value)?value.filter(value=>value&&typeof value==='object'&&!Array.isArray(value)) as Row[]:[]
const identity = (value:unknown):string => typeof value==='string' && value ? value : ''
function ids(value:unknown):string[]{return rows(value).map(item=>identity(item.id)).filter(Boolean)}
function stringIds(value:unknown):string[]{return Array.isArray(value)?value.map(identity).filter(Boolean):[]}
const emptyInventory = ():Inventory=>({tasks:new Set(),events:new Set(),branches:new Set()})
export const workspaceBranchKey=(boardId:string,branchId:string)=>JSON.stringify([boardId,branchId])
function branchIdentity(key:string):string{
  try {const value=JSON.parse(key);return Array.isArray(value)?identity(value[1]):''}catch{return ''}
}
const count=(inventory:Inventory):WorkspaceCounts=>({tasks:inventory.tasks.size,events:inventory.events.size,branches:inventory.branches.size})
/** The live `branches` field mirrors the active board. It is only a fallback
 * for legacy payloads that do not yet have a boards array. */
export function workspaceInventory(value:unknown):{active:Inventory;intentional:Inventory}{
  const snapshot=row(value),tasks=row(snapshot.tasks),calendar=row(snapshot.calendarEvents),graph=row(snapshot.branches)
  const active=emptyInventory(),intentional=emptyInventory()
  for(const id of ids(tasks.tasks))active.tasks.add(id)
  for(const id of [...ids(tasks.deletedTasks),...stringIds(tasks.purgedTaskIds)])intentional.tasks.add(id)
  const events=Array.isArray(calendar.events)?calendar.events:tasks.calendarEvents
  for(const id of ids(events))active.events.add(id)
  const sharedTaskIds=new Set<string>()
  const hasBoards=Array.isArray(graph.boards)
  const boards: Row[]=hasBoards?rows(graph.boards):[{id:identity(graph.activeBoardId)||'legacy',branches:graph.branches}]
  for(const board of boards){
    const boardId=identity(board.id)
    if(!boardId)continue
    for(const branch of rows(board.branches)){
      const branchId=identity(branch.id)
      if(!branchId)continue
      const key=workspaceBranchKey(boardId,branchId)
      if(board.shared===true){
        // Moving a record into the separately synchronized shared scope is
        // not disappearance from the personal workspace.
        intentional.branches.add(key)
        for(const id of [...stringIds(branch.taskIds),...stringIds(branch.directTaskIds),...rows(branch.milestones).flatMap(stage=>stringIds(stage.taskIds))]){intentional.tasks.add(id);sharedTaskIds.add(id)}
      } else active.branches.add(key)
    }
  }
  // Old payloads may carry the task even though it also belongs to a shared
  // board; use the same domain as the personal cloud serializer.
  for(const id of sharedTaskIds)active.tasks.delete(id)
  return {active,intentional}
}
export type WorkspaceCollapse = {before:WorkspaceCounts;current:WorkspaceCounts;kind:WorkspaceEntity}
type Mark = {kind:WorkspaceEntity;key:string;generation:number}
type Assessment = {
  owner:string
  epoch:number
  active:Inventory
  expected:Inventory
  marks:Mark[]
  warning:WorkspaceCollapse|null
}
/** Retain the expected high-water mark for unexplained shrinkage, so several
 * small losses still trigger the existing >50% alert. Advance it after an
 * accepted save with additions or explicit deletions. Never share account state. */
export function createWorkspaceCollapseGuard(){
  let owner=''
  let baseline:Inventory|null=null
  let warned=false
  let generation=0
  let epoch=0
  const intentional:Record<WorkspaceEntity,Map<string,number>>={tasks:new Map(),events:new Map(),branches:new Map()}
  function clearMarks(){for(const kind of kinds)intentional[kind].clear()}
  function reset(nextOwner:string,value:unknown){
    epoch++;owner=nextOwner;baseline=workspaceInventory(value).active;warned=false;clearMarks()
  }
  function markRemoval(account:string,kind:WorkspaceEntity,keys:readonly string[]){
    if(account!==owner||!baseline)return
    for(const key of keys){
      if(!key)continue
      if(baseline[kind].has(key)){intentional[kind].set(key,++generation);continue}
      if(kind==='branches'){
        // A branch can move to another board before the next cloud save.
        // Match the old identity only when it is unique across the baseline.
        const branchId=branchIdentity(key)
        if(!branchId)continue
        const candidates=[...baseline.branches].filter(previous=>branchIdentity(previous)===branchId)
        if(candidates.length===1)intentional.branches.set(candidates[0]!,++generation)
      }
    }
  }
  function assess(account:string,value:unknown):Assessment{
    const {active,intentional:evidence}=workspaceInventory(value)
    const expected=emptyInventory(),marks:Mark[]=[]
    const previous=owner===account?baseline:null
    for(const kind of kinds){
      if(previous){
        for(const [key,mark] of intentional[kind])marks.push({kind,key,generation:mark})
        for(const key of previous[kind])if(active[kind].has(key)||(!intentional[kind].has(key)&&!evidence[kind].has(key)))expected[kind].add(key)
      }else expected[kind]=new Set(active[kind])
    }
    const before=count(expected),current=count(active)
    const lost=kinds.filter(kind=>before[kind]>=2&&current[kind]*2<before[kind])
    lost.sort((a,b)=>(before[b]-current[b])-(before[a]-current[a]))
    const warning=lost.length&&!(owner===account&&warned)?{before,current,kind:lost[0]!}:null
    return {owner:account,epoch,active,expected,marks,warning}
  }
  function accept(result:Assessment):WorkspaceCollapse|null{
    if(result.epoch!==epoch)return null
    if(owner!==result.owner||!baseline){
      epoch++;owner=result.owner;baseline=result.active;warned=false;clearMarks()
      return null
    }
    for(const mark of result.marks)if(intentional[mark.kind].get(mark.key)===mark.generation)intentional[mark.kind].delete(mark.key)
    for(const kind of kinds)baseline[kind]=result.active[kind].size>=result.expected[kind].size?result.active[kind]:result.expected[kind]
    if(kinds.every(kind=>result.active[kind].size>=result.expected[kind].size))warned=false
    if(result.warning)warned=true
    return result.warning
  }
  return {reset,markRemoval,assess,accept}
}
