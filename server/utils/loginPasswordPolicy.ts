import { scrypt, timingSafeEqual } from 'node:crypto'
import { createError } from 'h3'

const MAX_IN_FLIGHT = 4
let inFlight = 0
const HASH_SHAPE = /^scrypt:([0-9a-f]{32}):([0-9a-f]{128})$/i
const DUMMY_SALT = Buffer.alloc(16)
const DUMMY_HASH = Buffer.alloc(64)

/** Unknown/malformed accounts pay the same KDF cost without blocking the event loop.
 * Bound the worker-pool queue even under distributed invalid-login traffic. */
export async function verifyLoginPassword(password: string, stored: unknown) {
  if (inFlight >= MAX_IN_FLIGHT) {
    throw createError({ statusCode: 429, statusMessage: 'Too many authentication attempts. Try again later.' })
  }
  const match = typeof stored === 'string' ? HASH_SHAPE.exec(stored) : null
  const salt = match ? Buffer.from(match[1], 'hex') : DUMMY_SALT
  const expected = match ? Buffer.from(match[2], 'hex') : DUMMY_HASH
  inFlight++
  try {
    const actual = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, (error, derived) => error ? reject(error) : resolve(derived))
    })
    const same = timingSafeEqual(actual, expected)
    return Boolean(match) && same
  } finally {
    inFlight--
  }
}
