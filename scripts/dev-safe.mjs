import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import os from 'node:os'

const port = process.argv[2] || '3000'
const tempDir = os.tmpdir()
const socketCandidates = [
  join(tempDir, 'nuxt-vite-node.sock'),
  join(tempDir, `nuxt-vite-node-${process.env.USER || 'user'}.sock`),
]

for (const file of socketCandidates) {
  if (existsSync(file)) {
    try {
      rmSync(file, { force: true })
      } catch {
        // A stale socket is optional; Nuxt will report a bind failure if it still matters.
      }
  }
}

const child = spawn(
  process.execPath,
  ['node_modules/nuxt/bin/nuxt.mjs', 'cleanup'],
  {
    stdio: 'inherit',
    env: { ...process.env, FORCE_COLOR: '1' },
  }
)

child.on('exit', (code) => {
  if (code !== 0) process.exit(code ?? 1)

  if (process.env.COF_LOCAL_DB !== '1' && process.env.DATABASE_DISABLED !== '1') {
    console.info(
      '[cof] local dev runs without Postgres — sync and shared boards stay on device. Set COF_LOCAL_DB=1 to use DATABASE_URL.'
    )
  }

  const dev = spawn(
    process.execPath,
    [
      'node_modules/nuxt/bin/nuxt.mjs',
      'dev',
      '--host',
      '127.0.0.1',
      '--port',
      port,
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, FORCE_COLOR: '1' },
    }
  )

  dev.on('exit', (exitCode) => process.exit(exitCode ?? 1))
})
