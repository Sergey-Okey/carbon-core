import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseTargets, completeNodeRun } from '../scripts/release-check.mjs'

const valid = { COF_TEST_POSTGRES_URL: 'postgresql://test:test@127.0.0.1:5432/cof_timi_test', COF_SECURITY_TARGET: 'http://127.0.0.1:3005' }

test('release gate refuses missing, production or ambiguous database/HTTP targets', () => {
  assert.throws(() => releaseTargets({}), /COF_TEST_POSTGRES_URL/)
  assert.throws(() => releaseTargets({ ...valid, COF_TEST_POSTGRES_URL: 'postgres://remote.invalid/cof_test' }), /локальную/)
  assert.throws(() => releaseTargets({ ...valid, COF_TEST_POSTGRES_URL: 'postgres://localhost/cof_prod' }), /локальную/)
  assert.throws(() => releaseTargets({ ...valid, COF_TEST_POSTGRES_URL: 'postgres://localhost/cof_test?host=remote.invalid' }), /локальную/)
  assert.throws(() => releaseTargets({ ...valid, COF_SECURITY_TARGET: 'https://cof-board.com', COF_SECURITY_ALLOW_TARGET: '1' }), /локальном/)
  assert.equal(releaseTargets(valid).target, 'http://127.0.0.1:3005')
})

test('release gate accepts complete actual test evidence only, not a skipped or empty suite', () => {
  const report = (total, pass, skip) => `ℹ tests ${total}\nℹ pass ${pass}\nℹ fail 0\nℹ cancelled 0\nℹ skipped ${skip}\nℹ todo 0\n`
  assert.equal(completeNodeRun(report(10, 10, 0)), true)
  assert.equal(completeNodeRun(report(10, 9, 1)), false)
  assert.equal(completeNodeRun(report(0, 0, 0)), false)
  assert.equal(completeNodeRun('Tests passed!'), false)
})
