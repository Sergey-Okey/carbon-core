import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

test('account deletion explains separately managed billing without changing deletion semantics', async () => {
  const source = await readFile(new URL('../components/settings/SettingsPanel.vue', import.meta.url), 'utf8')
  assert.match(source, /:hint="authStore\.isAuthenticated \? accountDeletionBillingWarning : undefined"/)
  assert.match(source, /to="\/terms#refund"[^>]*>Как отключить списания/)
  const start = source.indexOf('const accountDeletionBillingWarning')
  const end = source.indexOf('\nasync function exitDemoToRegister', start)
  assert.ok(start >= 0 && end > start)
  const { outputText } = ts.transpileModule(source.slice(start,end)+'\nexports.run=removeAccountProfile', {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  })
  const exports = {}, calls = []
  let confirmed = false
  const authStore = { isAuthenticated:true, currentUser:{id:'fixture'}, deleteAccount: async id=>{calls.push(['delete',id]);return {success:true}} }
  runInNewContext(outputText, { exports, authStore, profileActionBusy:{value:false},
    confirm:async text=>{calls.push(['confirm',text]);return confirmed},success:x=>calls.push(['success',x]),
    notifyError:x=>calls.push(['error',x]),navigateTo:async path=>calls.push(['route',path]),
    userStore:{resetProfile(){calls.push(['reset'])}},
  })
  await exports.run()
  assert.equal(calls.length,1)
  assert.match(calls[0][1],/Удаление аккаунта не отменяет автопродление Robokassa/)
  confirmed=true;calls.length=0
  await exports.run()
  assert.deepEqual(calls.map(x=>x[0]),['confirm','delete','success','route'])
  assert.equal(calls[1][1],'fixture')
  authStore.isAuthenticated=false;calls.length=0
  await exports.run()
  assert.equal(calls[0][1],'Очистить локальный профиль?')
  assert.deepEqual(calls.map(x=>x[0]),['confirm','reset','success'])
})
