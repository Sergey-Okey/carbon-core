import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { createError } from 'h3'

const databaseUrl = process.env.COF_TEST_POSTGRES_URL
async function fixtures() {
  const parsed = new URL(databaseUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must have dedicated test name')
  globalThis.createError = createError
  globalThis.useRuntimeConfig = () => ({ databaseUrl })
  const root = fileURLToPath(new URL('../', import.meta.url))
  const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })
  const db = await jiti.import('../server/utils/database.ts')
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const schema = await jiti.import('../server/utils/ensureSchema.ts')
  const storage = await jiti.import('../server/utils/notificationsStorage.ts')
  const backupStorage = await jiti.import('../server/utils/backupStorage.ts')
  const reminders = await jiti.import('../server/utils/reminderSubscriptionsStorage.ts')
  const collab = await jiti.import('../server/utils/collabStorage.ts')
  const billing = await jiti.import('../server/utils/subscriptionStorage.ts')
  const memory = await jiti.import('../server/utils/aiMemory.ts')
  await schema.ensureAllSchemas()
  await assert.rejects(auth.getAccountById('delete-fixture-missing'), error => error.statusCode === 404)
  // Prepare reset and pending registration tables without sending mail.
  const owners = ['delete-fixture-'+randomUUID(), 'delete-fixture-'+randomUUID()]
  const [a,b] = owners
  await auth.createPasswordResetToken(a+'@example.invalid')
  await billing.getActiveSubscription(a+'@example.invalid')
  const sql = db.getDatabase()
  const boardId = randomUUID()
  const backup = { version: 1, exportedAt: new Date().toISOString(), workspace: { tasks: { tasks:[{ id:'fixture',title:'Synthetic private backup' }] } } }
  const keys = { p256dh:'synthetic-fixture-key', auth:'synthetic-fixture-auth' }
  const endpoint = id => 'https://fcm.googleapis.com/fcm/send/'+id
  for (const id of owners) {
    await sql`INSERT INTO cof_users(id,email,name,provider,email_verified_at) VALUES (${id},${id+'@example.invalid'},'Deletion fixture','local',NOW())`
    await sql`INSERT INTO cof_sync_state (user_id,payload) VALUES (${id},${JSON.stringify(backup.workspace)}::jsonb)`
    await sql`INSERT INTO cof_user_backups (user_id,payload) VALUES (${id},${JSON.stringify(backup)}::jsonb)`
    await sql`INSERT INTO cof_push_subscriptions(id,user_id,endpoint,p256dh,auth) VALUES (${randomUUID()},${id},${endpoint(id)},${keys.p256dh},${keys.auth})`
    await sql`INSERT INTO cof_notification_preferences(user_id,enabled) VALUES (${id},TRUE)`
    await sql`INSERT INTO cof_notifications(id,user_id,kind,title,body) VALUES (${randomUUID()},${id},'personal-reminder','Private notification','Synthetic')`
    await sql`INSERT INTO cof_notification_rules(id,user_id,kind,at_time) VALUES (${randomUUID()},${id},'daily-plan','06:00')`
    await sql`INSERT INTO cof_reminders(id,user_id,body,fire_at) VALUES (${randomUUID()},${id},'Synthetic scheduled reminder',NOW()-INTERVAL '1 minute')`
    const sub = randomUUID()
    await sql`INSERT INTO cof_reminder_subscriptions(id,user_id,scope,task_id,enabled,schedule_fingerprint,schedule_revision)
      VALUES (${sub},${id},'personal','fixture',TRUE,'fixture-fingerprint',1)`
    await sql`INSERT INTO cof_reminder_events(id,subscription_id,user_id,scope,task_id,occurrence_date,stage,fire_at,schedule_fingerprint,schedule_revision,subscription_revision,preference_revision)
      VALUES (${randomUUID()},${sub},${id},'personal','fixture',CURRENT_DATE,'due',NOW(),'fixture-fingerprint',1,1,1)`
    await sql`INSERT INTO cof_board_presence(board_id,user_id,name,avatar) VALUES (${boardId},${id},'Synthetic cursor','synthetic-avatar')`
    await memory.appendExchange(id,randomUUID(),'Synthetic private question','Synthetic private response')
    await auth.createPasswordResetToken(id+'@example.invalid')
    // Financial records must be retained for later approved retention policy.
    await sql`INSERT INTO cof_subscriptions(email,invoice_id,expires_at,amount) VALUES (${id+'@example.invalid'},${id},NOW()+INTERVAL '30 days',250)`
  }
  // Shared content/relationships intentionally retained: the board has another member.
  await sql`INSERT INTO cof_shared_boards(id,owner_id,invite_code,name,payload) VALUES (${boardId},${a},${randomUUID()},'Shared fixture','{"tasks":[{"id":"shared-task"}]}'::jsonb)`
  await sql`INSERT INTO cof_shared_board_members(board_id,user_id,role,invite_status) VALUES (${boardId},${a},'owner','accepted'),(${boardId},${b},'editor','accepted')`
  await sql`INSERT INTO cof_friendships(id,requester_id,addressee_id,status) VALUES (${randomUUID()},${a},${b},'accepted')`
  const sharedSub = randomUUID()
  await sql`INSERT INTO cof_reminder_subscriptions(id,user_id,scope,board_id,task_id,enabled,schedule_fingerprint,schedule_revision)
    VALUES (${sharedSub},${a},'shared',${boardId},'shared-task',TRUE,'fixture-shared',1)`
  await sql`INSERT INTO cof_reminder_events(id,subscription_id,user_id,scope,board_id,task_id,occurrence_date,stage,fire_at,schedule_fingerprint,schedule_revision,subscription_revision,preference_revision)
    VALUES (${randomUUID()},${sharedSub},${a},'shared',${boardId},'shared-task',CURRENT_DATE,'due',NOW(),'fixture-shared',1,1,1)`
  const personalCounts = async id => (await sql`SELECT
    (SELECT count(*)::int FROM cof_users WHERE id=${id}) AS account,
    (SELECT count(*)::int FROM cof_sync_state WHERE user_id=${id}) AS workspace,
    (SELECT count(*)::int FROM cof_user_backups WHERE user_id=${id}) AS backup,
    (SELECT count(*)::int FROM cof_push_subscriptions WHERE user_id=${id}) AS push,
    (SELECT count(*)::int FROM cof_notification_preferences WHERE user_id=${id}) AS preferences,
    (SELECT count(*)::int FROM cof_notifications WHERE user_id=${id}) AS notifications,
    (SELECT count(*)::int FROM cof_notification_rules WHERE user_id=${id}) AS rules,
    (SELECT count(*)::int FROM cof_reminders WHERE user_id=${id}) AS reminders,
    (SELECT count(*)::int FROM cof_reminder_subscriptions WHERE user_id=${id}) AS subscriptions,
    (SELECT count(*)::int FROM cof_reminder_events WHERE user_id=${id}) AS events,
    (SELECT count(*)::int FROM cof_board_presence WHERE user_id=${id}) AS presence,
    (SELECT count(*)::int FROM cof_ai_chats WHERE user_id=${id}) AS ai,
    (SELECT count(*)::int FROM cof_password_reset_tokens WHERE user_id=${id}) AS reset_tokens`)[0]
  const sharedCounts = async () => (await sql`SELECT
    (SELECT count(*)::int FROM cof_shared_boards WHERE id=${boardId}) AS board,
    (SELECT count(*)::int FROM cof_shared_board_members WHERE board_id=${boardId}) AS members,
    (SELECT count(*)::int FROM cof_friendships WHERE requester_id=${a} AND addressee_id=${b}) AS friendship,
    (SELECT count(*)::int FROM cof_subscriptions WHERE invoice_id IN (${a},${b})) AS billing`)[0]
  async function cleanup() {
    // Test-owned synthetic rows only; no production DB access. Also works on the unfixed baseline.
    await sql`DROP TRIGGER IF EXISTS cof_test_delete_personal_backup ON cof_user_backups`
    await sql`DROP FUNCTION IF EXISTS cof_test_delete_personal_backup()`
    for (const id of owners) {
      await sql`DELETE FROM cof_board_presence WHERE user_id=${id}`
      await sql`DELETE FROM cof_reminder_events WHERE user_id=${id}`
      await sql`DELETE FROM cof_reminder_subscriptions WHERE user_id=${id}`
      await sql`DELETE FROM cof_notification_preferences WHERE user_id=${id}`
      await sql`DELETE FROM cof_notification_rules WHERE user_id=${id}`
      await sql`DELETE FROM cof_notifications WHERE user_id=${id}`
      await sql`DELETE FROM cof_reminders WHERE user_id=${id}`
      await sql`DELETE FROM cof_push_subscriptions WHERE user_id=${id}`
      await sql`DELETE FROM cof_user_backups WHERE user_id=${id}`
      await sql`DELETE FROM cof_sync_state WHERE user_id=${id}`
      await memory.deleteAllAiData(id)
      await sql`DELETE FROM cof_subscriptions WHERE invoice_id=${id}`
      await sql`DELETE FROM cof_users WHERE id=${id}`
    }
    await sql`DELETE FROM cof_shared_boards WHERE id=${boardId}`
    await sql`DELETE FROM cof_friendships WHERE requester_id=${a} AND addressee_id=${b}`
    db.resetDatabasePool()
  }
  return { db, sql, auth, storage, backupStorage, reminders, collab, a,b,boardId,backup,endpoint,keys,personalCounts,sharedCounts,cleanup }
}

test('isolated PostgreSQL: deletion removes only personal rows, prevents stale backup and push recreation', { skip: !databaseUrl }, async () => {
  const f = await fixtures()
  try {
    // Same owner and kind repeatedly upsert to one check-in rule.
    await f.storage.saveTimiCheckIn(f.a,{atTime:'06:00',weekdayMask:127,timezone:'UTC'})
    await f.storage.saveTimiCheckIn(f.a,{atTime:'07:00',weekdayMask:127,timezone:'UTC'})
    const checkIn = await f.sql`SELECT LEFT(at_time::text,5) AS at_time FROM cof_notification_rules WHERE user_id=${f.a} AND kind='timi-guide-check-in'`
    assert.deepEqual(checkIn,[{at_time:'07:00'}])
    const beforeOther = await f.personalCounts(f.b)
    const sharedBefore = await f.sharedCounts()
    assert.ok(Object.values(await f.personalCounts(f.a)).every(count => count>0))
    await f.auth.deleteAccount(f.a)
    assert.ok(Object.values(await f.personalCounts(f.a)).every(count => count===0), 'all personal rows must disappear')
    assert.deepEqual(await f.personalCounts(f.b),beforeOther,'other account unchanged')
    assert.deepEqual(await f.sharedCounts(),sharedBefore,'shared content, relationships and billing unchanged')
    assert.equal(await f.backupStorage.readUserBackup(f.a),null)
    assert.equal(await f.backupStorage.readUserBackupMetadata(f.a),null)
    assert.equal((await f.backupStorage.saveUserBackup(f.a,f.backup)).persisted,false,'stale backup request cannot recreate deleted account data')
    assert.equal(await f.storage.addPushSubscription(f.a,{endpoint:f.endpoint(f.a),...f.keys}),null)
    assert.deepEqual(await f.storage.listPushSubscriptions(f.a),[])
    assert.equal((await f.storage.emitNotification({userId:f.a,kind:'daily-plan',title:'Late scheduler event'})).created,false)
    assert.equal(await f.storage.createReminder(f.a,{text:'Late reminder',at:new Date()}),null)
    assert.equal(await f.storage.upsertNotificationRules(f.a,[{kind:'daily-plan',atTime:'06:00'}]),0)
    await assert.rejects(f.storage.saveTimiCheckIn(f.a,{atTime:'06:00',weekdayMask:127,timezone:'UTC'}))
    await assert.rejects(f.reminders.getNotificationPreferences(f.a))
    await assert.rejects(f.reminders.putNotificationPreferences(f.a,{enabled:true,expectedRevision:0}))
    await assert.rejects(f.collab.touchBoardPresence(f.a,f.boardId,'Late cursor',''))
    assert.ok(Object.values(await f.personalCounts(f.a)).every(count => count===0),'late requests cannot recreate personal rows')
    assert.deepEqual(await f.personalCounts(f.b),beforeOther)
    assert.deepEqual(await f.sharedCounts(),sharedBefore)
    // Legacy orphan deliveries/backups from earlier versions must be invisible.
    await f.sql`INSERT INTO cof_user_backups(user_id,payload) VALUES (${f.a},${JSON.stringify(f.backup)}::jsonb)`
    await f.sql`INSERT INTO cof_push_subscriptions(id,user_id,endpoint,p256dh,auth) VALUES (${randomUUID()},${f.a},${f.endpoint(f.a)},${f.keys.p256dh},${f.keys.auth})`
    assert.equal(await f.backupStorage.readUserBackup(f.a),null)
    assert.deepEqual(await f.storage.listPushSubscriptions(f.a),[])
  } finally { await f.cleanup() }
})

test('isolated PostgreSQL: any personal delete failure rolls back the full account transaction', { skip: !databaseUrl }, async () => {
  const f = await fixtures()
  try {
    const beforeA = await f.personalCounts(f.a), beforeB = await f.personalCounts(f.b), beforeShared = await f.sharedCounts()
    await f.sql`CREATE OR REPLACE FUNCTION cof_test_delete_personal_backup() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD.user_id LIKE 'delete-fixture-%' THEN RAISE EXCEPTION 'synthetic personal backup delete failure'; END IF;
      RETURN OLD; END $$`
    await f.sql`CREATE TRIGGER cof_test_delete_personal_backup BEFORE DELETE ON cof_user_backups
      FOR EACH ROW EXECUTE FUNCTION cof_test_delete_personal_backup()`
    await assert.rejects(f.auth.deleteAccount(f.a),/synthetic personal backup delete failure/)
    assert.deepEqual(await f.personalCounts(f.a),beforeA,'no partial account deletion')
    assert.deepEqual(await f.personalCounts(f.b),beforeB)
    assert.deepEqual(await f.sharedCounts(),beforeShared)
  } finally { await f.cleanup() }
})

test('isolated PostgreSQL: an account deletion in flight serializes late backup and push writes', { skip: !databaseUrl }, async () => {
  const f = await fixtures()
  try {
    await f.sql`CREATE OR REPLACE FUNCTION cof_test_delete_personal_backup() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD.user_id LIKE 'delete-fixture-%' THEN PERFORM pg_advisory_xact_lock(19445572); END IF;
      RETURN OLD; END $$`
    await f.sql`CREATE TRIGGER cof_test_delete_personal_backup BEFORE DELETE ON cof_user_backups
      FOR EACH ROW EXECUTE FUNCTION cof_test_delete_personal_backup()`
    let deletion, late
    await f.db.withDatabaseTransaction(async blocker => {
      await blocker`SELECT pg_advisory_xact_lock(19445572)`
      deletion = Promise.allSettled([f.auth.deleteAccount(f.a)])
      let deleting = false
      for (let i=0;i<100 && !deleting;i++) {
        await blocker`SELECT pg_stat_clear_snapshot()`
        deleting = (await blocker`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
          AND wait_event_type='Lock' AND query LIKE '%DELETE FROM cof_user_backups%') AS yes`)[0].yes
        if (!deleting) await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(deleting,true,'deletion owns account lock and reached backup delete')
      const larger = {...f.backup, workspace:{tasks:{tasks:[...f.backup.workspace.tasks.tasks,{id:'late',title:'Late task'}]}}}
      late = Promise.allSettled([
        f.backupStorage.saveUserBackup(f.a,larger),
        f.storage.addPushSubscription(f.a,{endpoint:f.endpoint(f.a),...f.keys}),
      ])
      let blocked = 0
      for (let i=0;i<100 && blocked<2;i++) {
        await blocker`SELECT pg_stat_clear_snapshot()`
        blocked = Number((await blocker`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database()
          AND wait_event_type='Lock' AND (query LIKE '%INSERT INTO cof_user_backups%' OR query LIKE '%INSERT INTO cof_push_subscriptions%')`)[0].count)
        if (blocked<2) await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(blocked,2,'stale writers waited for the deleting account lock')
    })
    const [deleteResult] = await deletion
    assert.equal(deleteResult.status,'fulfilled')
    const [backupResult,pushResult] = await late
    assert.equal(backupResult.status,'fulfilled')
    assert.equal(backupResult.value.persisted,false)
    assert.equal(pushResult.status,'fulfilled')
    assert.equal(pushResult.value,null)
    assert.ok(Object.values(await f.personalCounts(f.a)).every(count => count===0))
  } finally { await f.cleanup() }
})

// The concurrent request passed authentication before account deletion started.
test('isolated PostgreSQL: late AI persistence cannot recreate deleted profile or conversation', { skip: !databaseUrl }, async () => {
  const f = await fixtures()
  const originalKey = process.env.TIMI_LIFE_PROFILE_KEY
  process.env.TIMI_LIFE_PROFILE_KEY = 'ab'.repeat(32) // synthetic fixture only
  try {
    const root = fileURLToPath(new URL('../', import.meta.url))
    const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })
    const memory = await jiti.import('../server/utils/aiMemory.ts')
    const facts = await jiti.import('../server/utils/timiLongTermMemory.ts')
    const confirmation = await jiti.import('../server/utils/timiConfirm.ts')
    const receipts = await jiti.import('../server/utils/timiActionReceipt.ts')
    const life = await jiti.import('../server/utils/timiLifeProfile.ts')
    const chat = randomUUID()
    const draft = confirmation.prepareConfirmation([{kind:'resetAnalytics',payload:{}}], {accountOnly:true,tasks:[],habits:[],boards:[]})
    assert.ok(draft)
    await life.handleLifeCommand(f.a,{kind:'consent',category:'wellbeing'})
    await life.handleLifeCommand(f.a,{kind:'save',field:'energy',value:'3'})
    assert.equal((await f.sql`SELECT count(*)::int AS count FROM cof_ai_life_private WHERE user_id=${f.a}`)[0].count,1)
    await receipts.ensureTimiReceiptSchema()
    // Deletion holds user FOR UPDATE while the late requests try to persist.
    await f.sql`CREATE OR REPLACE FUNCTION cof_test_delete_personal_backup() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD.user_id LIKE 'delete-fixture-%' THEN PERFORM pg_advisory_xact_lock(19445572); END IF;
      RETURN OLD; END $$`
    await f.sql`CREATE TRIGGER cof_test_delete_personal_backup BEFORE DELETE ON cof_user_backups
      FOR EACH ROW EXECUTE FUNCTION cof_test_delete_personal_backup()`
    const preDeletionEpoch = await facts.loadTimiMemoryPrivacyCutoff(f.a)
    let deletion, late
    await f.db.withDatabaseTransaction(async blocker => {
      await blocker`SELECT pg_advisory_xact_lock(19445572)`
      deletion = Promise.allSettled([f.auth.deleteAccount(f.a)])
      let deleting = false
      for (let i=0;i<100 && !deleting;i++) {
        await blocker`SELECT pg_stat_clear_snapshot()`
        deleting = (await blocker`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
          AND wait_event_type='Lock' AND query LIKE '%DELETE FROM cof_user_backups%') AS yes`)[0].yes
        if (!deleting) await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(deleting,true)
      late = Promise.allSettled([
        memory.appendExchange(f.a,chat,'Late private question','Late private reply'),
        facts.saveTimiUserFact(f.a,'name','Иван','explicit'),
        memory.appendExchange(f.a,chat,'Late epoch guarded question','Late reply',undefined,undefined,undefined,'late-guarded',preDeletionEpoch),
        facts.forgetTimiUserFact(f.a,'name'),
        memory.forgetGuideField(f.a,'time'),
      ])
      let blocked = 0
      for (let i=0;i<100 && blocked<5;i++) {
        await blocker`SELECT pg_stat_clear_snapshot()`
        blocked = Number((await blocker`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database()
          AND wait_event_type='Lock' AND (query LIKE '%INSERT INTO cof_ai_chats%' OR query LIKE '%INSERT INTO cof_ai_user_facts%' OR query LIKE '%SELECT id FROM cof_users%FOR UPDATE%' OR query LIKE '%INSERT INTO cof_ai_memory_privacy%')`)[0].count)
        if (blocked<5) await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(blocked,5,'late AI requests including epoch-guarded history and both forget writers must wait on the deleting account')
    })
    assert.equal((await deletion)[0].status,'fulfilled')
    const results=await late
    assert.deepEqual(results.map(r=>r.status==='fulfilled'?r.value:r.status),[false,false,false,false,'rejected'])
    assert.equal(await facts.saveTimiUserFact(f.a,'name','Иван','automatic'),false)
    assert.equal(await facts.forgetTimiUserFact(f.a,'name'),false)
    await memory.saveMemoryFacts(f.a,['Late private fact'])
    await assert.rejects(memory.saveGuideField(f.a,'time','вечером',true))
    await assert.rejects(memory.forgetGuideField(f.a,'time'))
    await assert.rejects(memory.saveSupportApproach(f.a,'direct'))
    assert.deepEqual((await confirmation.stageConfirmation(f.a,chat,draft)).options ?? [],[])
    assert.equal(await receipts.reserveTimiProposal(f.a,chat,randomUUID(),[{kind:'resetAnalytics',payload:{}}],{accountOnly:true,tasks:[],habits:[],boards:[]}),false)
    await life.handleLifeCommand(f.a,{kind:'consent',category:'wellbeing'})
    await life.handleLifeCommand(f.a,{kind:'save',field:'energy',value:'3'})
    const remaining = await f.sql`SELECT
      (SELECT count(*)::int FROM cof_ai_chats WHERE user_id=${f.a}) AS chats,
      (SELECT count(*)::int FROM cof_ai_messages WHERE user_id=${f.a}) AS messages,
      (SELECT count(*)::int FROM cof_ai_memory WHERE user_id=${f.a}) AS memory,
      (SELECT count(*)::int FROM cof_ai_user_facts WHERE user_id=${f.a}) AS facts,
      (SELECT count(*)::int FROM cof_ai_guide_profile WHERE user_id=${f.a}) AS guide,
      (SELECT count(*)::int FROM cof_ai_memory_privacy WHERE user_id=${f.a}) AS privacy,
      (SELECT count(*)::int FROM cof_ai_support_feedback WHERE user_id=${f.a}) AS support,
      (SELECT count(*)::int FROM cof_ai_pending_actions WHERE user_id=${f.a}) AS pending,
      (SELECT count(*)::int FROM cof_ai_action_receipts WHERE user_id=${f.a}) AS receipts,
      (SELECT count(*)::int FROM cof_ai_life_consent WHERE user_id=${f.a}) AS consent,
      (SELECT count(*)::int FROM cof_ai_life_private WHERE user_id=${f.a}) AS private`
    assert.ok(Object.values(remaining[0]).every(count=>count===0),JSON.stringify(remaining[0]))
    assert.equal(await facts.saveTimiUserFact(f.b,'name','Мария','explicit'),true)
    assert.equal(await memory.appendExchange(f.b,chat,'Other account question','Other account reply'),true)
  } finally {
    if (originalKey === undefined) delete process.env.TIMI_LIFE_PROFILE_KEY
    else process.env.TIMI_LIFE_PROFILE_KEY = originalKey
    await f.cleanup()
  }
})
