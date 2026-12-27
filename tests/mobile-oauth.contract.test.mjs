import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const flat = async (relativePath) => (await read(relativePath)).replace(/\s+/g, ' ')

test('mobile oauth start marks the state cookie with the mobile client', async () => {
  const oauth = await flat('server/utils/oauth.ts')
  assert.match(oauth, /export type OAuthClient = 'web' \| 'mobile'/)
  assert.match(oauth, /`\$\{provider\}:\$\{state\}:\$\{termsVersion\}:\$\{client\}`/)
  assert.match(oauth, /export function readOAuthClient/)

  const start = await flat('server/api/auth/[provider].get.ts')
  assert.match(start, /query\.client === 'mobile' \? 'mobile' : 'web'/)
  assert.match(start, /createAuthorizationUrl\(event, provider, termsVersion, client\)/)
})

test('mobile oauth hands a short-lived token back to the app', async () => {
  const oauth = await flat('server/utils/oauth.ts')
  assert.match(oauth, /export const MOBILE_OAUTH_REDIRECT = 'cofboard:\/\/auth-callback'/)
  assert.match(oauth, /const handoffTtlSeconds = 120/)
  assert.match(oauth, /export function createMobileHandoffToken/)
  assert.match(oauth, /export function readMobileHandoffToken/)
  assert.match(oauth, /parsed\.purpose !== handoffPurpose/)
  assert.match(oauth, /parsed\.expiresAt \* 1000 <= Date\.now\(\)/)

  const callback = await flat('server/api/auth/[provider]/callback.get.ts')
  assert.match(callback, /if \(authorizedClient === 'mobile'\) \{/)
  assert.match(callback, /createMobileHandoffToken\(\s*user, \(await getAccountSessionVersion\(user\.id\)\) \?\? 0\s*\)/)
  assert.match(callback, /mobileOAuthRedirect\(\{ handoff, provider \}\)/)
  assert.match(callback, /mobileOAuthRedirect\(\{ error: reason \}\)/)
  assert.match(
    callback,
    /setOAuthSession\(event, user, \(await getAccountSessionVersion\(user\.id\)\) \?\? 0\s*\)/,
    'the web path must keep issuing the cookie session'
  )
})

test('handoff exchange issues a bearer session with the current version', async () => {
  const endpoint = await flat('server/api/auth/mobile-oauth.post.ts')
  assert.match(endpoint, /enforceRateLimit\(event, 'mobile-oauth'/)
  assert.match(endpoint, /readMobileHandoffToken\(handoff\)/)
  assert.match(endpoint, /getAccountById\(session\.id\)/)
  assert.match(endpoint, /const version = await getAccountSessionVersion\(user\.id\)/)
  assert.match(endpoint, /matchesSessionVersion\(session\.sv, version\)/)
  assert.match(endpoint, /session: sessionTokenFor\(user, version\)/)
  assert.match(endpoint, /statusCode: 401/)
})

test('providers endpoint publishes the turnstile site key for the app', async () => {
  const endpoint = await flat('server/api/auth/providers.get.ts')
  assert.match(endpoint, /getOAuthProviders\(\)/)
  assert.match(endpoint, /turnstileSiteKey: getPublicSiteKey\(\)/)
})
