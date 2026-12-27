import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'
import type { TaskTag } from '~/types/task.types'

const tag = (id: string, order: number): TaskTag => ({id, name:id, order})

describe('completion reward invariants', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('reopening and completing the same task cannot repeatedly generate points', () => {
    const tasks=useTasksStore()
    const user=useUserStore()
    const before=user.leaguePoints
    const task=tasks.addTask({title:'Дело',type:'TASK_DAY',tagIds:[],tags:[tag('a',0),tag('b',1)]})!
    tasks.completeTask(task.id)
    expect(user.leaguePoints-before).toBe(100)
    tasks.updateTask(task.id,{tags:[tag('a',0)]})
    expect(tasks.reopenTask(task.id)?.done).toBe(false)
    expect(user.leaguePoints).toBe(before)
    expect(user.completedTasksCount).toBe(0)
    expect(tasks.completionLog).toHaveLength(0)
    tasks.completeTask(task.id)
    expect(user.leaguePoints-before).toBe(50)
  })

  it('undoing today’s habit uses the originally awarded points, not later tags', () => {
    const tasks=useTasksStore()
    const user=useUserStore()
    const before=user.leaguePoints
    const habit=tasks.addTask({title:'Привычка',type:'HABIT',tagIds:[],tags:[tag('a',0)]})!
    tasks.completeTask(habit.id)
    expect(user.leaguePoints-before).toBe(25)
    user.addLeaguePoints(100)
    tasks.updateTask(habit.id,{tags:[tag('a',0),tag('b',1),tag('c',2)]})
    expect(tasks.undoTodayHabitCompletion(habit.id)).toBe(true)
    expect(user.leaguePoints-before).toBe(100)
    expect(user.completedTasksCount).toBe(0)
  })
})
