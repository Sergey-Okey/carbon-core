import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  cleanText,
  codeSignature,
  findCommentRanges,
  findJunk,
  listCodeFiles,
  missingIgnorePatterns,
  onlyWhitespaceChanges,
  stripRanges,
  tidyLines,
} from '../scripts/clean-repo.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const SAMPLES = [
  'utils/dotSphereLoader.ts',
  'scripts/dev-safe.mjs',
  'pages/errordocs/404.vue',
  'assets/styles/tokens/_z-index.scss',
]

const sampleComment = (rel) => {
  if (rel.endsWith('.vue')) return '<!-- пример комментария для проверки стриппера -->'
  if (rel.endsWith('.scss') || rel.endsWith('.sass') || rel.endsWith('.css'))
    return '/* пример комментария для проверки стриппера */'
  return '// пример комментария для проверки стриппера'
}

const annotate = (rel, text) => {
  const comment = sampleComment(rel)
  if (rel.endsWith('.vue')) {
    assert.ok(text.includes('<template>'), `в ${rel} не найден корневой <template>`)
    return text.replace('<template>', `<template>\n  ${comment}`)
  }
  if (rel.endsWith('.scss') || rel.endsWith('.sass') || rel.endsWith('.css'))
    return `${comment}\n${text}`
  return `${comment}\n${text}`
}

test('в дереве нет мусорных и временных файлов', () => {
  const junk = findJunk()
  const list = junk.map((item) => `${item.file} [${item.rule}] ${item.detail}`).join('\n')
  assert.deepEqual(junk, [], `найден мусор:\n${list}`)
})

test('в коде нет комментариев', async () => {
  const withComments = []
  for (const rel of listCodeFiles()) {
    const abs = join(root, rel)
    if (!existsSync(abs)) continue
    const ranges = await findCommentRanges(rel, await readFile(abs, 'utf8'))
    if (ranges.length > 0) withComments.push(`${rel}: ${ranges.length}`)
  }
  const shown = withComments.slice(0, 15).join('\n')
  const tail = withComments.length > 15 ? `\n... и ещё ${withComments.length - 15}` : ''
  assert.deepEqual(withComments, [], `в коде остались комментарии:\n${shown}${tail}`)
})

test('gitignore покрывает скретч-паттерны', () => {
  const gaps = missingIgnorePatterns()
  assert.deepEqual(gaps, [], `в .gitignore нет обязательных строк: ${gaps.join(', ')}`)
})

test('стриппер комментариев не меняет код', async () => {
  for (const rel of SAMPLES) {
    const abs = join(root, rel)
    assert.ok(existsSync(abs), `нет файла-примера ${rel}`)
    const original = await readFile(abs, 'utf8')
    const annotated = annotate(rel, original)
    const ranges = await findCommentRanges(rel, annotated)
    assert.ok(ranges.length > 0, `${rel}: стриппер не увидел добавленный пример комментария`)
    const stripped = stripRanges(annotated, ranges)
    const tidied = tidyLines(stripped.code, stripped.touched)
    assert.equal(
      onlyWhitespaceChanges(stripped.code, tidied),
      true,
      `${rel}: правка вышла за пределы пробелов и пустых строк`,
    )
    assert.deepEqual(await findCommentRanges(rel, tidied), [], `${rel}: комментарий пережил стрипп`)
    assert.equal(
      await codeSignature(rel, annotated),
      await codeSignature(rel, tidied),
      `${rel}: сигнатура кода до и после стриппа разная`,
    )
    assert.equal(
      await codeSignature(rel, tidied),
      await codeSignature(rel, original),
      `${rel}: после стриппа код не совпал с эталонным файлом`,
    )
    const result = await cleanText(rel, annotated)
    assert.equal(result.problem, null, `${rel}: cleanText вернул проблему ${result.problem}`)
    assert.equal(result.changed, true, `${rel}: cleanText не посчитал правку применённой`)
  }
})

test('директивы-комментарии не считаются удаляемыми', async () => {
  const source = [
    '// eslint-disable-next-line no-console',
    'console.log(1)',
    '/* @ts-expect-error проверка типов */',
    'const value = 2',
    '/* eslint-enable no-console */',
  ].join('\n')
  const ranges = await findCommentRanges('sample.mjs', source)
  assert.deepEqual(ranges, [], 'директива ошибочно признана удаляемым комментарием')
  const result = await cleanText('sample.mjs', source)
  assert.equal(result.changed, false, 'cleanText захотел изменить текст с одними директивами')
  assert.equal(result.text, source, 'cleanText изменил текст с одними директивами')
})
