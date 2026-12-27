import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('test history runner executes top-level Node tests, not component/e2e specs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cof-test-history-'))
  try {
    await mkdir(join(root, 'scripts'))
    await mkdir(join(root, 'tests', 'unit'), { recursive: true })
    await mkdir(join(root, 'tests', 'e2e'), { recursive: true })
    await cp(new URL('../scripts/tests-run.mjs', import.meta.url), join(root, 'scripts', 'tests-run.mjs'))
    await writeFile(join(root, 'tests', 'sample.test.mjs'), `import test from 'node:test'\ntest('passes', () => {})\ntest.skip('skipped', () => {})\n`)
    await writeFile(join(root, 'tests', 'unit', 'excluded.spec.ts'), 'throw new Error("Unit spec must not run here")')
    await writeFile(join(root, 'tests', 'e2e', 'excluded.spec.ts'), 'throw new Error("E2E spec must not run here")')
    const child = spawnSync(process.execPath, [join(root, 'scripts', 'tests-run.mjs')], {
      cwd: root,
      encoding: 'utf8',
      timeout: 30_000,
      // A child Node test invocation must not inherit the parent's test-runner context.
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT')),
    })
    assert.equal(child.status, 0, child.stderr || child.stdout)
    const record = JSON.parse((await readFile(join(root, 'tests', 'runs.jsonl'), 'utf8')).trim())
    assert.equal(record.ok, true)
    assert.equal(record.tests, 2)
    assert.equal(record.pass, 1)
    assert.equal(record.fail, 0)
    assert.equal(record.skipped, 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
