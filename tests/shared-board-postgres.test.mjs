import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const url = process.env.COF_TEST_POSTGRES_URL
test('isolated PostgreSQL shared board create idempotence, CAS and member rights', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must be a dedicated fixture')
  globalThis.useRuntimeConfig = () => ({databaseUrl:url})
  const jiti = createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url))}})
  const db = await jiti.import('../server/utils/database.ts')
  const storage = await jiti.import('../server/utils/boardStorage.ts')
  const id = randomUUID(), owner='test-'+randomUUID(), editor='test-'+randomUUID()
  const board = storage.normalizeBoardPayload({id,name:'Original',icon:'folder-kanban',branches:[],edges:[]})
  let sql
  try {
    const created=await storage.createSharedBoard(owner,board)
    assert.equal(created.revision,0)
    assert.equal(created.role,'owner')
    assert.ok(created.inviteCode)
    const retried=await storage.createSharedBoard(owner,board)
    assert.equal(retried.revision,0)
    assert.equal(retried.inviteCode,created.inviteCode)
    sql=db.getDatabase()
    await sql`INSERT INTO cof_shared_board_members(board_id,user_id,role,invite_status)
      VALUES (${id},${editor},'editor','accepted')`
    const revisionless=await storage.updateSharedBoardLww(editor,{...board,name:'No revision'})
    assert.equal(revisionless.ok,false)
    const results=await Promise.all([
      storage.updateSharedBoardLww(owner,{...board,name:'Owner change',revision:0}),
      storage.updateSharedBoardLww(editor,{...board,name:'Editor change',revision:0}),
    ])
    const winner=results.find(r=>r.ok)
    assert.ok(winner)
    assert.equal(results.filter(r=>r.ok).length,1)
    assert.equal(winner.board.revision,1)
    assert.equal((await storage.getSharedBoardForUser(id,owner)).name,winner.board.name)
    await assert.rejects(storage.createSharedBoard(owner,board),/Conflict/)
    const editorRead=await storage.getSharedBoardForUser(id,editor)
    assert.equal(storage.toClientBoardDoc(editorRead).inviteCode,undefined)
    assert.equal(storage.toClientBoardDoc(editorRead).role,'editor')
    const second=await storage.updateSharedBoardLww(owner,{...board,name:'Subsequent change',revision:1})
    assert.equal(second.ok,true)
    assert.equal(second.board.revision,2)
    assert.equal(winner.board.revision,1, 'earlier acknowledgment is its own row, not subsequent state')
    const replay=await storage.updateSharedBoardLww(owner,{...board,name:'Subsequent change',revision:1})
    assert.equal(replay.ok,true)
    assert.equal(replay.board.revision,2,'ambiguous transport retry does not increase revision')
    await sql`UPDATE cof_shared_board_members SET role='viewer' WHERE board_id=${id} AND user_id=${editor}`
    await assert.rejects(storage.updateSharedBoardLww(editor,{...board,name:'Viewer attempt',revision:2}),/Forbidden/)
    await sql`DELETE FROM cof_shared_board_members WHERE board_id=${id} AND user_id=${editor}`
    await assert.rejects(storage.updateSharedBoardLww(editor,{...board,name:'Revoked attempt',revision:2}),/Forbidden/)
    assert.equal((await storage.getSharedBoardForUser(id,owner)).name,'Subsequent change')
  } finally {
    if(sql)await sql`DELETE FROM cof_shared_boards WHERE id=${id} AND owner_id=${owner}`
    db.resetDatabasePool()
  }
})
