import { computeStreak, getLocalDateKey, completionDateKey } from '~/utils/analyticsMath'

export type HabitCompletionEntry = {
  at: number
  dateKey?: string
  taskId: string
}

export type HabitStat = {
  completions: number
  streak: number
  longest: number
}

export function habitDayCounts(
  log: HabitCompletionEntry[],
  taskId: string
): Map<string, number> {
  const days = new Map<string, number>()
  for (const entry of log) {
    if (entry.taskId !== taskId) continue
    if (!Number.isFinite(entry.at) || !Number.isFinite(new Date(entry.at).getTime())) continue
    const key = completionDateKey(entry)
    // A habit has one completion per local calendar day, even in old imported logs.
    days.set(key, 1)
  }
  return days
}

export function computeHabitStat(
  log: HabitCompletionEntry[],
  taskId: string,
  todayKey = getLocalDateKey(new Date())
): HabitStat {
  const days = habitDayCounts(log, taskId)
  const completions = [...days.values()].reduce((sum, count) => sum + count, 0)
  const streak = computeStreak(days, todayKey)
  return {
    completions,
    streak: streak.current,
    longest: streak.longest,
  }
}

export function summarizeHabits(
  habitIds: string[],
  log: HabitCompletionEntry[],
  todayKey = getLocalDateKey(new Date())
): HabitStat & { habitCount: number } {
  let completions = 0
  let streak = 0
  let longest = 0
  for (const id of habitIds) {
    const stat = computeHabitStat(log, id, todayKey)
    completions += stat.completions
    streak = Math.max(streak, stat.streak)
    longest = Math.max(longest, stat.longest)
  }
  return {
    habitCount: habitIds.length,
    completions,
    streak,
    longest,
  }
}
