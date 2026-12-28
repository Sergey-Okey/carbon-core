import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, step } from './move.mjs'

function idle(column, version = 0) {
  return { column, target: null, pending: null, version, error: null }
}

function scenario(column = 'A') {
  let state = initial(column)
  assert.deepEqual(state, idle(column))
  return (event, expected, request = null) => {
    const result = step(state, event)
    assert.deepEqual(result, { state: expected, request }, JSON.stringify(event))
    state = result.state
  }
}

const select = to => ({ type: 'select', to })
const cancel = { type: 'cancel' }
const confirm = { type: 'confirm' }
const success = id => ({ type: 'success', id })
const failure = id => ({ type: 'failure', id, error: 'offline' })

const selectedB = { ...idle('A'), target: 'B' }
const pendingB = { ...selectedB, version: 1, pending: 1 }
const failedB = { ...selectedB, version: 1, error: 'offline' }

test('M1 — отмена до подтверждения не записывает перенос', () => {
  const check = scenario()
  check(select('B'), selectedB)
  check(cancel, idle('A'))
  check(confirm, idle('A'))
})

test('M2 — после отказа можно повторить отправку без повторного выбора', () => {
  const check = scenario()
  check(select('B'), selectedB)
  check(confirm, pendingB, { id: 1, to: 'B' })
  check(failure(1), failedB)
  check(confirm, { ...selectedB, version: 2, pending: 2 }, { id: 2, to: 'B' })
  check(success(2), idle('B', 2))
})

test('M3 — до ответа нельзя повторить запрос, сменить цель или отменить отправку', () => {
  const check = scenario()
  check(select('B'), selectedB)
  check(confirm, pendingB, { id: 1, to: 'B' })
  check(confirm, pendingB)
  check(select('C'), pendingB)
  check(select('A'), pendingB)
  check(cancel, pendingB)
  check(success(1), idle('B', 1))
  check(confirm, idle('B', 1))
})

test('M4 — запоздалые ответы не прерывают перенос в другую колонку', () => {
  const check = scenario()
  const selectedC = { ...idle('A', 1), target: 'C' }
  const pendingC = { ...selectedC, version: 2, pending: 2 }
  check(select('B'), selectedB)
  check(confirm, pendingB, { id: 1, to: 'B' })
  check(failure(1), failedB)
  check(select('C'), selectedC)
  check(confirm, pendingC, { id: 2, to: 'C' })
  check(success(1), pendingC)
  check(failure(1), pendingC)
  check(success(2), idle('C', 2))
  check(failure(2), idle('C', 2))
})

test('M5 — смена предварительного выбора и отмена не создают запросов', () => {
  const check = scenario()
  check(select('C'), { ...idle('A'), target: 'C' })
  check(select('B'), selectedB)
  check(cancel, idle('A'))
})

test('После смены цели и нового отказа повтор относится только к последней цели', () => {
  const check = scenario()
  const selectedC = { ...idle('A', 1), target: 'C' }
  const pendingC = { ...selectedC, version: 2, pending: 2 }
  check(select('B'), selectedB)
  check(confirm, pendingB, { id: 1, to: 'B' })
  check(failure(1), failedB)
  check(select('C'), selectedC)
  check(confirm, pendingC, { id: 2, to: 'C' })
  check(failure(1), pendingC)
  check(success(3), pendingC)
  check(failure(2), { ...selectedC, version: 2, error: 'offline' })
  check(confirm, { ...selectedC, version: 3, pending: 3 }, { id: 3, to: 'C' })
  check(success(3), idle('C', 3))
})

for (const event of [cancel, select('A')]) {
  test(`После отказа ${event.type} сбрасывает цель и ошибку, сохраняя версию`, () => {
    const check = scenario()
    check(select('B'), selectedB)
    check(confirm, pendingB, { id: 1, to: 'B' })
    check(failure(1), failedB)
    check(success(1), failedB)
    check(event, idle('A', 1))
    check(confirm, idle('A', 1))
    check(select('B'), { ...selectedB, version: 1 })
    check(confirm, { ...selectedB, version: 2, pending: 2 }, { id: 2, to: 'B' })
    check(failure(2), { ...failedB, version: 2 })
    check(confirm, { ...selectedB, version: 3, pending: 3 }, { id: 3, to: 'B' })
    check(success(3), idle('B', 3))
  })
}

test('После успеха новая колонка становится текущей, обратный перенос получает новый id', () => {
  const check = scenario('C')
  check(confirm, idle('C'))
  check(select('C'), idle('C'))
  check(select('B'), { ...idle('C'), target: 'B' })
  check(confirm, { ...pendingB, column: 'C' }, { id: 1, to: 'B' })
  check(success(1), idle('B', 1))
  check(select('B'), idle('B', 1))
  const back = { ...idle('B', 1), target: 'C' }
  check(select('C'), back)
  check(success(1), back)
  check(confirm, { ...back, version: 2, pending: 2 }, { id: 2, to: 'C' })
  check(success(2), idle('C', 2))
})
