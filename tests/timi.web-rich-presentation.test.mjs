import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { TIMI_INFO_KINDS, normalizeTimiInfoWidgets, infoRatio, infoComparable } = await jiti.import('../shared/timiNativeInfo.ts')
const { readTimiReplyMedia, timiTextWithoutMediaLinks } = await jiti.import('../utils/timiReplyMedia.ts')
const { parseTimiResponse, timiHeadingIcon, timiChoiceContext } = await jiti.import('../utils/timiResponseFormat.ts')

test('all twenty read-only kinds retain only validated content', () => {
  assert.equal(TIMI_INFO_KINDS.length, 20)
  for (const kind of TIMI_INFO_KINDS) {
    const [card] = normalizeTimiInfoWidgets([{kind,title:'Example',items:[{label:'Value',number:5,total:10,unit:'x',actions:['remove']}]}])
    assert.equal(card.kind, kind)
    assert.equal(infoRatio(card.items[0]), 0.5)
    assert.equal(card.items[0].actions, undefined)
  }
  assert.equal(infoRatio({label:'Unknown',value:'50%'}), null)
  assert.equal(infoComparable([{label:'A',number:2,unit:'km'},{label:'B',number:3,unit:'kg'}]), null)
  assert.deepEqual(normalizeTimiInfoWidgets([{kind:'script',title:'Danger',items:[]}]), [])
})
test('inline media only displays exact Wikimedia evidence, deduplicates URLs, rejects query and credentials', () => {
  const url = 'https://commons.wikimedia.org/wiki/File:a.jpg'
  const imageUrl = 'https://upload.wikimedia.org/wikipedia/commons/a/a0/a.jpg'
  const videoUrl = 'https://upload.wikimedia.org/wikipedia/commons/b/b0/b.webm'
  const accepted = readTimiReplyMedia([{url,title:'Photo',imageUrl},{url,title:'Video',videoUrl,poster:imageUrl},{url,imageUrl}])
  assert.deepEqual(accepted.map(m=>m.kind), ['image','video'])
  assert.equal(accepted[1].poster,imageUrl)
  for (const bad of [imageUrl+'?id=private','http://upload.wikimedia.org/a.jpg','https://upload.wikimedia.org.evil.test/a.jpg','https://a:b@upload.wikimedia.org/a.jpg','https://upload.wikimedia.org/x.svg','https://other.example/a.jpg']) {
    assert.deepEqual(readTimiReplyMedia([{url,imageUrl:bad}]),[])
  }
  assert.deepEqual(readTimiReplyMedia([{url:'https://unverified.example/',imageUrl}]),[])
  assert.equal(timiTextWithoutMediaLinks('Intro\n![Photo]('+imageUrl+')\nEnd',accepted),'Intro\nEnd')
})
test('valid markdown tables become semantic cells, while untrusted markup stays text', () => {
  const [table] = parseTimiResponse('| Name | Value |\n| --- | :---: |\n| A | **5** |\n| B | <img> |')
  assert.equal(table.kind,'table')
  assert.equal(table.columns.length,2)
  assert.equal(table.rows.length,2)
  assert.equal(table.rows[0][1][0].kind,'bold')
  assert.equal(table.rows[1][1][0].text,'<img>')
  assert.notEqual(parseTimiResponse('| Name | Value |\n| - | - |')[0].kind,'table')
  assert.equal(timiHeadingIcon('📌 План'),undefined)
})
test('choice question is shown once while warnings and factual context remain', () => {
  const question = 'Что именно очистить?'
  assert.equal(timiChoiceContext('Уточни, что именно очистить. Можно выбрать один из вариантов ниже или написать свой.', question), '')
  assert.equal(timiChoiceContext('Что именно очистить?', question), '')
  assert.equal(timiChoiceContext('Удаление необратимо. Уточни, что именно очистить. Выберите вариант или напишите свой.', question), 'Удаление необратимо.')
  assert.equal(timiChoiceContext('В доске 12 задач. Что именно очистить? Сначала сохраните важные данные.', question), 'В доске 12 задач. Сначала сохраните важные данные.')
  assert.equal(timiChoiceContext('Не удаляйте задачи без резервной копии.', question), 'Не удаляйте задачи без резервной копии.')
  assert.equal(timiChoiceContext('Текст без выбора.', null), 'Текст без выбора.')
})

test('visible structured choices replace only a complete duplicate menu, keeping advice and old closed menus', () => {
  const question = 'Что именно очистить?'
  const choices = [{label:'Только задачи'},{label:'Задачи и привычки'}]
  const text = 'Удаление необратимо.\nЧто именно очистить?\n1. Только задачи\n2. Задачи и привычки\nСначала сохраните важное.'
  assert.equal(timiChoiceContext(text, question, choices), 'Удаление необратимо.\nСначала сохраните важное.')
  assert.match(timiChoiceContext(text, question), /1\. Только задачи/)
  const advice = 'Сначала сделайте копию.\n1. Только задачи с истекшим сроком\n2. Задачи и привычки\nЧто именно очистить?'
  assert.match(timiChoiceContext(advice, question, choices), /1\. Только задачи с истекшим сроком/)
  const fenced = 'Пример текста:\n~~~\n1. Только задачи\n2. Задачи и привычки\n~~~\nЧто именно очистить?'
  assert.match(timiChoiceContext(fenced, question, choices), /1\. Только задачи/)
})
