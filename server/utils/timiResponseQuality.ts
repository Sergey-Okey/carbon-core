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

// A copied plan is only evidence of a missed turn when the user explicitly
// changed the brief. Short factual answers can legitimately be identical.
const changedBrief = /(?:^|[\s,])(?:уточняю|уточнение|переделай|сократи|пересчитай|адаптируй|измени|учти|а если|вместо|без бюджета)(?=$|[\s\p{P}])/iu
const newLimit = /(?:^|[\s,])(?:(?:только|всего|максимум|не больше|не более)\s+|(?:бюджет|срок|лимит)\s*[:—-]?\s*(?:до\s+)?)\d/iu
const repeatRequest = /(?:^|\s)(?:повтори(?:те)?|ещ[её] раз|продублируй|дословно)(?=$|[\s\p{P}])/iu
const greeting = /^(?:привет|здравствуй(?:те)?|добрый (?:день|вечер)|доброе утро|как (?:у тебя )?дела|спасибо(?:, на этом вс[её])?|на этом вс[её]|пока)[\s\p{P}]*$/iu
const writingRequest = /(?:^|\s)(?:напиши|составь|подготовь|перепиши)\s+(?:(?:коротк[а-яё]+|готов[а-яё]+|нов[а-яё]+)\s+)?(?:письмо|сообщение|текст|реплику|пост|ответ для)(?=$|[\s\p{P}])/iu
const genericPraise = '(?:(?:отличная|хорошая|замечательная|классная|прекрасная) (?:идея|ниша|тема)|(?:хороший|отличный|удачный) выбор|хорошая экономия|отлично|хорошо|здорово|супер|круто|прекрасно|понял[а]?|ок(?:ей)?|конечно)'
const genericSentence = new RegExp('^' + genericPraise + '(?:[.!…]+\\s*|$)', 'iu')
const genericComma = new RegExp('^' + genericPraise + '[,;:]\\s*(?=(?:теперь|давай(?:те)?|(?:я )?помогу|сначала|для начала|первый шаг)(?:\\s|$))', 'iu')
const emptyPromise = /^(?:конечно[!,.\s]+)?(?:(?:я\s+)?помогу|(?:теперь\s+)?(?:давай(?:те)?\s+)?(?:разбер[её]мся|обсудим|поговорим|рассмотрим|посмотрим|выясним)(?:,?\s+[^.!?]+)?)[.!…]*$/iu

const wantsDirectAnswer = /(?:^|[\s,])(?:ты\s+(?:мне\s+)?(?:скажи|ответь|реши|выбери)|(?:скажи|ответь|реши|выбери)\s+сам(?:а)?|сам(?:а)?\s+(?:скажи|ответь|реши|выбери)|без вопросов|не спрашивай|на тво[её] усмотрение|просто ответь)(?=$|[\s\p{P}])/iu
const emojiOnly = /^(?:[\s\p{P}]|\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0e|\ufe0f)*$/u

function comparableQuestion(value: string) {
  return value.trim().replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').replace(/\s+/g, ' ').toLocaleLowerCase('ru')
}

function finalQuestion(value: string) {
  return value.match(/[^.!?\n]+[?？]/gu)?.at(-1)?.trim() ?? ''
}
function withoutGenericLead(message: string): string {
  let answer = message.trim()
  // Strip only whole, standalone stock sentences at the beginning. Never edit
  // a factual sentence, user's quoted copy, or the substance of the answer.
  for (let count = 0; count < 4; count++) {
    const sentence = answer.replace(genericSentence, '')
    const clause = sentence.replace(genericComma, '')
    const next = clause === sentence ? clause : clause.replace(/^\p{Ll}/u, c => c.toLocaleUpperCase('ru'))
    if (next === answer) break
    answer = next
  }
  return answer
}

export function removeTimiPreamble(input: string, reply: TimiReply): TimiReply {
  if (repeatRequest.test(input) || writingRequest.test(input)) return reply
  const answer = withoutGenericLead(reply.message)
  return answer !== reply.message && (answer || reply.question) ? { ...reply, message: answer } : reply
}

export function needsTimiAnswerExpansion(input: string, reply: TimiReply, hasHistory = false, previousAnswer = ''): boolean {
  if (reply.actions.length || reply.widget || reply.liveWidget || reply.search) return false
  if (greeting.test(input.trim()) || repeatRequest.test(input)) return false
  const answer = withoutGenericLead(reply.message)
  const question = reply.question || finalQuestion(answer)
  if (question) {
    // The user has delegated judgment, or the model is simply looping on its
    // previous question. Give the existing single retry a chance to answer.
    if (wantsDirectAnswer.test(input)) return true
    if (hasHistory && comparableQuestion(question) === comparableQuestion(finalQuestion(previousAnswer)) &&
      (!answer || comparableQuestion(answer) === comparableQuestion(question) || answer === withoutGenericLead(previousAnswer))) return true
    return false
  }
  if (hasHistory && answer.length >= 64 && answer === withoutGenericLead(previousAnswer) && (changedBrief.test(input) || newLimit.test(input))) return true
  return !answer || emojiOnly.test(answer) || (answer.length <= 180 && !/[\n•:;]|\b\d+[.)]/u.test(answer) && emptyPromise.test(answer))
}