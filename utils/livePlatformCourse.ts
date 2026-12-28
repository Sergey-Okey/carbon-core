import type { CourseLessonId } from './platformCourse'

export type LiveCourseStep = {
  id: string
  group: CourseLessonId
  target: string
  title: string
  text: string
  mode: 'click' | 'read'
  desktop?: boolean
  mobile?: boolean
  recovery?: string
  alternative?: string
  alternativeText?: string
}
const nav = (id: string) => '[data-tour="nav-' + id + '"]'
const button = (id: string) => '[data-tour="' + id + '"]'
const click = (id: string, group: CourseLessonId, target: string, title: string, text: string, options: Partial<LiveCourseStep> = {}): LiveCourseStep => ({ id, group, target, title, text, mode:'click', ...options })
const read = (id: string, group: CourseLessonId, target: string, title: string, text: string, options: Partial<LiveCourseStep> = {}): LiveCourseStep => ({ id, group, target, title, text, mode:'read', ...options })
const STEPS: LiveCourseStep[] = [
  click('board','board',nav('board'),'Доска','Нажмите, чтобы открыть карту целей.',{desktop:true}),
  click('branch','board',button('board-add-branch'),'Ветка','Нажмите +. Ветка объединяет направление.',{desktop:true,recovery:'board'}),
  read('branch-name','board','#branch-name','Название ветки','Здесь задают название цели.',{desktop:true,recovery:'branch'}),
  click('branch-cancel','board',button('course-branch-cancel'),'Вернуться на доску','Закройте пример. Ничего не сохраняем.',{desktop:true,recovery:'branch'}),
  read('stage','board',button('board-add-milestone'),'Этап','После создания ветки добавляйте этап здесь.',{desktop:true,recovery:'board'}),
  read('mobile-board','board',nav('board'),'Карта целей','Дерево этапов доступно на широком экране. На телефоне здесь Тими.',{mobile:true}),
  click('tasks','tasks',nav('tasks'),'Задачи','Откройте список дел и привычек.'),
  click('task-add','tasks',button('task-add-day'),'Новая задача','Нажмите + в списке на сегодня.',{recovery:'tasks'}),
  read('task-name','tasks','#task-title','Название задачи','Введите название при создании. В курсе не сохраняем.',{recovery:'task-add'}),
  click('task-cancel','tasks',button('course-task-cancel'),'Закройте пример','Нажмите «Отмена».',{recovery:'task-add'}),
  click('habit-add','tasks',button('habit-add'),'Привычки','Нажмите +, чтобы открыть ежедневную привычку.',{recovery:'tasks'}),
  click('habit-cancel','tasks',button('course-task-cancel'),'Ежедневная привычка','Нажмите «Отмена», чтобы продолжить.',{recovery:'habit-add'}),
  click('calendar','calendar',nav('calendar'),'Календарь','Откройте календарь задач и событий.'),
  click('calendar-next','calendar',button('course-calendar-next'),'Следующий период','Нажмите стрелку, чтобы перелистнуть календарь.',{recovery:'calendar'}),
  click('analytics','analytics',nav('analytics'),'Аналитика','Откройте статистику активности.'),
  click('analytics-period','analytics','[aria-label="Период аналитики"] [role="radio"]:last-child','Период','Нажмите, чтобы изменить период статистики.',{recovery:'analytics'}),
  click('timi-board','timi',nav('board'),'Тими','Вернитесь на доску к помощнику.',{desktop:true}),
  click('timi-open','timi',button('board-timi'),'Помощник Тими','Нажмите кнопку Тими на доске, чтобы открыть чат.',{desktop:true,recovery:'timi-board',alternative:'.timi-panel__input, .timi-panel__limit',alternativeText:'Тими уже открыт.'}),
  click('timi-mobile','timi',nav('board'),'Тими','Откройте помощника.',{mobile:true}),
  read('timi-input','timi','.timi-panel__input','Спросите Тими','Здесь задают цель или вопрос. Запрос не отправляем.',{recovery:'timi-board',alternative:'.timi-panel__limit',alternativeText:'Лимит Тими исчерпан. Для новых запросов нужен подходящий тариф.'}),
  click('sharing','sharing',nav('friends'),'Общий доступ','Откройте раздел совместной работы.'),
  read('sharing-info','sharing','[aria-label="Раздел общего доступа"]','Совместные доски','Приглашения и совместные доски доступны по подписке.',{recovery:'sharing',alternative:nav('friends'),alternativeText:'Для совместных досок нужна подписка. Обучение бесплатно.'}),
  click('notifications','profile',button('header-notifications'),'Уведомления','Нажмите колокольчик, чтобы посмотреть уведомления.'),
  click('notifications-close','profile',button('notification-close'),'Закройте уведомления','Нажмите крестик, чтобы вернуться.',{recovery:'notifications'}),
  click('profile','profile',button('header-profile')+'[aria-expanded="false"]','Профиль','Нажмите на аватар, чтобы открыть меню.',{alternative:button('profile-account'),alternativeText:'Меню профиля уже открыто.'}),
  read('profile-menu','profile',button('profile-account'),'Ваш профиль','Здесь находятся персональные сведения.',{recovery:'profile'}),
  click('settings','profile',button('profile-settings'),'Настройки','Откройте управление оформлением и поведением.',{recovery:'profile'}),
]
export function liveCourseSteps(mobile: boolean): LiveCourseStep[] {
  return STEPS.filter(step => mobile ? !step.desktop : !step.mobile)
}
export type PlatformCourseProgress = { version:3; status:'new'|'started'|'finished'|'skipped'; step:number; completed:string[]; skipped:string[]; mobile:boolean }

/** Keep completed lessons and terminal status when the learner changes viewport. */
export function reconcileCourseProgress(saved: Partial<PlatformCourseProgress> | null, mobile: boolean): PlatformCourseProgress {
  const base: PlatformCourseProgress = {version:3,status:'new',step:0,completed:[],skipped:[],mobile}
  if (!saved || !['new','started','finished','skipped'].includes(saved.status || '')) return base
  const allIds = STEPS.map(item => item.id)
  const valid = liveCourseSteps(mobile).map(item => item.id)
  base.completed = Array.isArray(saved.completed) ? allIds.filter(id=>saved.completed!.includes(id)) : []
  base.skipped = Array.isArray(saved.skipped) ? allIds.filter(id=>saved.skipped!.includes(id) && !base.completed.includes(id)) : []
  const missing = valid.findIndex(id => !base.completed.includes(id) && !base.skipped.includes(id))
  if (saved.status === 'new') return base
  if (saved.status === 'skipped') { base.status='skipped'; return base }
  if (saved.status === 'finished') { base.status='finished'; base.step=valid.length; return base }
  base.status='started'
  if (saved.mobile === mobile) {
    // The old desktop track had an extra profile-menu step before opening Timi.
    const legacyStep = Math.trunc(Number(saved.step) || 0)
    const removedIndex = valid.indexOf('timi-open')
    const migratedStep = saved.version !== 3 && !mobile && legacyStep > removedIndex ? legacyStep - 1 : legacyStep
    const stored = Math.max(0, Math.min(valid.length, migratedStep))
    base.step = stored < valid.length ? stored : missing < 0 ? valid.length : missing
  } else {
    base.step = missing < 0 ? valid.length : missing
  }
  if (base.step === valid.length) base.status='finished'
  return base
}

export type CoachRect = { left:number; top:number; right:number; bottom:number; width:number; height:number }
export type CoachViewport = { width:number; height:number; left?:number; top?:number; safe?:{top:number;right:number;bottom:number;left:number} }
export type CoachPlacement = { x:number; y:number; side:'right'|'left'|'top'|'bottom'; maxHeight:number; width:number }
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(n,max))
export function placeCoachmark(rect:CoachRect,viewport:CoachViewport,cardWidth:number,cardHeight:number):CoachPlacement|null {
  const edge=12,gap=16,inset=viewport.safe
  const left=(viewport.left??0)+edge+(inset?.left??0),top=(viewport.top??0)+edge+(inset?.top??0)
  const right=(viewport.left??0)+viewport.width-edge-(inset?.right??0),bottom=(viewport.top??0)+viewport.height-edge-(inset?.bottom??0)
  const w=Math.min(cardWidth,right-left),h=Math.min(cardHeight,bottom-top)
  if(w<180||h<112)return null
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2
  const room={right:right-rect.right-gap,left:rect.left-left-gap,top:rect.top-top-gap,bottom:bottom-rect.bottom-gap}
  const sides:CoachPlacement['side'][]=viewport.width>=640?['right','left','top','bottom']:['top','bottom','right','left']
  const chosen=sides.find(side=>room[side]>=(side==='right'||side==='left'?w:h))??(['top','bottom'] as const).filter(side=>room[side]>=112).sort((a,b)=>room[b]-room[a])[0]
  if(!chosen)return null
  const maxHeight=chosen==='top'||chosen==='bottom'?Math.min(h,room[chosen]):h
  return {side:chosen,maxHeight,width:w,x:clamp(chosen==='right'?rect.right+gap:chosen==='left'?rect.left-gap-w:x-w/2,left,right-w),y:clamp(chosen==='top'?rect.top-gap-maxHeight:chosen==='bottom'?rect.bottom+gap:y-maxHeight/2,top,bottom-maxHeight)}
}
export function skipCourseSteps(steps:LiveCourseStep[],current:number):number {
  const depend:Record<string,string[]>={branch:['branch-name','branch-cancel'],'task-add':['task-name','task-cancel'],'habit-add':['habit-cancel'],profile:['profile-menu','settings'],notifications:['notifications-close'],'timi-open':['timi-input']}
  let next=current+1
  while(next<steps.length&&depend[steps[current]?.id??'']?.includes(steps[next]!.id))next++
  return next
}
export function recoverCourseStep(steps: LiveCourseStep[], current: number): number {
  const step=steps[current]
  if (!step) return 0
  const key=step.recovery==='timi-board'&&!steps.some(item=>item.id==='timi-board')?'timi-mobile':step.recovery
  const index=key?steps.findIndex(item=>item.id===key):-1
  return index>=0?index:Math.max(0,current-1)
}

export type CourseObservation = { activeNav:string; formOpen:boolean; branchFormOpen:boolean; targetVisible:boolean; calendarBefore:string; calendarNow:string; selected:boolean; profileExpanded:boolean; profileActionVisible:boolean; timiVisible:boolean; notificationsOpen:boolean }
export function courseActionVerified(id:string,seen:CourseObservation):boolean {
  const nav:Record<string,string>={board:'board',tasks:'tasks',calendar:'calendar',analytics:'analytics','timi-board':'board','timi-mobile':'board',sharing:'friends',settings:'settings'}
  if(nav[id])return seen.activeNav===nav[id]
  switch(id){
    case 'branch':return seen.branchFormOpen
    case 'task-add':case 'habit-add':return seen.formOpen
    case 'branch-cancel':case 'task-cancel':case 'habit-cancel':return !seen.targetVisible
    case 'calendar-next':return !!seen.calendarNow&&seen.calendarNow!==seen.calendarBefore
    case 'analytics-period':return seen.selected
    case 'timi-open':return seen.timiVisible
    case 'notifications':return seen.notificationsOpen
    case 'notifications-close':return !seen.notificationsOpen
    case 'profile':return seen.profileExpanded&&seen.profileActionVisible
    default:return false
  }
}
