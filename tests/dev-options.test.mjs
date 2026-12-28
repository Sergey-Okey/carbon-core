import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolveDevOptions } from '../scripts/dev-options.mjs'

test('dev launcher defaults to local-only and supports an explicit alternate loopback', () => {
  assert.deepEqual(resolveDevOptions([]),{port:'3000',host:'127.0.0.1',forceClean:false})
  assert.deepEqual(resolveDevOptions(['3456','--host','::1','--clean']),{port:'3456',host:'::1',forceClean:true})
  assert.equal(resolveDevOptions(['3005'],{COF_CLEAN:'1'}).forceClean,true)
  for(const args of [['0'],['65536'],['abc'],['3000','4000'],['--host','0.0.0.0'],['--host'],['--host','127.0.0.1','--host','localhost']]) assert.throws(()=>resolveDevOptions(args))
})
test('dev launcher never unlinks process-shared temporary socket paths',()=>{
  const source=readFileSync(new URL('../scripts/dev-safe.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(source,/rmSync\(|unlinkSync\(|nuxt-vite-node.sock|os.tmpdir/)
  assert.match(source,/resolveDevOptions\(process.argv.slice\(2\), process.env\)/)
  assert.match(source,/if \(forceClean\) \{[\s\S]*?await runNuxtCleanup\(\)/)
})
