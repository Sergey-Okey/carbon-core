import test from 'node:test'
import assert from 'node:assert/strict'
import { millisecondsUntilDailyReset } from '../utils/dailyReset.ts'
test('daily reset uses the next local 04:00 rather than skipping the same morning', () => {
  const old = process.env.TZ
  try {
    process.env.TZ = 'Europe/Moscow'
    assert.equal(millisecondsUntilDailyReset(new Date(2026, 11, 28, 3, 30)), 30 * 60_000)
    assert.equal(millisecondsUntilDailyReset(new Date(2026, 11, 28, 4, 0)), 24 * 60 * 60_000)
    assert.equal(millisecondsUntilDailyReset(new Date(2026, 11, 28, 4, 1)), (24 * 60 - 1) * 60_000)
    process.env.TZ = 'Europe/Helsinki'
    assert.equal(millisecondsUntilDailyReset(new Date(2026, 2, 28, 4, 0)), 23 * 60 * 60_000)
    assert.equal(millisecondsUntilDailyReset(new Date(2026, 9, 24, 4, 0)), 25 * 60 * 60_000)
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old }
})
