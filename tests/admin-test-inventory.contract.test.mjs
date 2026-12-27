import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('admin separates static test inventory from local Node run counts and skips', async () => {
  const [section, console, manifest] = await Promise.all([
    readFile(new URL('../components/admin/sections/QualitySection.vue', import.meta.url), 'utf8'),
    readFile(new URL('../composables/useAdminConsole.ts', import.meta.url), 'utf8'),
    readFile(new URL('../scripts/tests-manifest.mjs', import.meta.url), 'utf8'),
  ])
  assert.match(section, /Инвентарь: файлов \{\{ totalFiles \}\} · найдено объявлений тестов \{\{ totalCases \}\}/)
  assert.match(section, /Зоны инвентаря/)
  assert.match(section, /\$\{zone\.files\} файлов \/ \$\{zone\.cases\} объявлений/)
  assert.match(section, /последний Node-прогон · отдельно от инвентаря/)
  assert.match(console, /пройдено \$\{run\.pass\} из \$\{run\.tests\} · ошибок \$\{run\.fail\} · пропущено \$\{run\.skipped\}/)
  assert.match(manifest, /найденных объявлений тестов/)
})
