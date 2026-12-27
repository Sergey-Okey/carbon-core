import { TIMI_POLZA_MODEL, timiPolzaChatModel, type AiConfig } from './aiConfig'
import type { ChatMessage } from './aiProvider'
import type { ResultKind } from './timiResult'

export type TimiIntent = 'executor' | 'coach' | 'planner'

const DIRECT = /^(?:(?:тими|да|пожалуйста|давай|ок)[,:\s]+)*(?:создай|добавь|перенеси|отметь|архивируй|удали|переименуй|запиши|напомни|обнови|измени)(?:[\s\p{P}]|$)/iu
const COMPLEX = /^(?:декомпоз\p{L}*|разбей\s+цел|(?:нужна?|состав\p{L}*|разработ\p{L}*|предлож\p{L}*|сдела\p{L}*)\s+(?:дорожн\p{L}* карт|roadmap|стратег|бизнес.план|план)|как (?:достич|добить|открыть|запустить|организовать|совместить))/iu
const ROUTINE = /^(?:создай|добавь|перенеси|отметь|архивируй|удали|переименуй|запиши|обнови|измени)\s+(?:мне\s+)?(?:(?:новую|новый|эту|этот)\s+)?(?:задач[уа]|событие|привычку|доску|напоминание|заметку)(?:[\s\p{P}]|$)|^напомни(?:\s|$)/iu
const OPTIONS = /(?:^|[\s\p{P}])(?:варианты|варинаты|вариаты|вариантов|варианта|альтернатив\p{L}*|сравни\p{L}*|сопоставь|что лучше|(?:как|что|какой|какую|какие) выбрать|предложи (?:несколько )?способ\p{L}*|options|compare)(?=$|[\s\p{P}])/iu
const PLAN = /^(?:(?:(?:помоги|можешь|можно)\s+)?(?:разбери|построй|составь|сделай|создай|оформи|придумай|подготовь|разработай|распиши|наметь|переделай|сократи|набросай|сформулируй)\s+.{0,50}?(?:цель|цели|план|планы|плана|палн|плн|roadmap|plan|goal)|(?:план|палн|плн|цель|roadmap|plan|goal)(?:[\s\p{P}]*$|\s+(?:на|по|для|запуска|достижения)\s)|(?:планирую|мечтаю|нужно (?:достичь|успеть|запустить|открыть|научиться))(?=$|[\s\p{P}]))|(?:по шагам|пошагов\p{L}*)(?=$|[\s\p{P}])/iu
const ASPIRATION = /(?:^|[\s\p{P}])(?:хочу|хачу|хчоу|хотел[а]? бы|собираюсь)\s+(?:\p{L}+\s+){0,4}(?:открыть|начать|выйти|запустить|удвоить|заработать|накопить|купить|научиться|выучить|освоить|создать|сделать|построить|подготовить|проверить|достичь|стать|переехать|похудеть|пробежать|бросить|развить|изменить|организовать|закончить|сдать|улучшить|увеличить|сократить|осилить|найти|получить|попасть|привлечь|собрать|написать|заняться)(?=$|[\s\p{P}])/iu
const STAGES = /^(?:(?:этапы|етапы|вехи|stages|milestones)[\s\p{P}]*$|(?:какие|покажи|распиши|предложи|разбей)\s+.{0,50}?(?:этапы|етапы|вехи|stages|milestones)(?=$|[\s\p{P}]))/iu
const FOLLOW_UP = /^(?:да|нет|тогда|а если|только|давай|учти|у меня|всего|максимум|теперь|бюджет|срок|вместо|без|уточн\p{L}*|переделай|сократи|пересчитай|продолж\p{L}*|первый|второй|третий|на \p{L}+|за \d+|\d+)(?:[\s\p{P}]|$)/iu
const RETURN = /^(?:давай )?(?:верн[её]мся|вернись|возвращаемся|снова про|продолжим про)/iu

const READ_OR_DISCUSS = /^(?:что такое |что значит |что (?!лучше|выбрать)|како[йяеие]+ (?!выбрать|этапы|есть альтернативы)|кто\s|почему |зачем |сколько\s|где\s|когда\s|чем отличается |как (?:зовут|называется|назвать|работает|пишется|произносится)|(?:что|како[йяеие]+) (?:сейчас )?у меня |(?:покажи|открой|удали|переименуй|перенеси|отметь|прочитай|напомни) |(?:я )?не хочу |без плана|не (?:строй|составляй|планируй)|(?:я )?хочу (?:просто |узнать|спросить|уточнить|сказать|поговорить|посмотреть|найти информацию))/iu

// A conversational request is a new intent even when prefixed by "now" or
// "let's"; those words alone must never re-enter the previous goal funnel.
const CONVERSATION = /^(?:(?:а|ну|так|теперь|тогда|давай|ладно|тими|пожалуйста|ок(?:ей)?)[,\s]+)*(?:(?:ты\s+(?:мне\s+)?)?(?:скажи|ответь|расскажи|объясни|подскажи|назови|найди|поищи|посмотри|проверь|поговорим|поболтаем|сменим тему)(?=[\s\p{P}]|$)|(?:что такое|что значит|кто|сколько|где|когда|как (?:зовут|называется|работает)|другая тема|не об этом|не про это|напомни(?: мне)?[,\s]+(?:как|кто|что|когда|где|почему))(?=[\s\p{P}]|$))/iu
const DELEGATED = /^(?:(?:ты\s+(?:мне\s+)?)?(?:сам\s+)?(?:скажи|реши|выбери|ответь)(?:\s+сам)?|на тво[её] усмотрение|без вопросов|не спрашивай)(?:[\s\p{P}]*$|[,\s]+(?:сам|мне|ты)[\s\p{P}]*$)/iu

function explicitResult(text: string): ResultKind | null {
  // An action can contain a title like “составить план”. It is still a single task.
  const command = text.replace(/^(?:(?:тими|да|пожалуйста|давай|ок)[,:\s]+)*/iu, '')
  if (/^(?:запиши|добавь|перенеси|примени|нанеси)\s+(?:(?:этот|готовый|предыдущий|наш)\s+)?план\s+на\s+(?:(?:текущую|выбранную|активную|эту)\s+)?доску(?:[\s\p{P}]|$)/iu.test(command)) return 'plan'
  if (ROUTINE.test(command)) return null
  if (/^(?:создай|добавь)\s+(?:мне\s+)?\d+\s+задач\p{L}*(?:[\s\p{P}]|$)/iu.test(command)) return null
  if (/^(?:(?:я\s+)?хочу\s+)?(?:напиш\p{L}*|напис\p{L}*|состав\p{L}*|подготов\p{L}*|созда\p{L}*)\s+(?:письмо|сообщение|текст|реплику|пост|ответ клиенту)(?=$|[\s\p{P}])/iu.test(command)) return null
  if (READ_OR_DISCUSS.test(command) || CONVERSATION.test(text)) return null
  if (OPTIONS.test(text)) return 'options'
  // Counted stage requests (including plus, range and bounds) are planners
  // even without the word «план». Do not promote numeric task titles or edits.
  if (/^(?:добавь|создай|предложи|придумай|разбей|распиши|составь|построй|сделай|подготовь)\s+(?:мне\s+)?(?:(?:подробное\s+)?(?:дерево|древо)\s+(?:из\s+)?)?(?:(?:не\s+(?:меньше|менее|более|больше)|как\s+минимум|хотя\s+бы|минимум|максимум|примерно|около|приблизительно|ориентировочно|более|больше|менее|меньше|от|до)\s+)?\d+(?:\s*(?:[-–—]|до)\s*\d+)?\s*(?:\+|и\s+(?:более|больше|выше))?\s+этап\p{L}*/iu.test(command)) return 'stages'
  if (/^(?:добавь|создай|предложи|придумай|разбей|распиши)(?:\s+[\p{L}\d]+){0,4}\s+(?:этап|вех)/iu.test(command)) return 'stages'
  if (COMPLEX.test(command) || PLAN.test(command) || ASPIRATION.test(command) || /^составь\s+плн/iu.test(command)) return 'plan'
  if (STAGES.test(text)) return 'stages'
  return null
}

function delegatedPlannerContinuation(history: ChatMessage[]): ResultKind | null {
  // A short hand-off such as "ты мне скажи" should inherit the plan only
  // when it directly answers a question from the planner. Without that
  // conversational evidence it remains a fresh, ordinary conversation.
  const last = history.at(-1)
  if (last?.role !== 'assistant' || typeof last.content !== 'string' || !/[?？]\s*$/.test(last.content.trim())) return null

  for (const turn of history.slice(0, -1).reverse()) {
    if (turn.role !== 'user' || typeof turn.content !== 'string') continue
    const prior = explicitResult(turn.content.trim().replace(/\s+/g, ' '))
    if (prior) return prior
    if (!FOLLOW_UP.test(turn.content.trim())) return null
  }
  return null
}

export function timiResultKind(input: string, history: ChatMessage[] = []): ResultKind | null {
  const clean = input.trim().replace(/\s+/g, ' ')
  const kind = explicitResult(clean)
  const returning = RETURN.test(clean)
  // Delegation is a narrower conversational form: resolve it first so
  // phrases like "ты мне скажи" can inherit a planner question when appropriate.
  if (!returning && DELEGATED.test(clean)) return kind ?? delegatedPlannerContinuation(history)
  if (!returning && CONVERSATION.test(clean)) return kind
  if (kind || (!returning && (clean.length > 200 || !FOLLOW_UP.test(clean)))) return kind
  // A new topic ends the previous planning thread unless the user asks to return.
  for (const turn of history.slice(-12).reverse()) {
    if (turn.role !== 'user' || typeof turn.content !== 'string') continue
    const text = turn.content.trim().replace(/\s+/g, ' ')
    const prior = explicitResult(text)
    if (prior) return prior
    if (!returning && !FOLLOW_UP.test(text)) break
  }
  return null
}

export function isPlanningFollowUp(input: string, history: ChatMessage[]) { return !explicitResult(input) && timiResultKind(input, history) === 'plan' && FOLLOW_UP.test(input.trim()) }

export function classifyTimiIntent(input: string, history: ChatMessage[] = []): TimiIntent {
  const clean = input.trim()
  if (timiResultKind(clean, history)) return 'planner'
  if (!CONVERSATION.test(clean) && !DELEGATED.test(clean) && DIRECT.test(clean)) return 'executor'
  return 'coach'
}

export function selectTimiConfig(config: AiConfig, intent: TimiIntent, planOverride: string | null, voice = false, input = ''): AiConfig {
  const complex = intent === 'planner'
  if (config.transport === 'openai-gpt5') return { ...config, reasoningEffort: voice ? 'none' : complex ? 'medium' : 'low' }
  if (config.transport === 'polza') {
    const coaching = !voice && intent === 'coach' && (input.trim().length > 24 || /(?:как|почему|объясни|сравни|помоги|посоветуй|выбрать)/iu.test(input))
    return {
      ...config, model: intent === 'executor' && !voice ? TIMI_POLZA_MODEL : timiPolzaChatModel(),
      fallback: undefined, thinking: complex || coaching,
      reasoningEffort: complex ? 'medium' : coaching ? 'low' : 'none',
    }
  }
  if (config.transport === 'deepseek') {
    return { ...config, fallback: undefined, thinking: complex }
  }
  return complex && planOverride ? { ...config, model: planOverride } : config
}

export function intentBlock(intent: TimiIntent): string {
  const labels = {
    planner: 'Планировщик: если человек сейчас обсуждает конкретную цель или план, выстрой цель → этапы → задачи и предложи их на текущей доске. Предлагай до трёх активных действий на горизонт; по новой теме отвечай напрямую.',
    coach: 'Собеседник: отвечай прямо по текущему вопросу. Если это совет, сопоставь варианты; если неизвестен факт или пользователь просит поиск, сначала используй инструменты проверки. Не навязывай цель, старую тему или анкету.',
    executor: 'Исполнитель: однозначную прямую просьбу превращай в точное действие из доступного протокола. Не выполняй массовые необратимые изменения без подтверждения.',
  }
  return 'Предварительный режим по запросу (ориентир, не обязательная форма ответа): ' + labels[intent]
}
