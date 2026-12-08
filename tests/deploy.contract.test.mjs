import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath))

test('deploy shell scripts stay LF-only so bash pipefail works on the VPS', async () => {
  const scripts = [
    'deploy/deploy-from-git.sh',
    'deploy/setup-server-git.sh',
  ]

  for (const relativePath of scripts) {
    const buf = await read(relativePath)
    assert.equal(
      buf.includes(0x0d),
      false,
      `${relativePath} must not contain CR (CRLF breaks set -o pipefail on Linux)`
    )
    const text = buf.toString('utf8')
    assert.match(text, /^#!\/usr\/bin\/env bash/m)
    assert.match(text, /set -euo pipefail/)
  }
})

test('deploy-from-git hardens the 2G VPS build path', async () => {
  const script = (await read('deploy/deploy-from-git.sh')).toString('utf8')
  assert.match(script, /ensure_swap|swapon/)
  assert.match(script, /warp-svc/)
  assert.match(script, /max-old-space-size/)
  assert.match(script, /normalize_script_crlf|sed -i 's\/\\r\$\/\/'/)
  assert.match(script, /install -m 755 .*deploy-from-git\.sh/)
  assert.match(script, /api\/health/)
  assert.match(script, /npm run build/)
  assert.doesNotMatch(script, /^\s*npm install --omit=dev/m)
})

test('webhook listener strips CRLF before running the deploy script', async () => {
  const listener = (await read('deploy/webhook-listener.mjs')).toString('utf8')
  assert.match(listener, /replace\(\/\\r\\n\/g/)
  assert.match(listener, /writeFileSync\(tmp/)
  assert.match(listener, /spawn\('bash', \[tmp\]/)
  assert.match(listener, /COF_DEPLOY_SCRIPT/)
})

test('gitattributes forces LF for deploy shell scripts', async () => {
  const attrs = (await read('.gitattributes')).toString('utf8')
  assert.match(attrs, /\*\.sh text eol=lf/)
  assert.match(attrs, /deploy\/\*\*\/\*\.sh text eol=lf/)
})
