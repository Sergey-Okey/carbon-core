import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { canHandleBoardShortcut } from '../utils/boardKeyboardScope.ts'

const activeBoard = {path:'/app', activeNav:'board', mobile:false, hasWrapper:true,
  defaultPrevented:false, composing:false, fromCanvas:true, interactive:false, overlayOpen:false}

test('canvas keeps keyboard shortcuts only in the active desktop board', () => {
  assert.equal(canHandleBoardShortcut(activeBoard), true)
  for (const activeNav of ['tasks','calendar','analytics','settings','friends']) {
    assert.equal(canHandleBoardShortcut({...activeBoard,activeNav}), false)
  }
  assert.equal(canHandleBoardShortcut({...activeBoard,path:'/profile'}), false)
  assert.equal(canHandleBoardShortcut({...activeBoard,mobile:true}), false)
})

test('button, form, modal, IME and out-of-canvas focus cannot trigger graph mutations', () => {
  for (const patch of [{interactive:true},{overlayOpen:true},{composing:true},{defaultPrevented:true},
    {fromCanvas:false},{hasWrapper:false}]) assert.equal(canHandleBoardShortcut({...activeBoard,...patch}), false)
})

test('window listener calls the guard before mutation and guards read-only writes', async () => {
  const source = await readFile(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
  const handler = source.slice(source.indexOf('function handleKeyDown('), source.indexOf('function openMilestoneEditor('))
  assert.ok(handler.indexOf('canHandleBoardShortcut') < handler.indexOf('event.preventDefault()'))
  assert.match(handler,/if \(mutation && !canEditSharedBoard.value\) return/)
  assert.match(handler,/route.path/)
  assert.match(handler,/uiStore.activeNav/)
})
