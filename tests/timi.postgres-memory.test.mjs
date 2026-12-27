import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createJiti } from 'jiti'
import { createError } from 'h3'
import { fileURLToPath } from 'node:url'

const url = process.env.COF_TEST_POSTGRES_URL
test('isolated PostgreSQL: memory survives pool restart, conflict, forget, cross-account chat and replay', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must have dedicated test name')
  let databaseUrl = url
  globalThis.useRuntimeConfig = () => ({ databaseUrl })
  globalThis.createError = createError
  const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
  const storage = await jiti.import('../server/utils/aiMemory.ts')
  const memory = await jiti.import('../server/utils/timiLongTermMemory.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const schema = await jiti.import('../server/utils/schemaOnce.ts')
  const { readRelevantMemory } = await jiti.import('../server/utils/timiContext.ts')
  const a = 'test-' + randomUUID(), b = 'test-' + randomUUID(), chat = randomUUID()
  const sharedBoard = randomUUID()
  const guardOwner = 'test-' + randomUUID()
  let guardReady = false
  let authorityReady = false
  let aiSchemaReady = false
  let ownersReady = false
  try {
    // Bootstrap the old released schema if the dedicated test database is new;
    // ensureAiSchema must migrate it without losing a pending proposal.
    const migrationSql = db.getDatabase()
    await migrationSql`CREATE TABLE IF NOT EXISTS cof_ai_pending_actions (
      user_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, scope TEXT NOT NULL,
      actions JSONB NOT NULL, summary TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL
    )`
    await migrationSql`INSERT INTO cof_ai_pending_actions(user_id,chat_id,scope,actions,summary,expires_at)
      VALUES (${a},${chat},'legacy-scope','[]'::jsonb,'legacy fixture',NOW() + INTERVAL '5 minutes')`
    await storage.ensureAiSchema()
    aiSchemaReady = true
    const keys = await migrationSql`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid='cof_ai_pending_actions'::regclass AND contype='p'`
    assert.deepEqual(keys.map(row=>row.definition), ['PRIMARY KEY (user_id, chat_id)'])
    const legacy = await migrationSql`SELECT summary FROM cof_ai_pending_actions WHERE user_id=${a} AND chat_id=${chat}`
    assert.equal(legacy[0]?.summary, 'legacy fixture')
    const life = await migrationSql`SELECT to_regclass('cof_ai_life_consent') IS NOT NULL AS available`
    assert.equal(life[0]?.available,true)
    await migrationSql`DELETE FROM cof_ai_pending_actions WHERE user_id=${a} AND chat_id=${chat}`

    const { getAccountById: bootstrapAccount } = await jiti.import('../server/utils/authStorage.ts')
    await assert.rejects(bootstrapAccount(a), error => error.statusCode === 404)
    await migrationSql`INSERT INTO cof_users(id,email,name,provider) VALUES (${a},${a+'@example.invalid'},'Memory A','local'),(${b},${b+'@example.invalid'},'Memory B','local')`
    ownersReady = true
    assert.equal(await memory.saveTimiUserFact(a, 'name', 'Алексей', 'automatic'), true)
    assert.equal(await memory.saveTimiUserFact(a, 'name', 'Дмитрий', 'automatic'), false)
    assert.equal(await memory.saveTimiUserFact(a, 'name', 'Дмитрий', 'explicit'), true)
    assert.equal(await memory.saveTimiUserFact(b, 'name', 'Мария', 'explicit'), true)
    await storage.saveGuideField(a, 'city', 'Москва', true)
    assert.equal((await storage.loadGuideProfile(a)).city, 'Москва')
    assert.equal(await storage.appendExchange(a, chat, 'Планирование путешествия', 'Готово', undefined, undefined, undefined, 'req-1'), true)
    assert.equal(await storage.appendExchange(a, chat, 'Планирование путешествия', 'Готово', undefined, undefined, undefined, 'req-1'), true)
    assert.equal(await storage.appendExchange(a, chat, 'Планирование путешествия', 'Другой ответ', undefined, undefined, undefined, 'req-1'), false)
    assert.equal(await storage.appendExchange(b, chat, 'Чужой чат', 'Нет'), false)
    assert.equal((await storage.loadMessages(a, chat)).length, 2)
    assert.equal((await storage.loadMessages(b, chat)).length, 0)
    assert.deepEqual(await readRelevantMemory(a, 'Планирование путешествия', []), ['Планирование путешествия'])
    db.resetDatabasePool(); schema.resetSchemaOnceCache()
    await storage.ensureAiSchema()
    assert.equal((await memory.loadTimiUserFacts(a)).find(f => f.field === 'name').value, 'Дмитрий')
    assert.equal((await memory.loadTimiUserFacts(b)).find(f => f.field === 'name').value, 'Мария')
    assert.ok((await storage.exportAiSnapshot(a)).facts.some(f => f.field === 'city'))
    assert.equal(await memory.forgetTimiUserFact(a, 'city'), true)
    assert.equal(await memory.saveTimiUserFact(a, 'city', 'Москва', 'automatic'), false)
    assert.equal((await storage.loadGuideProfile(a)).city, undefined)
    assert.ok(await memory.loadTimiMemoryPrivacyCutoff(a))
    assert.deepEqual(await readRelevantMemory(a, 'Планирование путешествия', []), [])
    // A turn formed before an explicit forget in another session must never
    // become fresh memory merely because its model response arrives later.
    const formerEpoch = await memory.loadTimiMemoryPrivacyCutoff(a)
    await memory.saveTimiUserFact(a, 'goal', 'Личный тестовый контекст', 'explicit')
    assert.equal(await memory.forgetTimiUserFact(a, 'goal'), true)
    assert.equal(await storage.appendExchange(a, chat, 'Контекст секретного путешествия', 'Старый ответ', undefined, undefined, undefined, 'late-memory', formerEpoch), false)
    assert.deepEqual(await readRelevantMemory(a, 'Контекст секретного путешествия', []), [])
    const currentEpoch = await memory.loadTimiMemoryPrivacyCutoff(a)
    assert.equal(await storage.appendExchange(a, chat, 'Новый нейтральный запрос', 'Новый ответ', undefined, undefined, undefined, 'new-memory', currentEpoch), true)
    assert.equal(await storage.appendExchange(a, chat, 'Новый нейтральный запрос', 'Новый ответ', undefined, undefined, undefined, 'new-memory', currentEpoch), true)
    // Model completion waits while an independently locked owner forgets a
    // field. The append must check the epoch after obtaining that same lock,
    // not use a stale statement snapshot from before the forget commits.
    let memoryUnlock, memoryOwnerLocked
    const memoryRelease = new Promise(resolve => { memoryUnlock = resolve })
    const memoryLocked = new Promise(resolve => { memoryOwnerLocked = resolve })
    const memoryForgone = db.withDatabaseTransaction(async tx => {
      await tx`SELECT id FROM cof_users WHERE id = ${a} FOR UPDATE`
      memoryOwnerLocked()
      await memoryRelease
      await tx`UPDATE cof_ai_user_facts SET value = '', forgotten_at = clock_timestamp() WHERE user_id = ${a} AND field = 'name'`
    })
    await memoryLocked
    let memoryCompleted = false, observedMemoryLock = false
    const lateMemory = storage.appendExchange(a, chat, 'Повтор забытых сведений', 'Старый ответ', undefined, undefined, undefined, 'locked-memory', currentEpoch).finally(() => { memoryCompleted = true })
    try {
      // Wait until PostgreSQL confirms the separately started append is
      // blocked on a lock, or until a faulty implementation returns.
      for (let attempt=0; attempt<100 && !memoryCompleted; attempt++) {
        const memoryWaits = await db.getDatabase()`SELECT count(*)::int AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%cof_users%' AND application_name = 'cof-board'`
        if (Number(memoryWaits[0]?.count)>0) { observedMemoryLock = true; break }
        await new Promise(resolve => setTimeout(resolve,10))
      }
      assert.equal(observedMemoryLock,true, 'PostgreSQL must report a waiting owner lock')
      assert.equal(memoryCompleted,false, 'append must wait for the owner lock')
    } finally { memoryUnlock(); await memoryForgone }
    assert.equal(await lateMemory,false)
    assert.deepEqual(await readRelevantMemory(a, 'Повтор забытых сведений', []), [])
    await storage.saveGuideField(b, 'time', 'вечером', true)
    assert.equal((await storage.loadGuideProfile(b)).time, 'вечером')
    const legacyEpoch = await memory.loadTimiMemoryPrivacyCutoff(b)
    await storage.forgetGuideField(b, 'time')
    assert.notEqual(await memory.loadTimiMemoryPrivacyCutoff(b), legacyEpoch)
    assert.equal(await storage.appendExchange(b, randomUUID(), 'Старый распорядок', 'Старый ответ', undefined, undefined, undefined, 'late-legacy', legacyEpoch), false)
    await storage.saveGuideField(b, 'time', 'утром', false)
    assert.equal((await storage.loadGuideProfile(b)).time, undefined)
    assert.ok(await memory.loadTimiMemoryPrivacyCutoff(b))
    await storage.saveGuideField(b, 'time', 'утром', true)
    assert.equal((await storage.loadGuideProfile(b)).time, 'утром')
    // Legacy guide values have a separate tombstone table. A concurrent
    // automatic inference must wait and re-read that tombstone after forget.
    await storage.saveGuideField(b, 'experience', 'Программирование', true)
    let guideUnlock, guideOwnerLocked
    const guideRelease = new Promise(resolve => { guideUnlock = resolve })
    const guideLocked = new Promise(resolve => { guideOwnerLocked = resolve })
    const guideForget = db.withDatabaseTransaction(async tx => {
      await tx`SELECT id FROM cof_users WHERE id = ${b} FOR UPDATE`
      guideOwnerLocked()
      await guideRelease
      await tx`DELETE FROM cof_ai_guide_profile WHERE user_id = ${b} AND field = 'experience'`
      await tx`INSERT INTO cof_ai_memory_privacy(user_id,field,forgotten_at) VALUES (${b},'experience',clock_timestamp())`
    })
    await guideLocked
    let autoCompleted = false, autoWaitObserved = false
    const staleGuide = storage.saveGuideField(b, 'experience', 'Программирование', false).finally(() => { autoCompleted = true })
    try {
      for (let attempt=0; attempt<100 && !autoCompleted; attempt++) {
        const waits = await db.getDatabase()`SELECT count(*)::int AS count FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%cof_users%' AND application_name = 'cof-board'`
        if (Number(waits[0]?.count)>0) { autoWaitObserved = true; break }
        await new Promise(resolve => setTimeout(resolve,10))
      }
      assert.equal(autoWaitObserved,true)
      assert.equal(autoCompleted,false)
    } finally { guideUnlock(); await guideForget }
    await staleGuide
    assert.equal((await storage.loadGuideProfile(b)).experience, undefined)
    const confirmation = await jiti.import('../server/utils/timiConfirm.ts')
    const snapshot = { accountOnly: true, tasks: [], habits: [], boards: [] }
    const prepared = confirmation.prepareConfirmation([{ kind: 'resetAnalytics', payload: {} }], snapshot)
    assert.ok(prepared)
    const chat2 = randomUUID()
    await confirmation.stageConfirmation(a, chat, prepared)
    await confirmation.stageConfirmation(a, chat2, prepared)
    assert.deepEqual((await confirmation.consumeConfirmation(b, chat, snapshot)).actions, [])
    const results = await Promise.all([
      confirmation.consumeConfirmation(a, chat, snapshot),
      confirmation.consumeConfirmation(a, chat, snapshot),
    ])
    assert.equal(results.filter(result => result.actions.length === 1).length, 1)
    assert.equal((await confirmation.consumeConfirmation(a, chat2, snapshot)).actions.length, 1)
    await confirmation.stageConfirmation(a, chat2, prepared)
    await confirmation.clearConfirmation(a, chat2)
    assert.deepEqual((await confirmation.consumeConfirmation(a, chat2, snapshot)).actions, [])
    const { readSyncStateStrict } = await jiti.import('../server/utils/syncStorage.ts')
    const { getAccountById } = await jiti.import('../server/utils/authStorage.ts')
    const { listSharedBoardsForUser } = await jiti.import('../server/utils/boardStorage.ts')
    const { verifyTimiActionsForAccount } = await jiti.import('../server/utils/timiAuthority.ts')
    // Bootstrap schemas using the synthetic account created above.
    assert.equal((await getAccountById(a)).id,a)
    await readSyncStateStrict(a)
    await listSharedBoardsForUser(a)
    authorityReady = true
    const sql = db.getDatabase()
    const privateBoard = randomUUID(), otherBoard = randomUUID()
    const persistedA = { branches: { boards: [{ id: privateBoard, name: 'Private A', revision: 3, branches: [] }] }, tasks: { tasks: [] } }
    const persistedB = { branches: { boards: [{ id: otherBoard, name: 'Private B', revision: 1, branches: [] }] }, tasks: { tasks: [] } }
    await sql`INSERT INTO cof_sync_state (user_id,payload) VALUES (${a},${JSON.stringify(persistedA)}::jsonb),(${b},${JSON.stringify(persistedB)}::jsonb)`
    assert.deepEqual(await readSyncStateStrict(a), persistedA)
    assert.deepEqual(await readSyncStateStrict(b), persistedB)
    const request = [{ kind: 'updateBoard', payload: { id: privateBoard, name: 'New name' } }]
    const client = { activeBoard: { id: privateBoard }, boards: [{ id: privateBoard, name: 'Private A', revision: 3, role: 'owner' }], tasks: [], habits: [] }
    assert.equal(await verifyTimiActionsForAccount(a,request,client),true)
    assert.equal(await verifyTimiActionsForAccount(b,request,client),false)
    assert.equal(await verifyTimiActionsForAccount(a,request,{...client,boards:[{...client.boards[0],revision:2}]}),false)
    await sql`INSERT INTO cof_shared_boards(id,owner_id,invite_code,name,revision) VALUES (${sharedBoard},${a},${sharedBoard},'Shared',4)`
    await sql`INSERT INTO cof_shared_board_members(board_id,user_id,role,invite_status) VALUES (${sharedBoard},${a},'owner','accepted'),(${sharedBoard},${b},'viewer','accepted')`
    const sharedRequest = [{ kind: 'updateBoard', payload: { id: sharedBoard, name: 'Shared rename' } }]
    const forgedClient = { ...client, activeBoard:{id:sharedBoard},boards:[{id:sharedBoard,name:'Shared',revision:4,shared:true,role:'owner'}] }
    assert.equal(await verifyTimiActionsForAccount(a,sharedRequest,forgedClient),true)
    assert.equal(await verifyTimiActionsForAccount(b,sharedRequest,forgedClient),false)
    await sql`UPDATE cof_shared_board_members SET role='editor' WHERE board_id=${sharedBoard} AND user_id=${b}`
    assert.equal(await verifyTimiActionsForAccount(b,sharedRequest,forgedClient),true)
    await sql`UPDATE cof_shared_board_members SET invite_status='pending' WHERE board_id=${sharedBoard} AND user_id=${b}`
    assert.equal(await verifyTimiActionsForAccount(b,sharedRequest,forgedClient),false)
    const { workspaceFingerprint, writeGuardedTimiSync } = await jiti.import('../server/utils/timiSyncGuard.ts')
    const { reserveTimiProposal, readTimiReceipt } = await jiti.import('../server/utils/timiActionReceipt.ts')
    const { inspectTimiActionsForAccount } = await jiti.import('../server/utils/timiAuthority.ts')
    await sql`INSERT INTO cof_users(id,email,name,provider) VALUES (${guardOwner},${guardOwner+'@example.invalid'},'Isolated CAS fixture','local')`
    guardReady=true
    const base={tasks:{tasks:[{id:'one',title:'Original',type:'TASK_DAY'}]}}
    const remote={tasks:{tasks:[{id:'one',title:'Concurrent',type:'TASK_DAY'}]}}
    const intended={tasks:{tasks:[{id:'one',title:'Intended',type:'TASK_DAY'}]}}
    const divergent={tasks:{tasks:[{id:'one',title:'Other packet',type:'TASK_DAY'}]}}
    await sql`INSERT INTO cof_sync_state(user_id,payload) VALUES (${guardOwner},${JSON.stringify(base)}::jsonb)`
    const proposal=[{kind:'updateTask',payload:{id:'one',newTitle:'Intended'}}]
    const originalSnapshot={accountOnly:true,tasks:base.tasks.tasks,habits:[],boards:[]}
    const authority=await inspectTimiActionsForAccount(guardOwner,proposal,originalSnapshot)
    assert.equal(authority.ok,true)
    assert.equal(authority.fingerprint,workspaceFingerprint(base))
    const raceRequest=randomUUID()
    assert.equal(await reserveTimiProposal(guardOwner,chat,raceRequest,proposal,originalSnapshot,authority.fingerprint),true)
    const race=await writeGuardedTimiSync(sql,guardOwner,raceRequest,workspaceFingerprint(base),base,JSON.stringify(intended),async()=>{
      await sql`UPDATE cof_sync_state SET payload=${JSON.stringify(remote)}::jsonb WHERE user_id=${guardOwner}`
      return {persisted:true}
    })
    assert.deepEqual(race,{persisted:false,reason:'timi-write-conflict'})
    assert.deepEqual(await readSyncStateStrict(guardOwner),remote)
    assert.equal((await readTimiReceipt(guardOwner,raceRequest)).status,'pending')
    // A changed cloud state must also invalidate the authority/reservation gap.
    assert.equal(await reserveTimiProposal(guardOwner,chat,randomUUID(),proposal,originalSnapshot,authority.fingerprint),false)
    const newSnapshot={...originalSnapshot,tasks:remote.tasks.tasks}
    const newAuthority=await inspectTimiActionsForAccount(guardOwner,proposal,newSnapshot)
    const requestId=randomUUID()
    assert.equal(await reserveTimiProposal(guardOwner,chat,requestId,proposal,newSnapshot,newAuthority.fingerprint),true)
    const noBackup=async()=>({persisted:true})
    const successes=await Promise.all([
      writeGuardedTimiSync(sql,guardOwner,requestId,newAuthority.fingerprint,remote,JSON.stringify(intended),noBackup),
      writeGuardedTimiSync(sql,guardOwner,requestId,newAuthority.fingerprint,remote,JSON.stringify(intended),noBackup),
    ])
    assert.ok(successes.every(item=>item.persisted))
    assert.equal(successes.filter(item=>item.alreadyApplied).length,1)
    assert.equal((await readTimiReceipt(guardOwner,requestId)).status,'verified')
    assert.deepEqual(await readSyncStateStrict(guardOwner),intended)
    await sql`UPDATE cof_sync_state SET payload=${JSON.stringify(divergent)}::jsonb WHERE user_id=${guardOwner}`
    // Verification has cleared criteria, but the applied hash persists for retries.
    assert.equal((await writeGuardedTimiSync(sql,guardOwner,requestId,newAuthority.fingerprint,divergent,JSON.stringify(intended),noBackup)).alreadyApplied,true)
    assert.deepEqual(await readSyncStateStrict(guardOwner),divergent)
    assert.deepEqual(await writeGuardedTimiSync(sql,guardOwner,requestId,newAuthority.fingerprint,divergent,JSON.stringify(remote),noBackup),{persisted:false,reason:'timi-write-conflict'})
    const deletionSnapshot={...originalSnapshot,tasks:divergent.tasks.tasks}
    const deletionAuthority=await inspectTimiActionsForAccount(guardOwner,proposal,deletionSnapshot)
    const deletionRequest=randomUUID()
    assert.equal(deletionAuthority.ok,true)
    assert.equal(await reserveTimiProposal(guardOwner,chat,deletionRequest,proposal,deletionSnapshot,deletionAuthority.fingerprint),true)
    let releaseDelete, ownerLocked
    const releaseGate=new Promise(resolve=>{releaseDelete=resolve})
    const lockGate=new Promise(resolve=>{ownerLocked=resolve})
    const deleting=db.withDatabaseTransaction(async tx=>{
      await tx`SELECT id FROM cof_users WHERE id=${guardOwner} FOR UPDATE`
      ownerLocked()
      await releaseGate
      await tx`DELETE FROM cof_ai_action_receipts WHERE user_id=${guardOwner}`
      await tx`DELETE FROM cof_sync_state WHERE user_id=${guardOwner}`
      await tx`DELETE FROM cof_users WHERE id=${guardOwner}`
    })
    await lockGate
    const staleTimi=writeGuardedTimiSync(sql,guardOwner,deletionRequest,deletionAuthority.fingerprint,divergent,JSON.stringify(intended),noBackup)
    await new Promise(resolve=>setTimeout(resolve,30))
    releaseDelete()
    await deleting
    assert.deepEqual(await staleTimi,{persisted:false,reason:'timi-write-conflict'})
    assert.deepEqual(await readSyncStateStrict(guardOwner),{})
    databaseUrl = ''
    assert.equal(await memory.saveTimiUserFact(a, 'name', 'Анна', 'explicit'), false)
    await assert.rejects(memory.loadTimiUserFacts(a), /unavailable/)
  } finally {
    databaseUrl = url
    if (guardReady) {
      const sql=db.getDatabase()
      await sql`DELETE FROM cof_sync_state WHERE user_id=${guardOwner}`
      await sql`DELETE FROM cof_users WHERE id=${guardOwner}`
    }
    if (authorityReady) {
      const sql = db.getDatabase()
      await sql`DELETE FROM cof_shared_boards WHERE id = ${sharedBoard} AND owner_id = ${a}`
      await sql`DELETE FROM cof_sync_state WHERE user_id IN (${a}, ${b})`
    }
    if (aiSchemaReady) {
      await storage.deleteAllAiData(a)
      await storage.deleteAllAiData(b)
    } else {
      const sql = db.getDatabase()
      const tables = await sql`SELECT to_regclass('cof_ai_pending_actions') IS NOT NULL AS available`
      if (tables[0]?.available) await sql`DELETE FROM cof_ai_pending_actions WHERE user_id=${a} AND chat_id=${chat}`
    }
    if (ownersReady) {
      const sql = db.getDatabase()
      await sql`DELETE FROM cof_users WHERE id IN (${a}, ${b})`
    }
    db.resetDatabasePool()
  }
})
