#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const unset = process.argv.slice(2).includes('--unset')
const gitArgs = unset
  ? ['config', '--unset', 'core.hooksPath']
  : ['config', 'core.hooksPath', '.githooks']
const description = unset
  ? 'git config --unset core.hooksPath — выключает pre-commit проверку гигиены'
  : 'git config core.hooksPath .githooks — включает pre-commit проверку гигиены на каждом коммите'

console.log(description)
const result = spawnSync('git', gitArgs, { stdio: 'inherit' })
if (result.status === 0) {
  console.log(unset ? 'Готово: хук выключен.' : 'Готово: хук включён.')
} else {
  console.log('git не выполнил команду: проверьте, что запуск идёт внутри git-репозитория')
  process.exitCode = result.status ?? 1
}
