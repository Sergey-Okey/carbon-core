import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
const source = readFileSync(new URL('../server/utils/notificationsStorage.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
test('rule firing persists the captured occurrence and never moves a newer evaluation backwards', async () => {
 const calls=[]; const exports={}
 const sql=async(strings,...args)=>{calls.push({sql:strings.join('?'),args});return [{id:'synthetic-rule'}]}
 runInNewContext(outputText,{exports,Date,require:id=>id==='./database'?{getDatabase:()=>sql}:{}})
 const scheduledAt=new Date('2026-12-28T23:59:59Z')
 assert.equal(await exports.markRuleFired('synthetic-rule',scheduledAt),true)
 assert.equal(calls.length,1)
 assert.match(calls[0].sql,/SET last_fired_at = GREATEST\(COALESCE\(last_fired_at, \?::timestamptz\), \?::timestamptz\)/)
 assert.deepEqual(calls[0].args,[scheduledAt,scheduledAt,'synthetic-rule'])
 assert.equal(await exports.markRuleFired('synthetic-rule',new Date(NaN)),false)
 assert.equal(calls.length,1)
})
