import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { normalizeReply, extractJson, looksLikeSecret } = await jiti.import(
  '../server/utils/aiProtocol.ts',
)

test('agent protocol keeps only known actions and drops secrets', () => {
  const raw = JSON.stringify({
    message: 'Предлагаю добавить задачу.',
    question: null,
    options: ['сегодня', 'завтра', 'на неделе'],
    actions: [
      { kind: 'createTask', payload: { title: 'Купить молоко', type: 'TASK_DAY' } },
      { kind: 'deleteBoard', payload: { id: 'board-1' } },
      { kind: 'createTask', payload: { title: 'API_KEY=sk-1234567890abcd' } },
      { kind: 'createReward', payload: { title: 'Вечер без экрана' } },
    ],
    memory: ['Любит утренние задачи', 'пароль 1234'],
  })

  const reply = normalizeReply(raw)
  assert.ok(reply, 'валидный ответ должен нормализоваться')
  assert.equal(reply.actions.length, 3, 'секрет и неизвестное действие отброшены')
  assert.equal(reply.actions[0].kind, 'createTask')
  assert.equal(reply.actions[0].payload.title, 'Купить молоко')
  assert.equal(reply.actions[1].kind, 'deleteBoard')
  assert.deepEqual(reply.actions[1].payload, { id: 'board-1' })
  assert.equal(reply.actions[2].kind, 'createReward')
  assert.equal(reply.actions[2].payload.title, 'Вечер без экрана')
  assert.deepEqual(reply.memory, ['Любит утренние задачи'])
  assert.deepEqual(reply.options, [], 'без вопроса вариантов быть не может')
})

test('question and actions are mutually exclusive in one reply', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Предлагаю добавить задачу.',
      question: 'На какой день?',
      options: ['сегодня', 'завтра', 'на неделе'],
      actions: [{ kind: 'createTask', payload: { title: 'Купить молоко', type: 'TASK_DAY' } }],
      memory: [],
    }),
  )

  assert.ok(reply)
  assert.equal(reply.question, 'На какой день?')
  assert.deepEqual(
    reply.options.map((option) => option.label),
    ['сегодня', 'завтра', 'на неделе'],
    'строки остаются рабочим форматом',
  )
  assert.deepEqual(reply.actions, [], 'вопрос глушит действия: сначала ответ, потом мутация')
})

test('options accept objects with icons and drop unknown icons', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Выбери, с чего начать.',
      question: 'С чего начнём?',
      options: [
        { label: 'Разминка', icon: 'flame' },
        { label: 'План на день', icon: 'list' },
        { label: 'Чужое', icon: 'evil' },
        'Старый формат',
      ],
      actions: [],
    }),
  )
  assert.ok(reply)
  assert.equal(reply.options.length, 4)
  assert.equal(reply.options[0].icon, 'flame')
  assert.equal(reply.options[1].icon, 'list')
  assert.equal(reply.options[2].icon, undefined, 'чужую иконку выбрасываем')
  assert.equal(reply.options[3].label, 'Старый формат')
})

test('deleteTask without id is dropped, each delete with id survives', () => {
  const byTitle = normalizeReply(
    JSON.stringify({
      message: 'Удаляю доску',
      question: null,
      options: [],
      actions: [{ kind: 'deleteTask', payload: { title: 'Продукт' } }],
      memory: [],
    }),
  )
  assert.ok(byTitle)
  assert.equal(byTitle.actions.length, 0, 'удаление по названию не проходит')

  const byId = normalizeReply(
    JSON.stringify({
      message: 'Удаляю задачу',
      question: null,
      options: [],
      actions: [{ kind: 'deleteTask', payload: { id: 't1', title: 'игнорируется' } }],
      memory: [],
    }),
  )
  assert.ok(byId)
  assert.deepEqual(byId.actions, [{ kind: 'deleteTask', payload: { id: 't1' } }])

  const many = normalizeReply(
    JSON.stringify({
      message: 'Удаляю всё',
      question: null,
      options: [],
      actions: [
        { kind: 'deleteTask', payload: { id: 't1' } },
        { kind: 'deleteTask', payload: { id: 't2' } },
        { kind: 'deleteTask', payload: { id: 't3' } },
      ],
      memory: [],
    }),
  )
  assert.ok(many)
  assert.deepEqual(
    many.actions,
    [
      { kind: 'deleteTask', payload: { id: 't1' } },
      { kind: 'deleteTask', payload: { id: 't2' } },
      { kind: 'deleteTask', payload: { id: 't3' } },
    ],
    'капа на количество одиночных удалений в ответе нет, порядок и чистка payload сохраняются',
  )
})

test('deleteBoard and deleteMilestone require an id and drop hints', () => {
  const board = normalizeReply(
    JSON.stringify({
      message: 'Удаляю доску',
      question: null,
      options: [],
      actions: [{ kind: 'deleteBoard', payload: { id: 'b1', title: 'Работа', scope: 'all' } }],
      memory: [],
    }),
  )
  assert.ok(board)
  assert.deepEqual(board.actions, [{ kind: 'deleteBoard', payload: { id: 'b1' } }])

  const milestone = normalizeReply(
    JSON.stringify({
      message: 'Удаляю этап',
      question: null,
      options: [],
      actions: [{ kind: 'deleteMilestone', payload: { id: 'm1', name: 'Этап' } }],
      memory: [],
    }),
  )
  assert.ok(milestone)
  assert.deepEqual(milestone.actions, [{ kind: 'deleteMilestone', payload: { id: 'm1' } }])

  const headless = normalizeReply(
    JSON.stringify({
      message: 'Удаляю всё',
      question: null,
      options: [],
      actions: [
        { kind: 'deleteBoard', payload: { title: 'Работа' } },
        { kind: 'deleteMilestone', payload: {} },
      ],
      memory: [],
    }),
  )
  assert.ok(headless)
  assert.deepEqual(headless.actions, [])
})

test('createReminder requires text and a local datetime', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Напомню.',
      question: null,
      options: [],
      actions: [
        { kind: 'createReminder', payload: { text: 'Созвон', at: '2026-11-12T10:00' } },
        { kind: 'createReminder', payload: { title: 'Без времени' } },
        { kind: 'createReminder', payload: { text: 'Плохое время', at: 'завтра' } },
      ],
      memory: [],
    }),
  )
  assert.ok(reply)
  assert.deepEqual(reply.actions, [
    { kind: 'createReminder', payload: { text: 'Созвон', at: '2026-11-12T10:00' } },
  ])
})

test('plans may contain 60 actions and archive far steps', () => {
  const actions = Array.from({ length: 60 }, (_, index) => ({
    kind: 'createTask',
    payload: { title: `Шаг ${index + 1}`, type: 'TASK_MONTH', archived: index >= 3 },
  }))
  const reply = normalizeReply(
    JSON.stringify({ message: 'План', question: null, options: [], actions, memory: [] }),
  )
  assert.ok(reply)
  assert.equal(reply.actions.length, 60, 'план не обрезается на 20 действиях')
  assert.equal(reply.actions[0].payload.archived, undefined)
  assert.equal(reply.actions[2].payload.archived, undefined)
  assert.equal(reply.actions[3].payload.archived, true)
  assert.equal(reply.actions.at(-1).payload.archived, true)
})

test('widget is whitelisted, trimmed and sanitised', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Вот подборка на утро.',
      options: [],
      actions: [],
      widget: {
        kind: 'cards',
        title: 'С чего начать',
        items: [
          { icon: 'flame', label: 'Разминка 10 минут', value: '1' },
          { icon: 'evil', label: 'Вода', hint: 'стакан сразу после подъёма' },
          { label: 'План дня' },
          { icon: 'sparkles', label: 'Лишний пункт' },
          { icon: 'sparkles', label: 'Лишний пункт 2' },
          { icon: 'sparkles', label: 'Лишний пункт 3' },
          { icon: 'sparkles', label: 'Лишний пункт 4' },
          { icon: 'sparkles', label: 'Лишний пункт 5' },
          { icon: 'sparkles', label: 'Лишний пункт 6' },
          { icon: 'sparkles', label: 'Лишний пункт 7' },
        ],
      },
    }),
  )
  assert.ok(reply)
  assert.equal(reply.widget.kind, 'cards')
  assert.equal(reply.widget.title, 'С чего начать')
  assert.equal(reply.widget.items.length, 8, 'больше восьми пунктов не берём')
  assert.equal(reply.widget.items[0].icon, 'flame')
  assert.equal(reply.widget.items[1].icon, undefined, 'неизвестную иконку выбрасываем')
  assert.equal(reply.widget.items[1].hint, 'стакан сразу после подъёма')
})

test('unknown widget kind is rejected', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Обычный ответ.',
      options: [],
      actions: [],
      widget: { kind: 'html', items: [{ label: '<script>alert(1)</script>' }] },
    }),
  )
  assert.ok(reply)
  assert.equal(reply.widget, null)
})

test('technical labels are stripped from the message', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Сегодня задачи: «Дописать виджет» (TASK_DAY) и «Ложиться до 23:00» (TASK_WEEK).',
      question: null,
      options: [],
      actions: [],
      memory: [],
    }),
  )
  assert.ok(reply)
  assert.doesNotMatch(reply.message, /TASK_/)
  assert.match(reply.message, /Дописать виджет/)
  assert.match(reply.message, /Ложиться до 23:00/)
})

test('agent protocol parses fenced json and rejects garbage', () => {
  const fenced = normalizeReply(
    '```json\n{"message":"Готово","question":null,"options":[],"actions":[],"memory":[]}\n```',
  )
  assert.ok(fenced)
  assert.equal(fenced.message, 'Готово')
  assert.equal(fenced.question, null)
  assert.equal(normalizeReply('не json вовсе'), null)
  assert.equal(normalizeReply('{"message":""}'), null, 'пустой ответ не проходит')
  assert.equal(extractJson('prefix {"a":1} suffix').a, 1)
})

test('agent protocol watches for secret-like strings', () => {
  assert.equal(looksLikeSecret('мой пароль 1234'), true)
  assert.equal(looksLikeSecret('sk-abcdef0123456789'), true)
  assert.equal(looksLikeSecret('люблю утренние задачи'), false)
  assert.equal(looksLikeSecret('Уточнить сервис, гарантию и требования к подключению'), false)
  assert.equal(looksLikeSecret('Подключение и включение оборудования'), false)
  assert.equal(looksLikeSecret('ключевой этап проверки'), false)
  assert.equal(looksLikeSecret('ключ доступа'), true)
  assert.equal(looksLikeSecret('API_ключ'), true)
  assert.equal(looksLikeSecret('APIключ'), true)
  assert.equal(looksLikeSecret('Список ключей доступа'), true)
  assert.equal(looksLikeSecret('ключ12345'), true)
})

test('updateMilestone keeps only the three known statuses', () => {
  const reply = normalizeReply(
    JSON.stringify({
      message: 'Обновила этапы.',
      actions: [
        { kind: 'updateMilestone', payload: { id: 'm-1', status: 'completed' } },
        { kind: 'updateMilestone', payload: { id: 'm-2', name: 'Альфа', status: 'готово' } },
        {
          kind: 'updateMilestone',
          payload: { id: 'm-3', name: 'Бета', status: 'x'.repeat(400) },
        },
        { kind: 'updateMilestone', payload: { id: 'm-4', status: 'готово' } },
      ],
    }),
  )

  assert.ok(reply)
  assert.deepEqual(
    reply.actions.map((action) => action.payload),
    [
      { id: 'm-1', status: 'completed' },
      { id: 'm-2', name: 'Альфа' },
      { id: 'm-3', name: 'Бета' },
    ],
    'известный статус проходит, мусор обрезается до пустого и не попадает в правку',
  )
})

test('structured result accepts curated unique icons and legacy text options', async () => {
  const { parseTimiResult, timiResultTool } = await jiti.import('../server/utils/timiResult.ts')
  const { resolveTimiChoiceIcons, TIMI_OPTION_ICON_IDS } = await jiti.import('../shared/timiOptionIcons.ts')
  const args = {
    message: 'Выбери вариант.', question: 'Что важнее?',
    options: [
      { label: 'Бюджет', icon: 'wallet' },
      { label: 'Пошаговый список', icon: 'wallet' },
      { label: 'Изучить рынок', icon: '<svg/onload=alert(1)>' },
      'Завтра',
    ],
    stages: [], search: '', write: 'none', name: '', branch: '',
  }
  const normalized = normalizeReply(parseTimiResult(JSON.stringify(args), 'options', false))
  assert.ok(normalized)
  assert.deepEqual(normalized.options.map(option => option.icon), ['wallet', undefined, undefined, undefined])
  assert.deepEqual(resolveTimiChoiceIcons(normalized.options), ['wallet', 'list', 'search', 'calendar'])
  assert.deepEqual(timiResultTool.function.parameters.properties.options.items.properties.icon.enum, [...TIMI_OPTION_ICON_IDS])
  assert.ok(!parseTimiResult(JSON.stringify({ ...args, options: [{ label: 'Выбрать', icon: 'wallet', html: '<svg>' }, 'Нет'] }), 'options', false))
  const voiced = JSON.parse(parseTimiResult(JSON.stringify(args), 'options', true))
  assert.ok(voiced.message.includes('1. Бюджет'))
  assert.deepEqual(voiced.options, [])
})