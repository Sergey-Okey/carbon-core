/** Scope decisions are intentionally narrower than conversational intent. */
export type BoardManagement = 'create' | 'rename' | 'delete'
const commandStart = /^(?:(?:тими|да|пожалуйста|давай|ок|хорошо|можешь|можно|мне)[,:\s]+)*/iu
export function boardManagementIntent(input: string): BoardManagement | null {
  const line = input.trim().replace(commandStart, '')
  const noun = /^(?:(?:мне|новую|новой|отдельную|личную|общую|совместную|текущую|эту|мою|другую|старую|существующую|название|имя)\s+){0,4}доск[ауиеиок]+(?=$|[\s\p{P}])/iu
  const verb = /^(создай|сделай|добавь|заведи|переименуй|измени|обнови|отредактируй|удали|убери)\s+/iu.exec(line)
  if (!verb || !noun.test(line.slice(verb[0].length))) return null
  return /удали|убери/iu.test(verb[1]) ? 'delete' : /переименуй|измени|обнови|отредактируй/iu.test(verb[1]) ? 'rename' : 'create'
}
export function isBoardConfirmation(input: string, previousUser = '', previousAssistant = '') {
  return input.trim() === 'Подтверждаю действие' && (boardManagementIntent(previousUser) === 'delete' || /удалить доску/iu.test(previousAssistant)) && /подтверди|подтверждаю действие/iu.test(previousAssistant)
}
export function isBoardClarification(input: string, previousUser = '', previousAssistant = '') {
  return Boolean(boardManagementIntent(previousUser)) && /\?/u.test(previousAssistant) && !boardManagementIntent(input) &&
    input.trim().length <= 120 && !/^(?:почему|зачем|кто|что такое|как|расскажи|найди|покажи|создай|удали|добавь|отмена|отмени|не надо|нет)(?:\s|$)/iu.test(input.trim())
}
export type TaskObject = 'task' | 'habit'
export function requestedTaskObject(input: string): TaskObject | null {
  const line = input.trim().replace(commandStart, '')
  if (!/^(?:создай|добавь|запиши|заведи|поставь|переименуй|измени|обнови|перенеси|отметь|закрой|удали|архивируй|заархивируй)(?:\s|$)/iu.test(line)) return null
  const noun = /(?:^|\s)(задач[уаие]|привычк[уаие])(?=$|[\s\p{P}])/iu.exec(line)
  if (noun) return noun[1].toLowerCase().startsWith('привыч') ? 'habit' : 'task'
  if (/(?:каждый день|ежедневно|каждое утро|каждый вечер)/iu.test(line)) return 'habit'
  return null
}
export function unsupportedHabitFrequency(input: string) {
  return /(?:еженедельно|ежемесячно|ежегодно|через день|по (?:понедельникам|вторникам|средам|четвергам|пятницам|субботам|воскресеньям|будням|выходным)|раз(?:а)? в (?:недел|месяц|год)|каждую неделю|каждый месяц|каждый год)/iu.test(input)
}
export type TaskHorizon = 'TASK_DAY' | 'TASK_WEEK' | 'TASK_MONTH' | 'TASK_YEAR'
export function requestedTaskHorizon(input: string): TaskHorizon | null {
  if (/(?:на год|этот год|в этом году|до конца года|через год)/iu.test(input)) return 'TASK_YEAR'
  if (/(?:на месяц|этот месяц|в этом месяце|до конца месяца|через месяц)/iu.test(input)) return 'TASK_MONTH'
  if (/(?:на неделю|эту неделю|на этой неделе|до конца недели|через неделю)/iu.test(input)) return 'TASK_WEEK'
  if (/(?:на день|сегодня|завтра|послезавтра|\d{4}-\d{2}-\d{2}|в\s+\d{1,2}:\d{2})/iu.test(input)) return 'TASK_DAY'
  return null
}
export function relativeTaskDate(input: string, nowLocal?: string): string | null {
  const iso = /\b\d{4}-\d{2}-\d{2}\b/u.exec(input)?.[0]
  if (iso) return iso
  if (!nowLocal || !/^\d{4}-\d{2}-\d{2}/u.test(nowLocal)) return null
  const offset = /послезавтра/iu.test(input) ? 2 : /завтра/iu.test(input) ? 1 : /сегодня/iu.test(input) ? 0 : null
  if (offset === null) return null
  const date = new Date(nowLocal.slice(0,10)+'T12:00:00Z')
  if (!Number.isFinite(date.getTime())) return null
  date.setUTCDate(date.getUTCDate()+offset)
  return date.toISOString().slice(0,10)
}