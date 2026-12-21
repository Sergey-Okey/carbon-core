import type { TimiAction, TimiReply } from './aiProtocol'

// A stage and its new tasks form one operation. Don't apply one without the other.
export function needsStageTaskBundle(input: string): boolean {
  return /^(?:(?:пожалуйста|давай)[,\s]+)*(?:создай|добавь|запиши|заведи)\s/iu.test(input.trim()) &&
    /(?:^|\s)этап(?:[\s\p{P}]|$)/iu.test(input) &&
    /(?:^|\s)(?:с\s+(?:(?:одной|двумя|тремя|новой|новыми)\s+){0,3}задач|и\s+(?:(?:одну|две|три|новую|новые)\s+){0,3}задач)/iu.test(input)
}

export function hasStageTaskBundle(actions: TimiAction[]): boolean {
  return actions.length === 1 && actions.some(({ kind, payload }) =>
    (kind === 'createMilestone' && Array.isArray(payload.tasks) && payload.tasks.length > 0) ||
    (kind === 'createBoardPlan' && Array.isArray(payload.stages) &&
      payload.stages.some(stage => Array.isArray(stage?.tasks) && stage.tasks.length > 0)))
}

// A narrow detector for acknowledgements followed only by a promise or a restatement.
// A real question, action, result or supplemental widget never triggers the retry.
export function needsTimiAnswerExpansion(input: string, reply: TimiReply, hasHistory = false): boolean {
  if (reply.question || reply.actions.length || reply.widget || reply.liveWidget || reply.search) return false
  if (!hasHistory && !/(?:как|что|почему|хочу|помоги|сделай|объясни|создай|план|нужно|подскажи|расскажи)/iu.test(input)) return false
  const answer = reply.message.trim()
  if (answer.length > 180 || /[\n•:;]|\b\d+[.)]/u.test(answer)) return false
  return /^(?:(?:отличная|хорошая|замечательная) идея|отлично|хорошо|здорово|хороший выбор|хорошая экономия|понял[а]?)[!.]?\s*(?:(?:теперь\s+)?(?:давай(?:те)?\s+)?(?:разбер[её]мся|обсудим|поговорим|рассмотрим|посмотрим|выясним)(?:,?\s+[^.!?]+)?[.!]?)?$/iu.test(answer)
}
