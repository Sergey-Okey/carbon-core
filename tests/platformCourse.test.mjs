import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { shouldOfferPlatformCourse } from '../utils/platformCourse.ts'
import { liveCourseSteps, placeCoachmark, recoverCourseStep, skipCourseSteps, courseActionVerified } from '../utils/livePlatformCourse.ts'

const now=Date.parse('2026-12-25T18:00:00Z')
test('auto offer is restricted to freshly created, empty, identified accounts',()=>{
  assert.equal(shouldOfferPlatformCourse(new Date(now-60_000).toISOString(),now,true),true)
  for(const date of [null,undefined,'bad',new Date(now+1000).toISOString(),new Date(now-48*3600_000).toISOString()])assert.equal(shouldOfferPlatformCourse(date,now,true),false)
  assert.equal(shouldOfferPlatformCourse(new Date(now-60_000).toISOString(),now,false),false)
})
test('real controls cover seven groups and mobile never targets unavailable board editing',()=>{
  const desktop=liveCourseSteps(false),mobile=liveCourseSteps(true)
  for(const steps of [desktop,mobile]){
    assert.equal(new Set(steps.map(s=>s.id)).size,steps.length)
    assert.equal(new Set(steps.map(s=>s.group)).size,7)
    assert.ok(steps.every(s=>s.target&&['click','read'].includes(s.mode)))
    assert.ok(steps.every(s=>!/(delete|logout|submit|checkout|task-save|branch-save)/.test(s.target)))
  }
  assert.ok(desktop.some(s=>s.id==='branch'))
  assert.ok(mobile.every(s=>!s.desktop))
  assert.ok(mobile.some(s=>s.id==='timi-mobile'))
  assert.ok(desktop.some(s=>s.id==='timi-open'&&s.target==='[data-tour="board-timi"]'))
  assert.ok([...desktop,...mobile].every(s=>s.id!=='timi-menu'&&!s.target.includes('header-timi')))
})
test('coachmark stays outside target on desktop edges and mobile lower controls',()=>{
  const cases=[
    [{left:10,top:330,right:54,bottom:374,width:44,height:44},{width:1440,height:900}],
    [{left:1350,top:10,right:1394,bottom:54,width:44,height:44},{width:1440,height:900}],
    [{left:172,top:780,right:216,bottom:824,width:44,height:44},{width:390,height:844}],
    [{left:20,top:15,right:64,bottom:59,width:44,height:44},{width:390,height:844}],
  ]
  for(const [rect,view] of cases){
    const p=placeCoachmark(rect,view,308,186)
    assert.ok(p)
    assert.ok(p.x>=12&&p.y>=12&&p.x+308<=view.width-12&&p.y+p.maxHeight<=view.height-12)
    assert.ok(p.x+308<=rect.left||p.x>=rect.right||p.y+p.maxHeight<=rect.top||p.y>=rect.bottom)
  }
})
test('recovery returns to a real prerequisite control, including mobile Timi',()=>{
  for(const mobile of [false,true]){
    const steps=liveCourseSteps(mobile)
    const input=steps.findIndex(s=>s.id==='timi-input')
    assert.equal(steps[recoverCourseStep(steps,input)].id,mobile?'timi-mobile':'timi-board')
    const form=steps.findIndex(s=>s.id==='task-name')
    assert.equal(steps[recoverCourseStep(steps,form)].id,'task-add')
  }
})
test('course does not simulate controls, send AI, unlock subscriptions, or submit forms',()=>{
  const source=(file)=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
  const course=source('components/guided/PlatformCourse.vue'),store=source('stores/platformCourse.store.ts'),app=source('pages/app.vue')
  assert.doesNotMatch(course+store,/\$fetch\(|useTimi\(|useTasksStore\(|useBranchesStore\(|useSettingsStore\(|activateSubscription\(|startDemo\(|paymentUrl|AppModal|AppInput|\.click\(\)/)
  assert.match(course,/backdrop-filter: blur\(3px\)/)
  assert.doesNotMatch(course,/groupLabel|platform-coach__heading small/)
  assert.match(course,/<AppButton type="button" variant="ghost" size="sm" icon-only class="platform-coach__close"/)
  assert.match(course,/addEventListener\('click',onClick,true\)/)
  assert.match(store,/cof-platform-course:v2:'\+owner.value/)
  assert.match(app,/platformCourse.offer\(auth.currentUser\?\.createdAt, emptyWorkspace\)/)
  assert.match(source('components/settings/SettingsPanel.vue'),/platform-course-entry/)
})

test('tiny visual viewport explicitly refuses overlapping placement and skip moves past dependent forms',()=>{
  assert.equal(placeCoachmark({left:18,top:24,right:372,bottom:280,width:354,height:256},{width:390,height:320},308,192),null)
  const p=placeCoachmark({left:250,top:350,right:294,bottom:394,width:44,height:44},{width:390,height:420,left:30,top:100,safe:{top:15,left:5,right:5,bottom:10}},308,180)
  assert.ok(p)
  assert.ok(p.x>=47&&p.y>=127&&p.x+p.width<=403&&p.y+p.maxHeight<=498)
  const rows=liveCourseSteps(false)
  const first=rows.findIndex(step=>step.id==='branch')
  assert.equal(rows[skipCourseSteps(rows,first)].id,'stage')
  const profile=rows.findIndex(step=>step.id==='profile')
  assert.equal(skipCourseSteps(rows,profile),rows.length)
  assert.ok(rows.some(x=>x.target.includes('profile-settings')))
  assert.ok(rows.every(x=>!x.target.includes('nav-settings')))
})

test('a click alone cannot complete a course step; observable outcome must match',()=>{
  const base={activeNav:'board',formOpen:false,branchFormOpen:false,targetVisible:true,calendarBefore:'Декабрь',calendarNow:'Декабрь',selected:false,profileExpanded:false,profileActionVisible:false,timiVisible:false,notificationsOpen:false}
  for(const id of ['branch','task-add','habit-add','task-cancel','calendar-next','analytics-period','timi-open','profile','settings','notifications'])assert.equal(courseActionVerified(id,base),false,id)
  assert.equal(courseActionVerified('profile',{...base,profileExpanded:true}),false)
  assert.equal(courseActionVerified('profile',{...base,profileExpanded:true,profileActionVisible:true}),true)
  assert.equal(courseActionVerified('task-add',{...base,formOpen:true}),true)
  assert.equal(courseActionVerified('task-cancel',{...base,targetVisible:false}),true)
  assert.equal(courseActionVerified('calendar-next',{...base,calendarNow:'Январь'}),true)
  assert.equal(courseActionVerified('settings',{...base,activeNav:'settings'}),true)
  assert.equal(courseActionVerified('notifications',{...base,notificationsOpen:true}),true)
  assert.equal(courseActionVerified('notifications-close',{...base,notificationsOpen:true}),false)
})
