import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'

test('bucket limit trims a stable count and does not evict on existing key increments',async t=>{
  const old=process.env.RATE_LIMIT_MAX_KEYS;process.env.RATE_LIMIT_MAX_KEYS='5'
  t.after(()=>{if(old===undefined)delete process.env.RATE_LIMIT_MAX_KEYS;else process.env.RATE_LIMIT_MAX_KEYS=old})
  const {reserveRateLimit,readRateLimit}=await createJiti(import.meta.url).import('../server/utils/rateLimit.ts')
  const event={}
  for(let i=0;i<5;i++) reserveRateLimit(event,'synthetic',10,60_000,'key'+i)
  // Existing key at saturation remains present and increments, not trimmed.
  reserveRateLimit(event,'synthetic',10,60_000,'key0')
  assert.equal(readRateLimit(event,'synthetic',10,'key0').remaining,8)
  reserveRateLimit(event,'synthetic',10,60_000,'key5')
  assert.equal(readRateLimit(event,'synthetic',10,'key0').remaining,10)
  for(let i=1;i<=5;i++)assert.equal(readRateLimit(event,'synthetic',10,'key'+i).remaining,9)
})
