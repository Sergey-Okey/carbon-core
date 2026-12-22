import { TIMI_POLZA_MODEL, timiPolzaChatModel, type AiConfig } from './aiConfig'
import type { ChatMessage } from './aiProvider'
import type { ResultKind } from './timiResult'

export type TimiIntent = 'executor' | 'coach' | 'planner'

const DIRECT = /^(?:(?:тими|да|пожалуйста|давай|ок)[,:\s]+)*(?:создай|добавь|перенеси|отметь|архивируй|удали|переименуй|запиши|напомни|обнови|измени)(?:[\s\p{P}]|$)/iu
const COMPLEX = /(?:декомпоз|разбей\s+цел|дорожн\p{L}* карт|roadmap|стратег|бизнес.план|состав\p{L}* план|план\p{L}* (?:проект|поезд|запуск|открыт|достиж|праздник)|как (?:достич|добить|открыть|запустить|организовать|совместить)|несколько сфер|долгосрочн|на год вперед)/iu
const ROUTINE = /^(?:создай|добавь|перенеси|отметь|архивируй|удали|переименуй|запиши|обнови|измени)\s+(?:мне\s+)?(?:(?:новую|новый|эту|этот)\s+)?(?:задач[уа]|событие|привычку|доску|напоминание|заметку)(?:[\s\p{P}]|$)|^напомни(?:\s|$)/iu
const OPTIONS = /(?:^|[\s\p{P}])(?:варианты|варинаты|вариаты|вариантов|варианта|альтернатив\p{L}*|сравни\p{L}*|сопоставь|что лучше|(?:как|что|какой|какую|какие) выбрать|предложи (?:несколько )?способ\p{L}*|options|compare)(?=$|[\s\p{P}])/iu
const PLAN = /(?:^|[\s\p{P}])(?:цель|цели|целей|целями|целям|план|планы|плана|планом|планирую|палн|roadmap|plan|goal|мечтаю|нужно (?:достичь|успеть|запустить|открыть|научиться)|по шагам|пошагов\p{L}*)(?=$|[\s\p{P}])/iu
const ASPIRATION = /(?:^|[\s\p{P}])(?:хочу|хачу|хчоу|хотел[а]? бы|собираюсь)\s+(?:\p{L}+\s+){0,4}(?:открыть|начать|выйти|запустить|удвоить|заработать|накопить|купить|научиться|выучить|освоить|создать|сделать|построить|подготовить|проверить|достичь|стать|переехать|похудеть|пробежать|бросить|развить|изменить|организовать|закончить|сдать|улучшить|увеличить|сократить|осилить|найти|получить|попасть|привлечь|собрать|написать|заняться)(?=$|[\s\p{P}])/iu
const STAGES = /(?:^|[\s\p{P}])(?:этап(?:ы|а|ов|ам|ами)?|етапы|вехи|stages|milestones)(?=$|[\s\p{P}])/iu
const FOLLOW_UP = /^(?:да|нет|тогда|а если|только|давай|учти|у меня|всего|максимум|теперь|бюджет|срок|вместо|без|уточн\p{L}*|переделай|сократи|пересчитай|продолж\p{L}*|первый|второй|третий|на \p{L}+|за \d+|\d+)(?:[\s\p{P}]|$)/iu
const RETURN = /^(?:давай )?(?:верн[её]мся|вернись|возвращаемся|снова про|продолжим про)/iu

const READ_OR_DISCUSS = /^(?:что такое |почему |зачем |(?:что|како[йяеие]+) (?:сейчас )?у меня |(?:покажи|открой|удали|переименуй|перенеси|отметь|прочитай|напомни) |(?:я )?не хочу |без плана|не (?:строй|составляй|планируй)|(?:я )?хочу (?:просто |узнать|спросить|уточнить|сказать|поговорить|посмотреть))/iu

function explicitResult(text: string): ResultKind | null {
  // An action can contain a title like “составить план”. It is still a single task.
  const command = text.replace(/^(?:(?:тими|да|пожалуйста|давай|ок)[,:\s]+)*/iu, '')
  if (ROUTINE.test(command)) return null
  if (OPTIONS.test(text)) return 'options'
  if (READ_OR_DISCUSS.test(command)) return null
  if (/^(?:добавь|создай|предложи|придумай|разбей|распиши)(?:\s+[\p{L}\d]+){0,4}\s+(?:этап|вех)/iu.test(command)) return 'stages'
  if (COMPLEX.test(text) || PLAN.test(text) || ASPIRATION.test(text) || /^составь\s+плн/iu.test(command)) return 'plan'
  if (STAGES.test(text)) return 'stages'
  return null
}

export function timiResultKind(input: string, history: ChatMessage[] = []): ResultKind | null {
  const clean = input.trim().replace(/\s+/g, ' ')
  const kind = explicitResult(clean)
  const returning = RETURN.test(clean)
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

export function classifyTimiIntent(input: string, history: ChatMessage[] = []): TimiIntent {
  const clean = input.trim()
  if (timiResultKind(clean, history)) return 'planner'
  if (DIRECT.test(clean)) return 'executor'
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
    planner: 'Планировщик: проверь GROW и выстрой цель → этапы → задачи, если цель ясна. Предлагай до трёх активных действий на горизонт.',
    coach: 'Коуч: отвечай на текущую просьбу, проясняй только важное, сопоставляй варианты и ограничения, не превращай разговор в анкету.',
    executor: 'Исполнитель: однозначную прямую просьбу превращай в точное действие из доступного протокола. Не выполняй массовые необратимые изменения без подтверждения.',
  }
  return 'Предварительный режим по запросу (ориентир, не обязательная форма ответа): ' + labels[intent]
}
