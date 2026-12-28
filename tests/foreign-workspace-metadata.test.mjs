import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

test('foreign metadata cleanup happens only after verified conflict recovery and backup', async () => {
  const source = await readFile(new URL('../app.vue', import.meta.url), 'utf8')
  const recovery = source.slice(source.indexOf('async function recoverPersonalSyncConflict()'), source.indexOf('function rememberCloudBaseline('))
  const cleanup = recovery.indexOf('emptyWorkspaceStores({ keepInbox: true, foreignWorkspace: foreign })')
  assert.ok(cleanup > recovery.indexOf('journal.quarantine(previousOwner!'))
  assert.ok(cleanup > recovery.indexOf('await authStore.verifySessionIdentity(owner)'))
  assert.ok(cleanup < recovery.indexOf('applyCloudWorkspace(data.state, owner)'))
  assert.equal((source.match(/foreignWorkspace: foreign/g) || []).length, 1)
})
