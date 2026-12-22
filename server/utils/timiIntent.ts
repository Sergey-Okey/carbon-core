import { TIMI_POLZA_MODEL, type AiConfig } from './aiConfig'
import type { ChatMessage } from './aiProvider'

export type TimiIntent = 'executor' | 'coach' | 'planner'

const DIRECT = /^(?:(?:тими|да|пожалуйста|давай|ок)[,:\s]+)*(?:создай|добавь|перенеси|отметь|архивируй|удали|переименуй|запиши|напомни|обнови|измени)(?:[\s\p{P}]|$)/iu
const COMPLEX = /(?:декомпоз|разбей\s+цел|дорожн\p{L}* карт|roadmap|стратег|бизнес.план|состав\p{L}* план|план\p{L}* (?:проект|поезд|запуск|открыт|достиж|праздник)|как (?:достич|добить|открыть|запустить|организовать|совместить)|несколько сфер|долгосрочн|на год вперед)/iu
const FOLLOW_UP = /^(?:да|нет|тогда|а если|только|давай|бюджет|срок|вместо|без|уточн|добавь в план|на пятниц|на неделю|на месяц|на год)(?:[\s\p{P}]|$)/iu

export function classifyTimiIntent(input: string, history: ChatMessage[] = []): TimiIntent {
  const clean = input.trim()
  if (COMPLEX.test(clean)) return 'planner'
  if (DIRECT.test(clean)) return 'executor'
  if (clean.length <= 160 && FOLLOW_UP.test(clean) &&
      history.slice(-6).some(row => row.role === 'user' && typeof row.content === 'string' && COMPLEX.test(row.content))) return 'planner'
  return 'coach'
}

export function selectTimiConfig(config: AiConfig, intent: TimiIntent, planOverride: string | null, voice = false, input = ''): AiConfig {
  const complex = !voice && intent === 'planner'
  if (config.transport === 'openai-gpt5') return { ...config, reasoningEffort: voice ? 'none' : complex ? 'medium' : 'low' }
  if (config.transport === 'polza') {
    // Give substantive coaching the same reasoning mode as a plan, without
    // paying for thinking on simple greetings, direct actions or voice.
    const coaching = !voice && intent === 'coach' && (input.trim().length > 24 || /(?:как|почему|объясни|сравни|помоги|посоветуй|выбрать)/iu.test(input))
    return { ...config, model: TIMI_POLZA_MODEL, fallback: undefined, thinking: complex || coaching }
  }
  if (config.transport === 'deepseek') {
    return { ...config, model: complex ? (planOverride || 'deepseek-v4-pro') : config.model, thinking: complex }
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
