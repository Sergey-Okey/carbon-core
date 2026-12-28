import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { shouldOfferPlatformCourse } from '~/utils/platformCourse'
import { liveCourseSteps, recoverCourseStep, skipCourseSteps, reconcileCourseProgress, type PlatformCourseProgress as Progress } from '~/utils/livePlatformCourse'
import { isMobileViewportNow } from '~/utils/mobileViewport'

function fresh(mobile:boolean):Progress{return reconcileCourseProgress(null,mobile)}
export const usePlatformCourseStore=defineStore('platform-course',()=>{
  const owner=ref(''), progress=ref<Progress>(fresh(false)), isOpen=ref(false), welcome=ref(false)
  const steps=computed(()=>liveCourseSteps(progress.value.mobile))
  const step=computed(()=>steps.value[progress.value.step])
  const settingsLabel=computed(()=>progress.value.status==='started'?'Продолжить обучение':progress.value.status==='finished'?'Повторить обучение':'Начать обучение')
  const mobileNow=()=>import.meta.client&&isMobileViewportNow()
  function bindOwner(id:string){
    if(owner.value===id)return
    isOpen.value=false;welcome.value=false;owner.value=id
    let saved:Partial<Progress>|null=null
    if(import.meta.client&&id)try{saved=JSON.parse(localStorage.getItem('cof-platform-course:v2:'+id)||'null')}catch{ /* local storage unavailable */ }
    progress.value=reconcileCourseProgress(saved,mobileNow())
  }
  function offer(createdAt:unknown,emptyWorkspace:boolean){
    if(!owner.value||progress.value.status!=='new'||!shouldOfferPlatformCourse(createdAt,Date.now(),emptyWorkspace))return
    welcome.value=true;isOpen.value=true
  }
  function open(){
    if(!owner.value)return
    syncViewport()
    if(progress.value.status==='finished'||progress.value.status==='skipped') progress.value=fresh(mobileNow())
    welcome.value=progress.value.status==='new';isOpen.value=true
  }
  function syncViewport(){
    const mobile=mobileNow()
    if(progress.value.mobile===mobile||isOpen.value&&progress.value.status==='finished')return false
    progress.value=reconcileCourseProgress(progress.value,mobile)
    return true
  }
  function start(){if(!owner.value)return;progress.value.status='started';welcome.value=false;isOpen.value=true}
  function pause(){isOpen.value=false;welcome.value=false;if(progress.value.status==='new')progress.value.status='started'}
  function skipCourse(){progress.value.status='skipped';isOpen.value=false;welcome.value=false}
  function next(skip=false){
    const current=step.value
    if(!isOpen.value||welcome.value||!current)return
    const end=skip?skipCourseSteps(steps.value,progress.value.step):progress.value.step+1
    for(const row of steps.value.slice(progress.value.step,end)){
      progress.value.completed=progress.value.completed.filter(id=>id!==row.id)
      progress.value.skipped=progress.value.skipped.filter(id=>id!==row.id)
      ;(skip?progress.value.skipped:progress.value.completed).push(row.id)
    }
    progress.value.step=end
    progress.value.status=progress.value.step===steps.value.length?'finished':'started'
  }
  function recover(){progress.value.step=recoverCourseStep(steps.value,progress.value.step);progress.value.status='started'}
  function back(){if(progress.value.step>0){progress.value.step--;progress.value.status='started'}}
  if(import.meta.client)watch(progress,(value)=>{
    if(!owner.value)return
    try{localStorage.setItem('cof-platform-course:v2:'+owner.value,JSON.stringify(value))}catch{ /* session-only fallback */ }
  },{deep:true,flush:'sync'})
  return {owner,progress,isOpen,welcome,steps,step,settingsLabel,bindOwner,offer,open,start,pause,skipCourse,next,recover,back,syncViewport}
})
