import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { landingShowcaseTicks } from '../utils/landingShowcaseDates.ts'

test('landing showcase is deterministic across calendar boundaries and preserves axis positions', () => {
  const ticks = landingShowcaseTicks('2027-01-03', 5)
  assert.deepEqual(ticks, [
    { label: '30 дек.', left: '10%' },
    { label: '01 янв.', left: '50%' },
    { label: '03 янв.', left: '90%' },
  ])
  assert.equal(landingShowcaseTicks('2028-03-01', 2)[0].label,'29 февр.')
  assert.deepEqual(landingShowcaseTicks('2027-02-29', 5), [])
  assert.deepEqual(landingShowcaseTicks('2027-01-03', 0), [])
})

test('same serialized prerender anchor gives the same labels in different browser timezones', () => {
  const moduleUrl = new URL('../utils/landingShowcaseDates.ts', import.meta.url).href
  const run = tz => spawnSync(process.execPath, ['--experimental-strip-types','--input-type=module','-e',
    'import { landingShowcaseTicks } from '+JSON.stringify(moduleUrl)+'; console.log(JSON.stringify(landingShowcaseTicks("2027-01-03", 5)))'],
    { env: {...process.env,TZ:tz}, encoding:'utf8' })
  const a=run('Pacific/Kiritimati'),b=run('America/Los_Angeles')
  assert.equal(a.status,0,a.stderr)
  assert.equal(b.status,0,b.stderr)
  assert.equal(a.stdout,b.stdout)
})

test('hydration uses Nuxt serialized state and local date refresh only after mount', () => {
  const page=readFileSync(new URL('../pages/index.vue',import.meta.url),'utf8')
  assert.match(page,/const showcaseDate = useState\('landing-showcase-date', \(\) => getLocalDateKey\(new Date\(\)\)\)/)
  assert.match(page,/const showcaseXTicks = computed\(\(\) => landingShowcaseTicks\(showcaseDate.value, showcaseDays.length\)\)/)
  assert.match(page,/const year = computed\(\(\) => Number\(showcaseDate.value.slice\(0, 4\)\)\)/)
  assert.match(page,/onMounted\(\(\) => \{[\s\S]{0,150}showcaseDate.value = getLocalDateKey\(new Date\(\)\)/)
})
