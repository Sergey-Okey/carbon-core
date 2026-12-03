import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('каналы соцсетей описаны один раз и ведут только по https', async () => {
  const registry = await read('utils/socialLinks.ts')
  const urls = [...registry.matchAll(/url: '([^']+)'/g)].map((match) => match[1])

  assert.equal(urls.length, 4, 'каналов ровно четыре')
  for (const url of urls) {
    assert.match(url, /^https:\/\//, `ссылка на http запрещена: ${url}`)
  }

  const ids = [...registry.matchAll(/id: '([a-z]+)'/g)].map((match) => match[1])
  assert.deepEqual(ids, ['telegram', 'instagram', 'tiktok', 'threads'])
})

test('подвалы лендинга и документов показывают одни и те же ссылки', async () => {
  const landing = await read('pages/onboarding.vue')
  const docs = await read('components/base/PublicInfoPage.vue')

  assert.match(landing, /<SocialLinks \/>/)
  assert.match(docs, /<SocialLinks compact \/>/)
})

test('плашка подписки стоит только на лендинге и помнит отказ', async () => {
  const landing = await read('pages/onboarding.vue')
  const prompt = await read('components/base/SocialSubscribePrompt.vue')

  assert.match(landing, /<SocialSubscribePrompt \/>/)
  assert.match(prompt, /SOCIAL_PROMPT_STORAGE_KEY/)
  assert.match(prompt, /localStorage.setItem\(props.storageKey, '1'\)/)
  assert.match(prompt, /consentStatus\.value === 'pending'/, 'пока баннер cookie не закрыт, плашка молчит')
})

test('ссылки на соцсети открываются в новой вкладке без доступа к opener', async () => {
  const links = await read('components/base/SocialLinks.vue')

  assert.match(links, /target="_blank"/)
  assert.match(links, /rel="noopener noreferrer"/)
  assert.match(links, /socialAriaLabel\(channel\)/, 'у каждой иконки есть подпись для скринридера')
})

test('иконки соцсетей берутся из набора проекта, третий набор не подключён', async () => {
  const links = await read('components/base/SocialLinks.vue')
  const pkg = await read('package.json')

  assert.match(links, /from '@phosphor-icons\/vue'/)
  assert.doesNotMatch(links, /react-icons|font-awesome|simple-icons|bootstrap-icons/)
  assert.doesNotMatch(pkg, /"simple-icons"|"@icons-pack"/)
})
