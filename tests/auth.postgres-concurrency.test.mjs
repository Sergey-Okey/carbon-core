import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createJiti } from 'jiti'
import { createError } from 'h3'
import { fileURLToPath } from 'node:url'

const url = process.env.COF_TEST_POSTGRES_URL

test('isolated PostgreSQL: verified registration retains phone, reset links rotate and are consumed once', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must have dedicated test name')
  globalThis.useRuntimeConfig = () => ({ databaseUrl: url })
  globalThis.createError = createError
  const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const { TERMS_VERSION } = await jiti.import('../shared/legal.ts')
  const email = `db-regression-${randomUUID()}@example.invalid`
  const phone = '+79990000001'
  let user
  try {
    const registration = await auth.createPendingRegistration(email, 'initial-test-password', 'Synthetic audit', TERMS_VERSION, phone)
    user = await auth.verifyEmailCode(email, registration.code)
    const sql = db.getDatabase()
    const persistedPhone = (await sql`SELECT phone FROM cof_users WHERE id=${user.id}`)[0]?.phone
    const issues = []
    if (persistedPhone !== phone) issues.push('registration lost phone')
    await Promise.all(Array.from({ length: 4 }, () => auth.createPasswordResetToken(email)))
    const live = (await sql`SELECT count(*)::int AS count FROM cof_password_reset_tokens WHERE user_id=${user.id} AND used_at IS NULL`)[0].count
    if (live !== 1) issues.push(`expected one live reset link, got ${live}`)
    // A fresh link is valid regardless of which simultaneous request was last.
    const latest = await auth.createPasswordResetToken(email)
    assert.ok(latest?.token)
    const attempts = await Promise.allSettled(Array.from({ length: 4 }, (_, n) => auth.resetAccountPassword(latest.token, `reset-test-password-${n}`)))
    const successes = attempts.map((result, n) => ({ result, n })).filter(item => item.result.status === 'fulfilled')
    if (successes.length !== 1) issues.push(`reset token consumed ${successes.length} times`)
    const persisted = (await sql`SELECT password_hash, session_version FROM cof_users WHERE id=${user.id}`)[0]
    if (persisted.session_version !== 1) issues.push(`session version bumped ${persisted.session_version} times`)
    if (successes.length === 1) assert.ok(auth.verifyPassword(`reset-test-password-${successes[0].n}`, persisted.password_hash))
    assert.deepEqual(issues, [])

    const attemptsEmail = `attempts-${email}`
    const pending = await auth.createPendingRegistration(attemptsEmail, 'initial-test-password', 'Lockout fixture', TERMS_VERSION)
    const wrong = pending.code === '000000' ? '111111' : '000000'
    const wrongAttempts = await Promise.allSettled(Array.from({ length: 8 }, () => auth.verifyEmailCode(attemptsEmail, wrong)))
    const statuses = wrongAttempts.map(result => result.status === 'rejected' ? result.reason.statusCode : null)
    assert.equal(statuses.filter(status => status === 400).length, 5)
    assert.equal(statuses.filter(status => status === 429).length, 3)
    await assert.rejects(auth.verifyEmailCode(attemptsEmail, pending.code), error => error.statusCode === 429)
  } finally {
    const sql = db.getDatabase()
    await sql`DELETE FROM cof_pending_registrations WHERE email IN (${email},${`attempts-${email}`})`
    await sql`DELETE FROM cof_users WHERE email=${email}`
    db.resetDatabasePool()
  }
})

test('isolated PostgreSQL: legacy account identity survives login and retains its memory', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  globalThis.useRuntimeConfig = () => ({ databaseUrl: url })
  globalThis.createError = createError
  const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const memory = await jiti.import('../server/utils/aiMemory.ts')
  const facts = await jiti.import('../server/utils/timiLongTermMemory.ts')
  const schema = await jiti.import('../server/utils/ensureSchema.ts')
  const id = 'local:audit-' + randomUUID()
  const email = `legacy-${randomUUID()}@example.invalid`
  const chat = randomUUID()
  const sql = db.getDatabase()
  try {
    await schema.ensureAllSchemas()
    assert.equal((await sql`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cof_shared_boards' AND column_name='revision') AS available`)[0].available,true)
    await assert.rejects(auth.getAccountById(id), error=>error.statusCode===404)
    // Bootstrap reset-token schema without needing a real account/email.
    await auth.createPasswordResetToken(email)
    await sql`INSERT INTO cof_users(id,email,name,provider,password_hash,email_verified_at,session_version)
      VALUES (${id},${email},'Legacy fixture','local',${auth.hashPassword('legacy-fixture-password')},NOW(),8)`
    assert.equal(await facts.saveTimiUserFact(id,'name','Иван','explicit'),true)
    assert.equal(await memory.appendExchange(id,chat,'Test old account','Stored'),true)
    let allocations
    await db.withDatabaseTransaction(async tx => {
      await tx`SELECT id FROM cof_users WHERE id=${id} FOR UPDATE`
      allocations = Promise.allSettled(Array.from({ length: 4 }, () => auth.getAccountById(id)))
      // All clients see the unassigned public code and wait on the row update.
      // Observe the database lock rather than relying on arbitrary scheduling.
      let blocked = 0
      for (let i=0;i<100 && blocked<4;i++) {
        await tx`SELECT pg_stat_clear_snapshot()`
        blocked = Number((await tx`SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%UPDATE cof_users SET public_code%'`)[0].count)
        if (blocked<4) await new Promise(resolve=>setTimeout(resolve,10))
      }
      assert.equal(blocked,4,'concurrent code updates reached the same locked row')
    })
    const concurrent = await allocations
    assert.ok(concurrent.every(result=>result.status==='fulfilled'))
    assert.equal(new Set(concurrent.map(result=>result.value.code)).size,1,'public code must not change during concurrent allocation')
    const login = await auth.loginAccount(email,'legacy-fixture-password')
    const user = login.user ?? login
    assert.equal(user.id,id,'internal primary key must not be rewritten during login')
    assert.match(user.code,/^\d{8}$/)
    assert.equal(await auth.getAccountSessionVersion(id),8)
    assert.equal((await facts.loadTimiUserFacts(id))[0]?.value,'Иван')
    assert.equal((await memory.loadMessages(id,chat)).length,2)
  } finally {
    await memory.deleteAllAiData(id)
    await sql`DELETE FROM cof_users WHERE id=${id} OR email=${email}`
    db.resetDatabasePool()
  }
})

test('isolated PostgreSQL: account deletion rolls back workspace and memory if a delete fails', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  globalThis.useRuntimeConfig = () => ({ databaseUrl: url })
  globalThis.createError = createError
  const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const memory = await jiti.import('../server/utils/aiMemory.ts')
  const schema = await jiti.import('../server/utils/ensureSchema.ts')
  const id = 'audit-delete-' + randomUUID()
  const email = `${id}@example.invalid`
  const chat = randomUUID()
  const sql = db.getDatabase()
  try {
    await schema.ensureAllSchemas()
    await assert.rejects(auth.getAccountById(id), error=>error.statusCode===404)
    await sql`INSERT INTO cof_users(id,email,name,provider) VALUES (${id},${email},'Rollback fixture','local')`
    await sql`INSERT INTO cof_sync_state(user_id,payload) VALUES (${id},'{"tasks":{"tasks":[{"id":"fixture"}]}}'::jsonb)`
    await memory.appendExchange(id,chat,'Persisted question','Persisted reply')
    await sql`INSERT INTO cof_ai_memory (id,user_id,fact) VALUES (${randomUUID()},${id},'Synthetic rollback fact')`
    await sql`CREATE OR REPLACE FUNCTION cof_test_krot_block_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD.user_id LIKE 'audit-delete-%' THEN RAISE EXCEPTION 'synthetic deletion failure'; END IF;
      RETURN OLD; END $$`
    await sql`CREATE TRIGGER cof_test_krot_block_delete BEFORE DELETE ON cof_ai_memory
      FOR EACH ROW EXECUTE FUNCTION cof_test_krot_block_delete()`
    await assert.rejects(auth.deleteAccount(id),/synthetic deletion failure/)
    const persisted = await sql`SELECT
      EXISTS(SELECT 1 FROM cof_users WHERE id=${id}) AS user_kept,
      EXISTS(SELECT 1 FROM cof_sync_state WHERE user_id=${id}) AS workspace_kept,
      EXISTS(SELECT 1 FROM cof_ai_chats WHERE user_id=${id}) AS chat_kept,
      EXISTS(SELECT 1 FROM cof_ai_memory WHERE user_id=${id}) AS memory_kept`
    assert.deepEqual(persisted[0],{user_kept:true,workspace_kept:true,chat_kept:true,memory_kept:true})
    await sql`DROP TRIGGER cof_test_krot_block_delete ON cof_ai_memory`
    await auth.deleteAccount(id)
    const deleted = await sql`SELECT
      EXISTS(SELECT 1 FROM cof_users WHERE id=${id}) AS user_kept,
      EXISTS(SELECT 1 FROM cof_sync_state WHERE user_id=${id}) AS workspace_kept,
      EXISTS(SELECT 1 FROM cof_ai_chats WHERE user_id=${id}) AS chat_kept,
      EXISTS(SELECT 1 FROM cof_ai_memory WHERE user_id=${id}) AS memory_kept`
    assert.deepEqual(deleted[0],{user_kept:false,workspace_kept:false,chat_kept:false,memory_kept:false})
  } finally {
    await sql`DROP TRIGGER IF EXISTS cof_test_krot_block_delete ON cof_ai_memory`
    await sql`DROP FUNCTION IF EXISTS cof_test_krot_block_delete()`
    await memory.deleteAllAiData(id)
    await sql`DELETE FROM cof_sync_state WHERE user_id=${id}`
    await sql`DELETE FROM cof_users WHERE id=${id}`
    db.resetDatabasePool()
  }
})

test('isolated PostgreSQL: clients stay bound to the pool that supplied them and limits apply at startup', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))
  assert.match(parsed.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  let databaseUrl = url
  globalThis.useRuntimeConfig = () => ({ databaseUrl })
  const jiti = createJiti(import.meta.url)
  const db = await jiti.import('../server/utils/database.ts')
  const schema = await jiti.import('../server/utils/schemaOnce.ts')
  try {
    const old = db.getDatabase()
    const limits = (await old`SELECT current_setting('statement_timeout') AS statement_timeout,
      current_setting('idle_in_transaction_session_timeout') AS idle_timeout`)[0]
    assert.equal(limits.statement_timeout,'15s')
    assert.equal(limits.idle_timeout,'20s')
    let schemaCalls = 0
    await schema.ensureSchemaOnce('pool-isolation-fixture', async () => { schemaCalls++ })
    // Same physical test DB but different connection identity; old SQL must not
    // silently route into a replacement pool (which could be another database).
    parsed.searchParams.set('application_name','cof-audit-replacement')
    databaseUrl = parsed.toString()
    const current = db.getDatabase()
    assert.equal((await current`SELECT 1 AS ok`)[0].ok, 1)
    await schema.ensureSchemaOnce('pool-isolation-fixture', async () => { schemaCalls++ })
    assert.equal(schemaCalls,2)
    await assert.rejects(old`SELECT 1`, /pool/i)
    assert.equal((await current`SELECT 1 AS ok`)[0].ok,1)
  } finally { db.resetDatabasePool(); schema.resetSchemaOnceCache() }
})
