import test from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync } from 'node:crypto'
import { createJiti } from 'jiti'
const {verifyLoginPassword}=await createJiti(import.meta.url).import('../server/utils/loginPasswordPolicy.ts')
const salt=Buffer.alloc(16, 1), password='fixture-password'
const stored=`scrypt:${salt.toString('hex')}:${scryptSync(password,salt,64).toString('hex')}`

test('login verifier handles existing hash, wrong password, missing or malformed hash consistently',async()=>{
  assert.equal(await verifyLoginPassword(password,stored),true)
  assert.equal(await verifyLoginPassword('wrong',stored),false)
  assert.equal(await verifyLoginPassword(password,null),false)
  assert.equal(await verifyLoginPassword(password,'scrypt:invalid:garbage'),false)
})

test('asynchronous KDF queue is globally bounded and recovers after concurrent checks',async()=>{
  const tasks=Array.from({length:5},()=>verifyLoginPassword(password,null))
  const results=await Promise.allSettled(tasks)
  assert.equal(results.filter(x=>x.status==='fulfilled'&&x.value===false).length,4)
  assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.statusCode===429).length,1)
  assert.equal(await verifyLoginPassword(password,stored),true)
})
