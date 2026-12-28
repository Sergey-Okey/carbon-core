import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { $fetch } from '#build/fetch'
import { useCalendarReminders } from '~/composables/useCalendarReminders'
import { useTaskActions } from '~/composables/useTaskActions'
import { useTimi } from '~/composables/useTimi'
import { useBranchesStore } from '~/stores/branches.store'
import { useAuthStore } from '~/stores/auth.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { useNotificationsStore } from '~/stores/notifications.store'
import { useSettingsStore } from '~/stores/settings.store'
import { useTasksStore } from '~/stores/tasks.store'
import { getLocalDateKey } from '~/utils/analyticsMath'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

const tomorrow = () => {
  const date = new Date()
  date.setDate(date.getDate()+1)
  return getLocalDateKey(date)
}

describe('Task one-off reminder lifecycle', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.assign(useAuthStore(),{isAuthenticated:true,currentUser:{id:'local-owner'},authMode:'local'})
    useSettingsStore().notificationsEnabled=true
    vi.mocked($fetch).mockReset()
  })

  it('cancels only the completed, archived and removed task reminders, not the habit or event', async () => {
    const tasks=useTasksStore()
    const notifications=useNotificationsStore()
    const calendar=useCalendarEventsStore()
    const reminders=useCalendarReminders()
    const actions=useTaskActions()
    const create=(title: string, type:'HABIT'|'TASK_DAY'='TASK_DAY') => tasks.addTask({
      title,type,tagIds:[],targetDate:tomorrow(),targetTime:'12:00',
    }, {skipLimit:true})!
    const complete=create('Выполнить')
    const archive=create('В архив')
    const remove=create('Удалить')
    const keep=create('Оставить')
    const habit=create('Привычка','HABIT')
    for (const task of [complete,archive,remove,keep,habit]) {
      await reminders.scheduleCalendarReminder({kind:'task',taskId:task.id,title:task.title,dateKey:tomorrow(),time:'12:00'})
    }
    await reminders.scheduleCalendarReminder({kind:'event',eventId:'event',title:'Событие',dateKey:tomorrow(),time:'12:00'})
    expect(notifications.reminders).toHaveLength(12)
    actions.toggleTask(complete.id)
    actions.archiveTask(archive.id)
    actions.removeTask(remove.id)
    actions.toggleTask(habit.id)
    await flushPromises()
    expect(calendar.calendarReminderLinks.map(link=>link.taskId).sort()).toEqual([keep.id,keep.id,habit.id,habit.id,'event:event','event:event'].sort())
    expect(notifications.reminders).toHaveLength(6)
    expect(vi.mocked($fetch)).not.toHaveBeenCalled()
  })

  it('cancels a confirmed Timi deletion and reinstates the reminder if that deletion is undone', async () => {
    const boards=useBranchesStore()
    boards.ensureBoardsHydrated()
    const tasks=useTasksStore()
    const calendar=useCalendarEventsStore()
    const reminders=useCalendarReminders()
    const task=tasks.addTask({title:'Дело Тими',type:'TASK_DAY',tagIds:[],targetDate:tomorrow(),targetTime:'12:00'})!
    boards.linkTaskToActiveBoard(task.id)
    await reminders.scheduleCalendarReminder({kind:'task',taskId:task.id,title:task.title,dateKey:tomorrow(),time:'12:00'})
    const timi=useTimi()
    timi.clear()
    vi.mocked($fetch).mockResolvedValue({
      chatId:'reminder-test',
      reply:{message:'Готово',question:null,options:[],actions:[{kind:'deleteTask',payload:{id:task.id}}]},
      persisted:false,memory:[],
    } as never)
    try {
      await timi.send('Удали дело Тими')
      await flushPromises()
      expect(tasks.tasks.some(item=>item.id===task.id)).toBe(false)
      expect(calendar.calendarReminderLinks.filter(link=>link.taskId===task.id)).toHaveLength(0)
      const report=timi.appliedActions.value.find(item=>item.kind==='remove')
      expect(report?.undoable).toBe(true)
      timi.undoAppliedAction(report!.id)
      await flushPromises()
      expect(tasks.tasks.some(item=>item.id===task.id)).toBe(true)
      expect(calendar.calendarReminderLinks.filter(link=>link.taskId===task.id)).toHaveLength(2)
    } finally { timi.clear() }
  })

  it('queues a cancellation behind in-flight scheduling and removes both returned reminder IDs', async () => {
    Object.assign(useAuthStore(),{authMode:'cloud'})
    const tasks=useTasksStore()
    const calendar=useCalendarEventsStore()
    const task=tasks.addTask({title:'Дело',type:'TASK_DAY',tagIds:[],targetDate:tomorrow(),targetTime:'12:00'})!
    let release!: (value: {id:string})=>void
    const first=new Promise<{id:string}>(resolve=>{release=resolve})
    const deleted: string[]=[]
    let creations=0
    vi.mocked($fetch).mockImplementation((async (url:string, options:{body:{id:string};headers?:Record<string,string>})=>{
      if (url === '/api/reminders' || url === '/api/reminders/action') expect(options.headers?.['x-cof-expected-account']).toBe('local-owner')
      if(url==='/api/reminders') return ++creations===1 ? first : {id:'second'}
      if(url==='/api/reminders/action') {
        deleted.push(options.body.id)
        return {ok:true}
      }
      return {}
    }) as never)
    const scheduled=useCalendarReminders().scheduleCalendarReminder({
      kind:'task',taskId:task.id,title:task.title,dateKey:tomorrow(),time:'12:00',
    })
    useTaskActions().toggleTask(task.id)
    release({id:'first'})
    await scheduled
    await flushPromises()
    expect(deleted).toEqual(['first','second'])
    expect(calendar.calendarReminderLinks).toHaveLength(0)
  })
})
