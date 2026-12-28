import { spawn } from 'node:child_process'
import { resolveDevOptions } from './dev-options.mjs'

// Current Nuxt chooses a private socket/pipe per process. Never delete a
// guessed shared temp socket: another development workspace may own it.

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
  const { port, host, forceClean } = resolveDevOptions(process.argv.slice(2), process.env)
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
      host,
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
