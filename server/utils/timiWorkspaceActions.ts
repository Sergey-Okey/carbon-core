import { boardManagementIntent, isBoardClarification, requestedTaskObject, requestedTaskHorizon, relativeTaskDate, unsupportedHabitFrequency, type BoardManagement } from '../../shared/timiWorkspaceIntent'
import type { ChatMessage } from './aiProvider'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'

export function workspaceBoardIntent(input: string, history: ChatMessage[]): { operation: BoardManagement; context: string } | null {
  const operation=boardManagementIntent(input)
  if (operation) return {operation, context:input}
  const last=history.at(-1), previous=history.at(-2)
  if (last?.role !== 'assistant' || previous?.role !== 'user' || typeof last.content !== 'string' || typeof previous.content !== 'string') return null
  if (!isBoardClarification(input,previous.content,last.content)) return null
  const inherited=boardManagementIntent(previous.content)
  return inherited ? {operation:inherited,context:previous.content+'\n'+input} : null
}

const ownBoard=(board: NonNullable<AiPromptWorkspaceSnapshot['boards']>[number]) => !board.shared && (!board.role || board.role === 'owner')
function directBoardReference(input: string, board: { id: string; name: string }, activeId?: string) {
  if (board.id === activeId && /(?:текущую|активную|эту|текущей|активной)\s+доск/iu.test(input)) return true
  const line=input.toLocaleLowerCase(), name=board.name.trim().toLocaleLowerCase()
  if (!name) return false
  return line.includes('«'+name+'»') || line.includes('"'+name+'"') || line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name))
}

export function authorizeWorkspaceActions(input: string, actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null, boardRequest: ReturnType<typeof workspaceBoardIntent>): TimiAction[] {
  const boards=Array.isArray(snapshot?.boards)?snapshot.boards.filter(row=>row && typeof row.id==='string' && typeof row.name==='string'):[]
  if (boardRequest) {
    const {operation,context}=boardRequest
    if (snapshot?.activeBoardOnly && operation !== 'rename') return []
    const targetContext = (operation === 'rename' ? context.replace(/\s+(?:в|на)\s+[^\n]+$/iu, '') : context)
    const referenced=boards.filter(board=>directBoardReference(targetContext,board,snapshot?.activeBoard?.id))
    const longest=Math.max(0,...referenced.map(board=>board.name.length))
    const matching=referenced.filter(board=>board.name.length===longest)
    if (operation === 'rename' && !matching.length && /переименуй\s+(?:мне\s+)?доску\s+(?:в|на)\s+/iu.test(context)) {
      const active=boards.find(board=>board.id===snapshot?.activeBoard?.id)
      if(active) matching.push(active)
    }
    return actions.filter(action=>{
      if(operation==='create') return (action.kind==='createBoard'||action.kind==='createBoardPlan') && typeof action.payload.name==='string' && !boards.some(board=>board.name.toLocaleLowerCase()===String(action.payload.name).trim().slice(0,48).toLocaleLowerCase())
      if(action.kind!==(operation==='rename'?'updateBoard':'deleteBoard'))return false
      const board=boards.find(row=>row.id===action.payload.id)
      if(!board || (snapshot?.activeBoardOnly && board.id!==snapshot.activeBoard?.id))return false
      if(matching.length!==1 || matching[0].id!==board.id)return false
      if(operation==='delete')return ownBoard(board)&&boards.length>1
      return ownBoard(board)||(board.shared&&(board.role==='owner'||board.role==='editor'))
    }).slice(0,1)
  }
  const desired=requestedTaskObject(input)
  const horizon=requestedTaskHorizon(input)
  const due=relativeTaskDate(input,snapshot?.nowLocal)
  const rows=Array.isArray(snapshot?.tasks)?snapshot.tasks:[]
  const habits=Array.isArray(snapshot?.habits)?snapshot.habits:[]
  const activeBoard=boards.find(board=>board.id===snapshot?.activeBoard?.id)
  const activeStageIds=new Set((activeBoard?.stages??[]).map(stage=>stage.id))
  const activeTaskIds=new Set(rows.filter(row=>row && row.type?.startsWith('TASK_') && (row.onBoard || (row.stageIds??[]).some(id=>activeStageIds.has(id)))).map(row=>row.id))
  const habitIds=new Set(habits.map(row=>row.id))
  const branchRows=Array.isArray(snapshot?.activeBoardBranches)?snapshot.activeBoardBranches:[]
  const branchNames=new Set(branchRows.flatMap(branch=>[branch.id,branch.name]))
  return actions.flatMap(action=>{
    const p=action.payload
    const id=String(p.id??'')
    // Fail closed for every ID-targeted mutation, even when the intent parser
    // could not classify the user's wording as a task or stage request.
    if(action.kind==='updateTask' && !activeTaskIds.has(id) && !(desired==='habit' && habitIds.has(id)))return []
    if((action.kind==='deleteTask'||action.kind==='archiveTask')&&!activeTaskIds.has(id))return []
    if(action.kind==='completeTask' && !(desired==='habit'?habitIds.has(id):activeTaskIds.has(id)))return []
    if(['updateMilestone','deleteMilestone','moveMilestone','addStageTasks'].includes(action.kind)&&!activeStageIds.has(id))return []
    if(action.kind==='linkStages' && (!activeStageIds.has(String(p.from??''))||!activeStageIds.has(String(p.to??''))||p.from===p.to))return []
    if(action.kind==='createMilestone' && (typeof p.branch==='string'?!branchNames.has(p.branch):branchRows.length>1))return []
    if(action.kind==='moveMilestone' && !branchNames.has(String(p.branch??'')))return []
    if(['createBoardPlan','createBranch','createTask','createMilestone','advancePlan','decorateBoard'].includes(action.kind)&&(!activeBoard||snapshot?.readOnly))return []
    if(action.kind==='decorateBranch' && (!activeBoard||snapshot?.readOnly||!branchNames.has(String(p.branch??''))))return []
    if (action.kind==='createBoard'||action.kind==='updateBoard'||action.kind==='deleteBoard') return []
    if(action.kind==='createTask'||action.kind==='createHabit'){
      if(desired==='habit')return unsupportedHabitFrequency(input)||p.frequency && p.frequency!=='daily'?[]:[{kind:'createHabit' as const,payload:{title:p.title,frequency:'daily'}}]
      if(desired==='task' || action.kind==='createTask'){
        if(!desired && p.type==='HABIT')return []
        const type=horizon || (typeof p.type==='string'&&p.type.startsWith('TASK_')?p.type:'TASK_DAY')
        if(p.dueTime&&type!=='TASK_DAY')return []
        const payload={...p,type,...(due?{dueDate:due}:{})}
        return [{kind:'createTask' as const,payload}]
      }
      if(unsupportedHabitFrequency(input)||p.frequency&&p.frequency!=='daily')return []
      return [action]
    }
    if(['updateTask','completeTask','deleteTask','archiveTask'].includes(action.kind)&&desired){
      const target=String(p.id??'')
      const list=desired==='habit'?habits:rows.filter(row=>row?.type?.startsWith('TASK_'))
      if(!target||!list.some(row=>row?.id===target))return []
      if(desired==='habit' && (action.kind==='archiveTask'||(action.kind==='updateTask'&&(p.type||p.dueDate||p.dueTime))))return []
      if(action.kind==='updateTask'&&desired==='task')return [{...action,payload:{...p,...(horizon?{type:horizon}:{}),...(due?{dueDate:due}:{})}}]
    }
    return [action]
  })
}