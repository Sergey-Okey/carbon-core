import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('fatal Nuxt errors render ErrorDocPage instead of a blank screen', async () => {
  const errorPage = await read('error.vue')
  assert.match(errorPage, /<ErrorDocPage/)
  assert.match(errorPage, /statusCode/)
  assert.match(errorPage, /docs\[500\]/)
  assert.match(errorPage, /primary-action/)
})

test('backup restore API imports server utils from the nested route folder', async () => {
  const restore = await read('server/api/backup/restore.post.ts')
  assert.match(restore, /from '\.\.\/\.\.\/utils\/authStorage'/)
  assert.match(restore, /from '\.\.\/\.\.\/utils\/backupStorage'/)
  assert.match(restore, /from '\.\.\/\.\.\/utils\/oauth'/)
  assert.match(restore, /from '\.\.\/\.\.\/utils\/syncStorage'/)
  assert.doesNotMatch(restore, /from '\.\.\/utils\//)
})
