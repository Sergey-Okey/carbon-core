import type { TimiReply } from './aiProtocol'

// A narrow detector for acknowledgements followed only by a promise or a restatement.
// A real question, action, result or supplemental widget never triggers the retry.
export function needsTimiAnswerExpansion(input: string, reply: TimiReply, hasHistory = false): boolean {
  if (reply.question || reply.actions.length || reply.widget || reply.liveWidget || reply.search) return false
  if (!hasHistory && !/(?:как|что|почему|хочу|помоги|сделай|объясни|создай|план|нужно|подскажи|расскажи)/iu.test(input)) return false
  const answer = reply.message.trim()
  if (answer.length > 180 || /[\n•:;]|\b\d+[.)]/u.test(answer)) return false
  return /^(?:(?:отличная|хорошая|замечательная) идея|отлично|хорошо|здорово|понял[а]?)[!.]?\s*(?:(?:теперь\s+)?(?:давай(?:те)?\s+)?(?:разбер[её]мся|обсудим|поговорим|рассмотрим|посмотрим|выясним)(?:,?\s+[^.!?]+)?[.!]?)?$/iu.test(answer)
}
