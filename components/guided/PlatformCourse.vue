<template>
  <Teleport to="body">
    <div v-if="course.isOpen" class="platform-coach" data-testid="platform-course">
      <div v-for="(panel,index) in scrims" :key="index" class="platform-coach__scrim" :style="panel" aria-hidden="true" />
      <div v-if="box && target && !tooSmall && !missing" class="platform-coach__spot" data-testid="course-spot" :style="holeStyle" aria-hidden="true" />
      <article v-if="viewport.width" ref="card" class="platform-coach__card" :class="{ 'is-fallback': !placement }"
        data-testid="course-card" :style="cardStyle" aria-labelledby="course-title" tabindex="-1" @click.stop :aria-busy="!!pending">
        <header class="platform-coach__head">
          <span class="platform-coach__icon"><component :is="currentIcon" :size="19" aria-hidden="true" /></span>
          <div class="platform-coach__heading"><h2 id="course-title">{{ title }}</h2></div>
          <AppButton type="button" variant="ghost" size="sm" icon-only class="platform-coach__close" aria-label="Приостановить обучение" @click="course.pause()"><X :size="16" aria-hidden="true" /></AppButton>
        </header>
        <div class="platform-coach__progress" role="group" :aria-label="'Шаг '+stepNumber+' из '+course.steps.length">
          <template v-for="(group,index) in groups" :key="group">
            <i v-if="index" class="platform-coach__line" :class="{ 'is-done':groupComplete(groups[index-1]!) }" aria-hidden="true" />
            <span class="platform-coach__dot" :class="{ 'is-done':groupComplete(group), 'is-current':course.step?.group===group&&!course.welcome }" aria-hidden="true">
              <Check v-if="groupComplete(group)" :size="10" :stroke-width="3" />
              <span v-else-if="course.step?.group===group&&!course.welcome" />
            </span>
          </template>
        </div>
        <div class="platform-coach__note" aria-live="polite">
          <p>{{ description }}</p>
          <span>{{ course.welcome ? '7 разделов' : stepNumber+' / '+course.steps.length }}</span>
        </div>
        <footer class="platform-coach__actions">
          <template v-if="course.welcome">
            <AppButton size="sm" variant="ghost" @click="course.skipCourse()">Пропустить</AppButton>
            <AppButton size="sm" variant="primary" @click="course.start()">Начать</AppButton>
          </template>
          <AppButton v-else-if="done" size="sm" variant="primary" @click="course.pause()">Завершить</AppButton>
          <template v-else>
            <AppButton v-if="course.progress.step>0 && !formOpen && !pending" size="sm" variant="ghost" @click="course.back()">Назад</AppButton>
            <AppButton v-if="!cancelStep && !pending && (!formOpen || isRead)" size="sm" variant="ghost" @click="course.next(true)">Пропустить</AppButton>
            <AppButton v-if="missing && !formOpen" size="sm" variant="secondary" @click="course.recover()">К разделу</AppButton>
            <AppButton v-else-if="tooSmall || (missing && formOpen)" size="sm" variant="secondary" @click="course.pause()">Продолжить позже</AppButton>
            <AppButton v-else-if="isRead && !pending && !missing" size="sm" variant="primary" @click="course.next()">Далее</AppButton>
          </template>
        </footer>
      </article>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import MessageCircle from 'lucide-vue-next/dist/esm/icons/message-circle.js'
import ChartNoAxesColumn from 'lucide-vue-next/dist/esm/icons/chart-no-axes-column.js'
import UserRound from 'lucide-vue-next/dist/esm/icons/user-round.js'
import Users from 'lucide-vue-next/dist/esm/icons/users.js'
import { usePlatformCourseStore } from '~/stores/platformCourse.store'
import { courseActionVerified, placeCoachmark, type CoachRect, type CoachViewport } from '~/utils/livePlatformCourse'
import type { CourseLessonId } from '~/utils/platformCourse'

const course=usePlatformCourseStore()
const ui=useUIStore()
const card=ref<HTMLElement|null>(null)
const target=shallowRef<HTMLElement|null>(null)
const box=shallowRef<CoachRect|null>(null)
const missing=ref(false),alternative=ref(false),actionFailed=ref(false),formOpen=ref(false)
const viewport=shallowRef<CoachViewport>({width:0,height:0})
const cardHeight=ref(192)
const groups=computed(()=>[...new Set(course.steps.map(step=>step.group))])
const icons={board:LayoutGrid,tasks:CircleCheck,calendar:CalendarDays,timi:MessageCircle,analytics:ChartNoAxesColumn,sharing:Users,profile:UserRound}
const done=computed(()=>!course.welcome&&!course.step)
const completedCount=computed(()=>course.steps.filter(step=>course.progress.completed.includes(step.id)).length)
const skippedCount=computed(()=>course.steps.filter(step=>course.progress.skipped.includes(step.id)).length)
const currentIcon=computed(()=>done.value?CircleCheck:icons[course.step?.group??'board'])
const stepNumber=computed(()=>Math.min(course.steps.length,course.welcome?0:course.progress.step+1))
const isRead=computed(()=>alternative.value||course.step?.mode==='read')
const cancelStep=computed(()=>!!course.step?.id.endsWith('-cancel'))
const cardWidth=computed(()=>Math.min(308,Math.max(0,viewport.value.width-24-(viewport.value.safe?.left??0)-(viewport.value.safe?.right??0))))
const placement=computed(()=>box.value&&!missing.value?placeCoachmark(box.value,viewport.value,cardWidth.value,cardHeight.value):null)
const tooSmall=computed(()=>!!box.value&&!placement.value&&!missing.value)
const title=computed(()=>course.welcome?'Попробуйте COF':done.value?(skippedCount.value?'Обучение завершено частично':'Вы освоили основы'):missing.value?'Элемент недоступен':tooSmall.value?'Мало места':course.step?.title)
const description=computed(()=>course.welcome?'Нажимайте выделенные кнопки. Бесплатно, без изменения данных.':done.value?'Пройдено '+completedCount.value+' из '+course.steps.length+' шагов. Пропущено: '+skippedCount.value+'.':tooSmall.value?'Закройте клавиатуру или увеличьте окно.':missing.value?(formOpen.value?'Закройте пример после паузы и продолжите обучение.':'Вернитесь к разделу или пропустите этот шаг.'):pending.value?'Проверяем результат действия…':!target.value?'Открываем раздел…':actionFailed.value?'Действие не завершилось. Повторите на выделенном элементе.':alternative.value?course.step?.alternativeText:course.step?.text)
function groupComplete(group:CourseLessonId){const rows=course.steps.filter(step=>step.group===group);return rows.length>0&&rows.every(step=>course.progress.completed.includes(step.id))}
const cardStyle=computed(()=>{
  const p=placement.value,v=viewport.value,safe=v.safe??{top:0,right:0,bottom:0,left:0}
  if(p)return {left:p.x+'px',top:p.y+'px',width:p.width+'px',maxHeight:p.maxHeight+'px'}
  return {left:((v.left??0)+safe.left+Math.max(0,(v.width-safe.left-safe.right-cardWidth.value)/2))+'px',top:((v.top??0)+safe.top+12)+'px',width:cardWidth.value+'px',maxHeight:Math.max(0,v.height-24-safe.top-safe.bottom)+'px'}
})
const dimensions=(left:number,top:number,width:number,height:number)=>({left:left+'px',top:top+'px',width:Math.max(0,width)+'px',height:Math.max(0,height)+'px'})
const holeStyle=computed(()=>box.value?dimensions(box.value.left,box.value.top,box.value.width,box.value.height):{})
const scrims=computed(()=>{
  const v=viewport.value,x=v.left??0,y=v.top??0,w=v.width,h=v.height,r=box.value
  if(!r||missing.value||tooSmall.value)return [dimensions(x,y,w,h)]
  return [dimensions(x,y,w,r.top-y),dimensions(x,r.bottom,w,y+h-r.bottom),dimensions(x,r.top,r.left-x,r.height),dimensions(r.right,r.top,x+w-r.right,r.height)]
})
type Pending={id:string;before:string;el:HTMLElement;deadline:number}
const pending=shallowRef<Pending|null>(null)
let wake:number|undefined,frame=0,stepStarted=0
let observer:MutationObserver|undefined,cardObserver:ResizeObserver|undefined,targetObserver:ResizeObserver|undefined
let opener:HTMLElement|null=null,focusPending=true,lastSelector='',safeProbe:HTMLElement|undefined
const isolated=new Set<HTMLElement>()
function restoreIsolation(){for(const el of isolated)el.inert=false;isolated.clear()}
function isolate(allowed:HTMLElement[]){
  restoreIsolation()
  if(!card.value)return
  function visit(parent:HTMLElement){for(const child of Array.from(parent.children)){
    if(!(child instanceof HTMLElement)||child.matches('script,style,link')||child.inert)continue
    if(allowed.includes(child))continue
    if(allowed.some(el=>child.contains(el)))visit(child)
    else{child.inert=true;isolated.add(child)}
  }}
  visit(document.body)
}
function visible(el:HTMLElement){
  if(!el.isConnected||!el.getClientRects().length)return false
  for(let n:HTMLElement|null=el;n;n=n.parentElement){
    if((n.inert&&!isolated.has(n))||n.getAttribute('aria-hidden')==='true')return false
    const style=getComputedStyle(n)
    if(style.visibility==='hidden'||style.display==='none'||Number(style.opacity)===0)return false
  }
  return true
}
function find(selector:string|undefined,allowDisabled=false){
  if(!selector)return null
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(el=>visible(el)&&(allowDisabled||!el.matches(':disabled,[aria-disabled="true"]')))??null
}
function setTarget(next:HTMLElement|null){
  if(target.value===next)return
  if(target.value)targetObserver?.unobserve(target.value)
  target.value=next;focusPending=true
  if(next){targetObserver?.observe(next);const r=next.getBoundingClientRect(),v=viewport.value,x=v.left??0,y=v.top??0
    if(r.bottom<y+12||r.top>y+v.height-12||r.right<x+12||r.left>x+v.width-12)next.scrollIntoView({block:'nearest',inline:'nearest'})}
}
function viewportNow():CoachViewport{
  const vv=window.visualViewport,style=safeProbe?getComputedStyle(safeProbe):null
  return {width:vv?.width??window.innerWidth,height:vv?.height??window.innerHeight,left:vv?.offsetLeft??0,top:vv?.offsetTop??0,safe:{top:parseFloat(style?.paddingTop??'0')||0,right:parseFloat(style?.paddingRight??'0')||0,bottom:parseFloat(style?.paddingBottom??'0')||0,left:parseFloat(style?.paddingLeft??'0')||0}}
}
const calendarTitle=()=>find('.calendar__month',true)?.textContent?.trim()??''
function actionVerified(p:Pending){
  return courseActionVerified(p.id,{
    activeNav:ui.activeNav,
    formOpen:!!find('[data-tour="course-task-cancel"]'),
    branchFormOpen:!!find('#branch-name',true),
    targetVisible:visible(p.el),
    calendarBefore:p.before,calendarNow:calendarTitle(),
    selected:p.el.getAttribute('aria-checked')==='true',
    profileExpanded:p.el.getAttribute('aria-expanded')==='true',
    profileActionVisible:!!find('[data-tour="profile-account"]'),
    timiVisible:!!find('.timi-panel__input',true)||!!find('.timi-panel__limit',true),
    notificationsOpen:!!find('.notification-panel',true),
  })
}
function later(ms:number){window.clearTimeout(wake);wake=window.setTimeout(schedule,Math.max(20,ms))}
function refresh(){
  if(!course.isOpen)return
  if(course.syncViewport()&&formOpen.value){course.pause();return}
  window.clearTimeout(wake)
  const v=viewportNow(),x=v.left??0,y=v.top??0
  if(JSON.stringify(v)!==JSON.stringify(viewport.value)){viewport.value=v;focusPending=true}
  const id=course.welcome?'welcome':done.value?'done':course.step?.id||''
  if(id!==lastSelector){lastSelector=id;stepStarted=performance.now();missing.value=false;alternative.value=false;pending.value=null;actionFailed.value=false;focusPending=true;restoreIsolation()}
  const p=pending.value
  if(p){if(actionVerified(p)){pending.value=null;course.next();schedule();return}
    if(performance.now()>=p.deadline){pending.value=null;actionFailed.value=true;focusPending=true}else later(Math.min(100,p.deadline-performance.now()))}
  let found=course.welcome?find('[data-tour="nav-board"]'):done.value?find('[data-tour="header-profile"]',true):find(course.step?.target,isRead.value)
  // A selector may match a control hidden behind another panel. Reject covered targets.
  if(found&&!course.welcome&&!done.value&&!isRead.value&&!pending.value){
    const r=found.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2
    if(cx>=x&&cx<=x+v.width&&cy>=y&&cy<=y+v.height){
      const top=document.elementsFromPoint(cx,cy).find(el=>!el.closest('.platform-coach'))
      if(top&&!found.contains(top)&&!top.contains(found))found=null
    }
  }
  let alt=false
  const elapsed=performance.now()-stepStarted
  if(!found&&!course.welcome&&!done.value&&elapsed>=900){found=find(course.step?.alternative,true);alt=!!found}
  alternative.value=alt
  const absent=!found&&elapsed>=1500
  if(missing.value!==absent)focusPending=true
  missing.value=absent
  formOpen.value=!!find('[data-tour="course-branch-cancel"],[data-tour="course-task-cancel"]',true)
  if(!found&&elapsed<1500&&!pending.value)later(elapsed<900?900-elapsed:1500-elapsed)
  setTarget(found)
  const old=box.value
  if(!found)box.value=null
  else{const r=found.getBoundingClientRect(),left=Math.max(x,r.left-4),top=Math.max(y,r.top-4),right=Math.min(x+v.width,r.right+4),bottom=Math.min(y+v.height,r.bottom+4)
    if(right<=left||bottom<=top){box.value=null;missing.value=true;focusPending=true}
    else if(!old||[left,top,right,bottom].some((n,i)=>Math.abs(n-[old.left,old.top,old.right,old.bottom][i]!)>.4))box.value={left,top,right,bottom,width:right-left,height:bottom-top}}
  if(card.value&&card.value.scrollHeight!==cardHeight.value)cardHeight.value=card.value.scrollHeight
  const actionable=!!found&&!course.welcome&&!done.value&&!missing.value&&!tooSmall.value
  if(focusPending&&card.value){focusPending=false;isolate([card.value,...(actionable&&found?[found]:[])])
    if(actionable&&!isRead.value&&found?.matches('button,[role="radio"]'))found.focus({preventScroll:true});else card.value.focus({preventScroll:true})}
}
function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)}
function onClick(event:MouseEvent){
  if(!course.isOpen||!(event.target instanceof Node))return
  if(card.value?.contains(event.target))return
  const el=target.value
  if(!el?.contains(event.target)||course.welcome||done.value||missing.value||tooSmall.value){event.preventDefault();event.stopImmediatePropagation();return}
  if(isRead.value){if(!el.matches('input,textarea,[contenteditable="true"]')){event.preventDefault();event.stopImmediatePropagation()}return}
  if(pending.value){event.preventDefault();event.stopImmediatePropagation();return}
  const id=course.step?.id
  if(!id)return
  actionFailed.value=false;pending.value={id,el,before:calendarTitle(),deadline:performance.now()+2200};schedule()
}
function onSubmit(event:SubmitEvent){if(course.isOpen){event.preventDefault();event.stopImmediatePropagation()}}
function onKeydown(event:KeyboardEvent){
  if(!course.isOpen||event.isComposing)return
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();course.pause();return}
  if(event.key==='Enter'&&isRead.value&&target.value?.contains(document.activeElement)){event.preventDefault();event.stopImmediatePropagation();return}
  if(event.key!=='Tab')return
  const el=target.value
  const allowed=el&&!course.welcome&&!done.value&&!missing.value&&!tooSmall.value&&el.matches('button,input,textarea,[role="radio"],[contenteditable="true"]')?[el]:[]
  const controls=[...allowed,...Array.from(card.value?.querySelectorAll<HTMLElement>('button:not(:disabled)')??[])]
  if(!controls.length)return
  const idx=controls.indexOf(document.activeElement as HTMLElement)
  event.preventDefault();event.stopImmediatePropagation();controls[idx<0?(event.shiftKey?controls.length-1:0):(idx+(event.shiftKey?-1:1)+controls.length)%controls.length]?.focus({preventScroll:true})
}
watch(()=>[course.welcome,course.progress.step,course.isOpen,ui.activeNav,tooSmall.value],()=>{focusPending=true;schedule()},{flush:'post'})
watch(card,(el,prev)=>{if(prev)cardObserver?.unobserve(prev);if(el){cardObserver?.observe(el);cardHeight.value=el.scrollHeight;focusPending=true;schedule()}})
onMounted(()=>{
  opener=document.activeElement instanceof HTMLElement?document.activeElement:null
  safeProbe=document.createElement('div');safeProbe.setAttribute('aria-hidden','true');safeProbe.style.cssText='position:fixed;pointer-events:none;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';document.body.append(safeProbe)
  observer=new MutationObserver(records=>{if(records.some(record=>!card.value?.contains(record.target)&&!((record.target as HTMLElement).closest?.('.platform-coach'))))schedule()})
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-expanded','aria-checked','aria-hidden','aria-current','disabled']})
  cardObserver=new ResizeObserver(()=>{if(card.value)cardHeight.value=card.value.scrollHeight;schedule()});targetObserver=new ResizeObserver(schedule)
  if(card.value)cardObserver.observe(card.value)
  document.addEventListener('click',onClick,true);document.addEventListener('submit',onSubmit,true);document.addEventListener('keydown',onKeydown,true)
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);window.addEventListener('transitionend',schedule,true)
  window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);refresh()
})
onBeforeUnmount(()=>{
  window.clearTimeout(wake);cancelAnimationFrame(frame);observer?.disconnect();cardObserver?.disconnect();targetObserver?.disconnect();restoreIsolation();safeProbe?.remove()
  document.removeEventListener('click',onClick,true);document.removeEventListener('submit',onSubmit,true);document.removeEventListener('keydown',onKeydown,true)
  window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);window.removeEventListener('transitionend',schedule,true);window.visualViewport?.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('scroll',schedule)
  if(opener?.isConnected&&visible(opener))opener.focus({preventScroll:true});else if(target.value?.isConnected&&visible(target.value))target.value.focus({preventScroll:true})
})
</script>

<style scoped lang="scss">
.platform-coach { position: fixed; inset: 0; z-index: var(--z-tooltip); pointer-events: none; }
.platform-coach__scrim {
  position: fixed;
  pointer-events: auto;
  background: color-mix(in srgb, var(--color-bg) 18%, transparent);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
  @media (prefers-reduced-transparency: reduce) { background: color-mix(in srgb,var(--color-bg) 55%,transparent); -webkit-backdrop-filter:none; backdrop-filter:none; }
}
.platform-coach__spot {
  position: fixed;
  border: 2px solid var(--color-accent);
  border-radius: var(--radius-lg);
  pointer-events: none;

}
.platform-coach__card {
  position: fixed;
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  box-sizing: border-box;
  overflow: auto;
  scrollbar-width: none;
  color: var(--color-text-primary);
  background: var(--color-surface-1);
  border: var(--ui-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  pointer-events: auto;
  overscroll-behavior: contain;
  &:focus-visible { @include focus-ring(var(--focus-ring-shadow), null); }
}
.platform-coach__head { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
.platform-coach__icon { display: grid; flex: 0 0 var(--space-9); block-size: var(--space-9); place-items: center; background: var(--color-accent); color: var(--color-accent-ink); border-radius: var(--radius-sm); }
.platform-coach__heading { min-width: 0; flex: 1; }
.platform-coach__heading h2 { margin:0; font-size:var(--text-md); line-height:var(--leading-tight); font-weight:var(--weight-semibold); overflow-wrap:break-word; }
.platform-coach__close { flex-shrink: 0; }
.platform-coach__progress { display: flex; align-items: center; gap: var(--space-1); }
.platform-coach__dot { display: grid; flex: 0 1 var(--space-4); block-size: var(--space-4); min-inline-size:var(--space-3); place-items: center; border: 2px solid color-mix(in srgb,var(--color-text-secondary) 38%, transparent); border-radius: 50%; }
.platform-coach__dot.is-done { border-color: var(--color-accent); background: var(--color-accent); color: var(--color-accent-ink); }
.platform-coach__dot.is-current { border-color: var(--color-accent); }
.platform-coach__dot.is-current span { inline-size: var(--space-2); block-size: var(--space-2); background: var(--color-accent); border-radius: 50%; }
.platform-coach__line { height: var(--space-1); flex: 1; min-inline-size: 0; border-radius: var(--radius-full); background: color-mix(in srgb,var(--color-text-secondary) 30%,transparent); }
.platform-coach__line.is-done { background: var(--color-accent); }
.platform-coach__note { display: flex; align-items: end; gap: var(--space-2); font-size: var(--text-sm); color: var(--color-text-secondary); }
.platform-coach__note p { flex: 1; margin: 0; line-height: var(--leading-normal); min-width:0; overflow-wrap:break-word; }
.platform-coach__note > span { flex-shrink: 0; font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
.platform-coach__actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap:wrap; gap: var(--space-2); }

</style>
