import { BOARD_ICON_NAMES } from '~/utils/boardIcons'

const STAGE_COLORS = ['#4caf7f', '#f59e0b', '#ff4d4d', '#d6d6d6']

const FALLBACK_ICONS = [
  'target',
  'wallet',
  'home',
  'file-text',
  'package',
  'users',
  'rocket',
  'trending-up',
]

const ICON_RULES: Array<{ pattern: RegExp; icon: string }> = [
  { pattern: /концепц|идея|меню|исслед|рын|спрос|аудитор/i, icon: 'sparkles' },
  { pattern: /эконом|бюджет|финанс|деньг|расход|прибыл|смет|юнит/i, icon: 'wallet' },
  { pattern: /помещ|место|аренд|локац|город|точк/i, icon: 'home' },
  { pattern: /документ|разреш|юрид|лиценз|налог|регистрац|договор/i, icon: 'file-text' },
  { pattern: /оборуд|поставщ|закуп|техник|мебел|ремонт/i, icon: 'package' },
  { pattern: /команд|персонал|найм|обучен|сотрудник|люди/i, icon: 'users' },
  { pattern: /запуск|открыт|маркет|реклам|продвиж|клиент/i, icon: 'rocket' },
  { pattern: /метрик|аналит|рост|продаж|первый месяц|результат|цель/i, icon: 'trending-up' },
]

export type PlanStageLook = { icon: string; markerColor: string }

export function planStageLook(title: string, index: number): PlanStageLook {
  const color = STAGE_COLORS[index % STAGE_COLORS.length]
  const byKeyword = ICON_RULES.find((rule) => rule.pattern.test(title))?.icon
  const fallback = FALLBACK_ICONS[index % FALLBACK_ICONS.length]
  const preferred = byKeyword || fallback
  return {
    icon: BOARD_ICON_NAMES.includes(preferred) ? preferred : 'target',
    markerColor: color,
  }
}

export function planBranchLook(index = 0): PlanStageLook {
  return {
    icon: 'target',
    markerColor: STAGE_COLORS[index % STAGE_COLORS.length],
  }
}

export function isBoardIcon(value: string): boolean {
  return BOARD_ICON_NAMES.includes(value)
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

export const PLAN_STAGE_COUNT = STAGE_COLORS.length
