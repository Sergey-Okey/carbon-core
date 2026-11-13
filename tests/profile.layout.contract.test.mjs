import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

function braceBody(source, open) {
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  throw new Error('незакрытая фигурная скобка')
}

function blockBody(source, marker) {
  const start = source.indexOf(marker)
  assert.notEqual(start, -1, `блок ${marker} не найден`)
  return braceBody(source, source.indexOf('{', start))
}

function ruleBody(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`^\\s*${escaped}\\s*\\{`, 'm').exec(source)
  assert.ok(match, `правило ${selector} не найдено`)
  return braceBody(source, source.indexOf('{', match.index))
}

test('мобильный тайл фото растянут на всю ширину карточки', async () => {
  const panel = await read('components/profile/ProfilePanel.vue')
  const mobile = blockBody(panel, '@include mobile')
  const avatar = ruleBody(mobile, '.tile--avatar')

  assert.match(avatar, /justify-self:\s*stretch/, 'тайл фото не растянут по сетке')
  assert.match(avatar, /inline-size:\s*100%/, 'тайл фото не занимает всю ширину карточки')
  assert.doesNotMatch(avatar, /justify-self:\s*center/, 'тайл фото снова центрируется как узкий блок')
  assert.doesNotMatch(avatar, /width:\s*max-content/, 'тайл фото снова сжимается по содержимому')
  assert.match(avatar, /padding:\s*var\(--space-3\)/, 'паддинг тайла фото потерян')
})

test('ширина фото и кнопки удаления считается от карточки, не от вьюпорта', async () => {
  const panel = await read('components/profile/ProfilePanel.vue')
  const mobile = blockBody(panel, '@include mobile')
  const upload = ruleBody(mobile, '.avatar-upload')
  const remove = ruleBody(mobile, '.avatar-remove')

  assert.match(upload, /width:\s*min\(250px,\s*100%\)/, 'фото не ограничено шириной карточки')
  assert.doesNotMatch(upload, /100vw/, 'ширина фото снова считается от вьюпорта')
  assert.match(remove, /max-inline-size:\s*min\(250px,\s*100%\)/, 'кнопка удаления может быть шире фото')
})

test('ID и «Убрать фото» остаются под фото в том же порядке', async () => {
  const panel = await read('components/profile/ProfilePanel.vue')
  const upload = panel.indexOf('class="avatar-upload"')
  const remove = panel.indexOf('class="avatar-remove"')
  const id = panel.indexOf('class="profile-id"')

  assert.ok(upload !== -1 && remove !== -1 && id !== -1, 'состав блока фото изменился')
  assert.ok(upload < remove && remove < id, 'порядок фото, кнопки и ID изменился')
})

test('планшетная сетка фото не тронута', async () => {
  const panel = await read('components/profile/ProfilePanel.vue')
  const tablet = blockBody(panel, '@include tablet')
  const avatar = ruleBody(tablet, '.tile--avatar')
  const upload = ruleBody(tablet, '.avatar-upload')

  assert.match(avatar, /justify-self:\s*start/, 'планшетный тайл фото изменился')
  assert.match(avatar, /width:\s*max-content/, 'планшетный тайл фото изменился')
  assert.match(upload, /width:\s*250px/, 'планшетная ширина фото изменилась')
})

test('habitsDoneToday читает реактивный ключ дня, а не new Date()', async () => {
  const panel = await read('components/profile/ProfilePanel.vue')
  const computedMatch = /const habitsDoneToday = computed\(\(\) => \{[\s\S]*?\n\}\)/.exec(panel)
  assert.ok(computedMatch, 'computed habitsDoneToday не найден')
  const body = computedMatch[0]

  assert.match(panel, /const dayKey = useDayKey\(\)/, 'ProfilePanel не подключил реактивный ключ дня')
  assert.match(
    body,
    /getLocalDateKey\(new Date\(habit\.lastCompletedAt\)\) === dayKey\.value/,
    'сравнение дня привычки не переведено на dayKey.value'
  )
  assert.doesNotMatch(
    body,
    /new Date\(\)/,
    'habitsDoneToday снова вычисляет сегодня через new Date() — после полуночи счётчик не обнулится'
  )
  assert.match(
    panel,
    /import \{[^}]*getLocalDateKey[^}]*\} from '~\/utils\/analyticsMath'/,
    'getLocalDateKey не импортирован из analyticsMath'
  )
})