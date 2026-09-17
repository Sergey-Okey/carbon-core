#!/usr/bin/env node
/**
 * Bring up local Postgres (Docker) and print the DATABASE_URL to use in .env.
 * Shared-board tables are created automatically by the Nitro plugin on app start.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const envPath = resolve(root, '.env')
const localUrl = 'postgresql://cof:cof_local_dev@127.0.0.1:5432/cof'

function run(command, args) {
  return spawnSync(command, args, { cwd: root, encoding: 'utf8', shell: true })
}

const docker = run('docker', ['version', '--format', '{{.Server.Version}}'])
if (docker.status !== 0) {
  console.error('Docker daemon is not running. Start Docker Desktop, then retry: npm run db:up')
  console.error(docker.stderr || docker.stdout || '')
  process.exit(1)
}

const up = run('docker', ['compose', 'up', '-d', 'postgres'])
if (up.status !== 0) {
  console.error(up.stderr || up.stdout || 'docker compose failed')
  process.exit(1)
}

let ready = false
for (let i = 0; i < 30; i += 1) {
  const probe = run('docker', [
    'compose',
    'exec',
    '-T',
    'postgres',
    'pg_isready',
    '-U',
    'cof',
    '-d',
    'cof',
  ])
  if (probe.status === 0) {
    ready = true
    break
  }
  spawnSync(process.platform === 'win32' ? 'timeout' : 'sleep', process.platform === 'win32' ? ['/t', '1', '/nobreak'] : ['1'], {
    shell: true,
    stdio: 'ignore',
  })
}

if (!ready) {
  console.error('Postgres started but is not ready yet. Wait a few seconds and retry.')
  process.exit(1)
}

if (existsSync(envPath)) {
  let env = readFileSync(envPath, 'utf8')
  if (/^DATABASE_URL=.*/m.test(env)) {
    env = env.replace(/^DATABASE_URL=.*/m, `DATABASE_URL=${localUrl}`)
  } else {
    env = `${env.trimEnd()}\nDATABASE_URL=${localUrl}\n`
  }
  if (!/^AUTH_SESSION_SECRET=.+/m.test(env) || /AUTH_SESSION_SECRET=replace-with/m.test(env)) {
    const secret = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-dev-secret-32`
    if (/^AUTH_SESSION_SECRET=.*/m.test(env)) {
      env = env.replace(/^AUTH_SESSION_SECRET=.*/m, `AUTH_SESSION_SECRET=${secret}`)
    } else {
      env = `${env.trimEnd()}\nAUTH_SESSION_SECRET=${secret}\n`
    }
  }
  writeFileSync(envPath, env.endsWith('\n') ? env : `${env}\n`)
  console.log('Updated .env DATABASE_URL for local Postgres')
} else {
  writeFileSync(
    envPath,
    `DATABASE_URL=${localUrl}\nAUTH_SESSION_SECRET=local-dev-secret-change-me-please-32chars\n`
  )
  console.log('Created .env for local Postgres')
}

console.log('Local database ready:', localUrl)
console.log('Start the app with npm run dev — schema (including shared boards) is created on boot.')
