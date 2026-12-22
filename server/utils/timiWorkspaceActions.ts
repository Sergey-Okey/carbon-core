import { accountWorkspaceIntent, branchTransferIntent, boardManagementIntent, isBoardClarification, requestedTaskObject, requestedTaskHorizon, relativeTaskDate, unsupportedHabitFrequency, type BoardManagement } from '../../shared/timiWorkspaceIntent'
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
    if (snapshot?.accountOnly) return []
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
  const deleted=Array.isArray(snapshot?.deletedTasks)?snapshot.deletedTasks:[]
  return actions.flatMap(action=>{
    const p=action.payload
    if (action.kind==='createBoard'||action.kind==='updateBoard'||action.kind==='deleteBoard') return []
    if (snapshot?.accountOnly) {
      const account = accountWorkspaceIntent(input, !snapshot.activeBoard?.id)
      if (!account) return []
      if (account === 'analytics') return action.kind === 'resetAnalytics' ? [action] : []
      if (!['createTask','createHabit','updateTask','completeTask','deleteTask','deleteTasks','archiveTask','restoreTask','unarchiveTask','reopenTask'].includes(action.kind)) return []
    }
    if (action.kind==='resetAnalytics' && (snapshot?.activeBoardOnly || !snapshot)) return []
    if (action.kind === 'deleteTasks' && desired === 'habit') {
      if (!/(?:все|всё|каждую)\s+привыч/iu.test(input)) return []
      return [{ kind: 'deleteTasks', payload: { exceptTypes: ['TASK_DAY','TASK_WEEK','TASK_MONTH','TASK_YEAR'] } }]
    }
    // Implicit board mutations always need a selected destination. Standalone
    // tasks, habits and reminders remain available independently of a board.
    if (!snapshot?.activeBoard?.id && ['createBoardPlan','createBranch','updateBranch','deleteBranch','moveBranchToBoard','createMilestone','updateMilestone','moveMilestone','deleteMilestone','linkStages','advancePlan','addStageTasks','decorateBranch','decorateBoard'].includes(action.kind)) return []
    if (action.kind === 'moveBranchToBoard') {
      const source = boards.find(board=>board.id===snapshot?.activeBoard?.id)
      const target = boards.find(board=>board.id===p.targetBoardId)
      const branch = snapshot?.activeBoardBranches?.find(row=>row.id===p.id)
      if (!branchTransferIntent(input) || snapshot?.activeBoardOnly || !source || !target || !branch || source.id===target.id || !ownBoard(source) || !ownBoard(target)) return []
      if (!directBoardReference(input,target) || !input.toLocaleLowerCase().includes(branch.name.toLocaleLowerCase())) return []
    }
    if (['updateBranch','deleteBranch'].includes(action.kind) && !snapshot?.activeBoardBranches?.some(branch=>branch.id===p.id)) return []
    if (['updateMilestone','deleteMilestone','moveMilestone'].includes(action.kind) && !boards.find(board=>board.id===snapshot?.activeBoard?.id)?.stages?.some(stage=>stage.id===p.id)) return []
    if (action.kind==='moveMilestone' && !snapshot?.activeBoardBranches?.some(branch=>branch.id===p.branch||branch.name===p.branch)) return []
    if (action.kind==='createTask'||action.kind==='createHabit'){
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
    if (action.kind === 'restoreTask') {
      if (!snapshot?.accountOnly || !deleted.some(row => row.id === p.id && (!desired || (desired === 'habit' ? row.type === 'HABIT' : row.type.startsWith('TASK_'))))) return []
      return [action]
    }
    if (action.kind === 'unarchiveTask' || action.kind === 'reopenTask') {
      if (!snapshot?.accountOnly || !rows.some(row => row.id === p.id && row.type?.startsWith('TASK_') && (action.kind === 'unarchiveTask' ? row.archived : row.done))) return []
      return [action]
    }
    if(['updateTask','completeTask','deleteTask','archiveTask'].includes(action.kind)){
      const target=String(p.id??'')
      const list=desired==='habit'?habits:desired==='task'?rows.filter(row=>row?.type?.startsWith('TASK_')):[...rows,...habits]
      if(!target||!list.some(row=>row?.id===target))return []
      if (snapshot?.accountOnly && action.kind === 'deleteTask') {
        const lower = input.toLocaleLowerCase()
        const named = list.filter(row => row?.title && lower.includes(row.title.toLocaleLowerCase()))
        const max = Math.max(0, ...named.map(row => row.title.length))
        const exact = named.filter(row => row.title.length === max)
        if (!lower.includes(target.toLocaleLowerCase()) && (exact.length !== 1 || exact[0].id !== target)) return []
      }
      if(desired==='habit' && (action.kind==='archiveTask'||(action.kind==='updateTask'&&(p.type||p.dueDate||p.dueTime))))return []
      if(action.kind==='updateTask'&&desired==='task')return [{...action,payload:{...p,...(horizon?{type:horizon}:{}),...(due?{dueDate:due}:{})}}]
    }
    return [action]
  })
}
