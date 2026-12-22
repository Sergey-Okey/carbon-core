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

test('server pull timer deploys only a verified exact stable revision without GitHub secrets', async () => {
  const script = (await read('deploy/production-deploy-poll.sh')).toString('utf8')
  const timer = (await read('deploy/cof-deploy-poll.timer')).toString('utf8')
  const service = (await read('deploy/cof-deploy-poll.service')).toString('utf8')
  assert.match(script, /refs\/heads\/stable/)
  assert.match(script, /head_sha=\$sha&status=success/)
  assert.match(script, /head_sha===expected/)
  assert.match(script, /head_repository\?\.full_name==="Sergey-Okey\/carbon-core"/)
  assert.match(script, /name==="quality"&&x.status==="completed"&&x.conclusion==="success"/)
  assert.match(script, /exec "\$launcher" "\$sha"/)
  assert.doesNotMatch(script, /GH_TOKEN|Authorization:|COF_DEPLOY_SSH_KEY/)
  assert.match(timer, /OnUnitInactiveSec=3min/)
  assert.match(service, /Type=oneshot/)
  const { spawnSync } = await import('node:child_process')
  const code = [...script.matchAll(/node -e '([\s\S]*?)'/g)].map(m => m[1])
  assert.equal(code.length, 2)
  const sha = 'a'.repeat(40)
  const ok = { id: 123, head_sha: sha, head_branch: 'stable', event: 'push', status: 'completed', conclusion: 'success', head_repository: { full_name: 'Sergey-Okey/carbon-core' } }
  function parseRun(run) {
    return spawnSync(process.execPath, ['-e', code[0], sha], { input: JSON.stringify({ workflow_runs: [run] }), encoding: 'utf8' }).stdout
  }
  assert.equal(parseRun(ok), '123')
  for (const bad of [{ head_sha: 'b'.repeat(40) }, { head_branch: 'main' }, { event: 'pull_request' }, { conclusion: 'failure' }, { head_repository: { full_name: 'other/repo' } }]) assert.equal(parseRun({...ok, ...bad}), '')
  function parseJobs(jobs) {
    return spawnSync(process.execPath, ['-e', code[1]], { input: JSON.stringify({jobs}), encoding: 'utf8' }).status
  }
  assert.equal(parseJobs([{name:'quality', status:'completed', conclusion:'success'}]), 0)
  assert.equal(parseJobs([{name:'quality', status:'completed', conclusion:'failure'}]), 1)
  assert.equal(parseJobs([{name:'deploy', status:'completed', conclusion:'success'}]), 1)
})
