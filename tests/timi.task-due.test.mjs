import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { isTimiTaskOverdue: overdue, timiLocalMinute } = await jiti.import('../utils/timiTaskDue.ts')
test('Timi overdue counts use the same local-minute deadline on all views', () => {
  const now = '2026-12-28T10:00:00'
  for (const [d,t,n,e] of [
    ['2026-12-28','09:59',now,true], ['2026-12-28','10:00',now,false],
    ['2026-12-28','10:01',now,false], ['2026-12-28',undefined,now,false],
    ['2026-12-27',undefined,now,true], ['2026-12-29','09:00',now,false],
    ['2026-02-31','08:00',now,false], ['2026-12-28','25:00',now,false],
    [undefined,'09:00',now,false], ['2026-12-28','09:00','2026-12-28',false],
    ['2026-12-27',null,'2026-12-28',true], ['2026-12-27','09:00','bad',false],
    ['2026-12-27','09:00','2026-12-28T99:00',false], ['2026-12-27','09:00','2026-12-28T10:00:00Z',false],
  ]) assert.equal(overdue(d,t,n),e,JSON.stringify([d,t,n]))
  assert.equal(timiLocalMinute(new Date(2026,11,28,10,5)), '2026-12-28T10:05')
})
