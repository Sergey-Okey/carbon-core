import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import { effectScope, nextTick, ref, watch } from 'vue'
const source = readFileSync(new URL('../composables/useCalendarHolidays.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));await nextTick()}
const response = year => ({ countries:['RU'], holidays:[{ month:0,day:1,title:String(year) }] })
function fixture(){
 const year=ref(2026), preview=ref(false), requests=[], mounts=[], exports={}
 const scope=effectScope()
 const get=(url,{query})=>new Promise(resolve=>requests.push({query,resolve}))
 runInNewContext(outputText, {exports,$fetch:get,localStorage:{getItem:()=>null,setItem(){}},navigator:{languages:['ru-RU'],language:'ru-RU'},require:id=>id==='vue'?{ref,watch,onMounted:fn=>mounts.push(fn)}:{resolveHolidayCountry:()=> 'RU'}})
 const state=scope.run(()=>exports.useCalendarHolidays(year,preview))
 mounts.forEach(fn=>fn())
 return {year,preview,requests,state,close:()=>scope.stop()}
}
test('changing year during the first country holiday load invalidates its old result',async()=>{
 const f=fixture();try {
  assert.equal(f.requests.length,1)
  f.year.value=2027; await settle()
  assert.equal(f.requests.length,2)
  assert.equal(f.requests[1].query.year,2027)
  f.requests[0].resolve(response(2026));await settle()
  assert.equal(f.requests.length,2)
  f.requests[1].resolve(response(2027));await settle()
  assert.equal(f.requests[2].query.year,2027)
  f.requests[2].resolve(response(2027));await settle()
  assert.equal(f.state.holidays.value[0].title,'2027')
 }finally{f.close()}
})
test('changing year and preview during initial selected-country loading renders only latest years',async()=>{
 const f=fixture();try {
  f.requests[0].resolve(response(2026));await settle()
  assert.equal(f.requests[1].query.year,2026)
  f.year.value=2027;f.preview.value=true;await settle()
  assert.equal(f.requests.length,4)
  assert.equal(f.requests[2].query.year,2027);assert.equal(f.requests[3].query.year,2028)
  f.requests[2].resolve(response(2027));f.requests[3].resolve(response(2028));await settle()
  assert.equal(f.state.holidays.value[0].title,'2027');assert.equal(f.state.nextYearHolidays.value[0].title,'2028')
  f.requests[1].resolve(response(2026));await settle()
  assert.equal(f.state.holidays.value[0].title,'2027');assert.equal(f.state.loading.value,false)
 }finally{f.close()}
})
