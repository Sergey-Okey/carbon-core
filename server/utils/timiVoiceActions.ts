import type { TimiAction } from './aiProtocol'
import { draftPlacement } from './timiDraftPlan'
import { permitsImplicitPlan } from './timiGuide'

type Kind = TimiAction['kind']

/** Speech is less reliable than typed text. Require a current explicit command,
 * not inferred goals, a question, a quotation or an inherited answer. */
export function voiceWorkspaceKinds(input: string): Kind[] {
  const clean = input.trim().replace(/^(?:(?:тими|да|пожалуйста|давай|ок|хорошо)[,:\s]+)*/iu, '')
  if (!clean || clean.length > 2000 || /[?？]$|(?:^|\s)(?:не\s+(?:надо|нужно|создавай|добавляй|записывай|удаляй|меняй|архивируй|переноси|отмечай|закрывай|переименовывай)|например|гипотетически|если бы)(?=$|\s|[,.])/iu.test(clean) || !permitsImplicitPlan(clean)) return []
  if (draftPlacement(clean)) return ['createBoardPlan']
  if (/^напомни(?:\s+мне)?\s+(?:как|кто|что|где|почему|когда|сколько)(?:\s|$)/iu.test(clean)) return []
  if (/^(?:напомни|поставь\s+напоминание)\s+\S/iu.test(clean)) return ['createReminder']
  const match = /^(создай|добавь|заведи|запиши|сделай|составь|переименуй|измени|обнови|отредактируй|редактируй|исправь|дополни|переделай|перестрой|скорректируй|перенеси|отметь|закрой|разбей|разложи|соедини|свяжи|удали|архивируй|заархивируй|восстанови|верни|переоткрой)\s+(.+)$/iu.exec(clean)
  if (!match) return []
  const verb = match[1]!.toLocaleLowerCase(), rest = match[2]!
  // Identify the first requested workspace object; later nouns can simply be
  // a title. No access to account profile, settings or shared boards.
  if (/^(?:добавь|запиши)$/u.test(verb) && /^в\s+этап\s+.+\s+задач/iu.test(rest)) return ['addStageTasks']
  const object = /^(?:(?:мне|мою|мой|мои|новую|новый|новые|личную|личный|текущую|текущий|активную|активный|эту|этот|эти|все|всё|открытые|активные|одну|две|три|несколько|\d+)\s+){0,5}?(доск[ауие]|этап(?:ы|а|ов)?|ветк[ауи]|задач(?:у|и|а)?|привычк[ауи]|план(?:ы|а)?|напоминани[ея])(?=$|[\s\p{P}])/iu.exec(rest)?.[1]?.toLocaleLowerCase()
  if (!object) return []
  const board = object.startsWith('доск'), stage = object.startsWith('этап'), branch = object.startsWith('ветк')
  const task = object.startsWith('задач'), habit = object.startsWith('привыч'), plan = object.startsWith('план')
  const create = /^(?:создай|добавь|заведи|запиши|сделай|составь)$/u.test(verb)
  const edit = /^(?:переименуй|измени|обнови|отредактируй|редактируй|исправь|дополни|переделай|перестрой|скорректируй)$/u.test(verb)
  if (create) {
    if (rest.trim().replace(/[.!]+$/u, '').toLocaleLowerCase().endsWith(object)) return [] // Missing title or details.
    if (board) return /(?:^|\s)план(?:$|[\s\p{P}])/iu.test(rest) ? ['createBoard','createBoardPlan'] : ['createBoard']
    if (stage) return object === 'этапы' ? ['createMilestone','createBoardPlan'] : ['createMilestone']
    if (branch) return ['createBranch']
    if (task) return /(?:в|к)\s+(?:текущему\s+)?этап/iu.test(rest) ? ['addStageTasks'] : ['createTask']
    if (habit) return ['createHabit']
    if (object.startsWith('напоминани')) return ['createReminder']
    if (plan && /(?:на|в)\s+(?:(?:этой|активной|текущей|эту|активную|текущую)\s+)?доск/iu.test(rest)) return ['createBoardPlan','createMilestone']
  }
  if (edit) {
    if (board) return ['updateBoard']
    if (stage) return ['updateMilestone','addStageTasks']
    if (branch) return ['updateBranch']
    if (task || habit) return ['updateTask']
    if (plan) return ['updateMilestone','addStageTasks','updateTask','moveMilestone','linkStages','createMilestone']
  }
  if (verb === 'перенеси') return stage ? ['moveMilestone'] : task ? ['updateTask'] : []
  if (verb === 'отметь' || verb === 'закрой') return (task || habit) && !/(?:не\s*выполн|не\s*готов|не\s*сделан)/iu.test(rest) ? ['completeTask'] : []
  if (verb === 'разбей' || verb === 'разложи') return stage ? ['addStageTasks'] : []
  if (verb === 'соедини' || verb === 'свяжи') return stage ? ['linkStages'] : []
  if (verb === 'удали') return task || habit ? ['deleteTask','deleteTasks'] : stage ? ['deleteMilestone'] : branch ? ['deleteBranch'] : []
  if (verb === 'архивируй' || verb === 'заархивируй') return task ? ['archiveTask'] : []
  if (verb === 'восстанови' || verb === 'верни' || verb === 'переоткрой') return task || habit ? ['restoreTask','unarchiveTask','reopenTask'] : []
  return []
}

export function voiceNeedsConfirmation(actions: TimiAction[]): boolean {
  return actions.some(action => /^(?:delete|archive|reset)/u.test(action.kind))
}
