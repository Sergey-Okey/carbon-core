import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import os from 'node:os'

const args = process.argv.slice(2)
const portArg = args.find((arg) => /^\d+$/.test(arg))
const port = portArg || '3000'
const forceClean = args.includes('--clean') || process.env.COF_CLEAN === '1'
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

function runNuxtCleanup() {
  return new Promise((resolve, reject) => {
    const cleanup = spawn(
      process.execPath,
      ['node_modules/nuxt/bin/nuxt.mjs', 'cleanup'],
      {
        stdio: 'inherit',
        env: { ...process.env, FORCE_COLOR: '1' },
      }
    )
    cleanup.on('error', reject)
    cleanup.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`nuxt cleanup exited with code ${code ?? 1}`))
    })
  })
}

async function startDev() {
  if (forceClean) {
    console.info('[cof] очищаю .nuxt и кэши Vite (--clean / COF_CLEAN=1)')
    await runNuxtCleanup()
  }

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

  dev.on('error', (error) => {
    console.error('[cof] не удалось запустить nuxt dev:', error)
    process.exit(1)
  })
  dev.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal)
    else process.exit(code ?? 1)
  })
}

startDev().catch((error) => {
  console.error('[cof]', error instanceof Error ? error.message : error)
  process.exit(1)
})
