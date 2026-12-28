import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcileCourseProgress, liveCourseSteps } from '../utils/livePlatformCourse.ts'
import { readFile } from 'node:fs/promises'

test('changing track keeps shared and previous-mode progress instead of restarting', () => {
  const old = {status:'started',step:7,completed:['board','branch','tasks'],skipped:['branch-name'],mobile:false}
  const mobile = reconcileCourseProgress(old,true)
  assert.equal(mobile.status,'started')
  assert.equal(liveCourseSteps(true)[mobile.step].id,'mobile-board')
  assert.ok(mobile.completed.includes('tasks'))
  assert.ok(mobile.completed.includes('branch'))
  assert.ok(mobile.skipped.includes('branch-name'))
  const back = reconcileCourseProgress(mobile,false)
  assert.equal(liveCourseSteps(false)[back.step].id,'branch-cancel')
})

test('same mode resume preserves explicit step and terminal course remains terminal in another mode', () => {
  const old = {status:'started',step:5,completed:['board'],skipped:[],mobile:false}
  assert.equal(reconcileCourseProgress(old,false).step,5)
  const completed = liveCourseSteps(true).map(step=>step.id)
  const desktop = reconcileCourseProgress({status:'finished',step:completed.length,completed,skipped:[],mobile:true},false)
  assert.equal(desktop.status,'finished')
  assert.equal(desktop.step,liveCourseSteps(false).length)
  assert.deepEqual(new Set(desktop.completed),new Set(completed))
})

test('a skipped course is not reoffered on another viewport', () => {
  assert.equal(reconcileCourseProgress({status:'skipped',step:1,mobile:false},true).status,'skipped')
})

test('both course consumers use shared physical viewport and paused legacy course ignores actions',async()=>{
  const root = new URL('../',import.meta.url)
  const platform=await readFile(new URL('stores/platformCourse.store.ts',root),'utf8')
  const legacy=await readFile(new URL('stores/guidedTour.store.ts',root),'utf8')
  assert.match(platform,/isMobileViewportNow\(\)/)
  assert.match(legacy,/MOBILE_VIEWPORT_MEDIA/)
  assert.match(legacy,/if \(!isActive.value \|\| !hasStarted.value \|\| isCompleted.value\) return/)
})

test('legacy desktop progress migrates the removed profile-menu step exactly once', () => {
  const desktop=liveCourseSteps(false)
  const open=desktop.findIndex(step=>step.id==='timi-open')
  const base={status:'started',completed:['timi-board','timi-menu'],skipped:[],mobile:false}
  for(const oldStep of [open,open+1]){
    const migrated=reconcileCourseProgress({...base,step:oldStep},false)
    assert.equal(desktop[migrated.step].id,'timi-open')
    assert.ok(!migrated.completed.includes('timi-menu'))
    assert.equal(reconcileCourseProgress(migrated,false).step,migrated.step)
  }
  const input=reconcileCourseProgress({...base,step:open+2,completed:[...base.completed,'timi-open']},false)
  assert.equal(desktop[input.step].id,'timi-input')
  assert.equal(reconcileCourseProgress(input,false).step,input.step)
})
