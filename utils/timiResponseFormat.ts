// Model output is text, never HTML. Only these formatting tokens are interpreted.
export type TimiTextPart = { text: string; kind: 'text' | 'bold' | 'italic' | 'code' | 'link'; href?: string }
export type TimiCalloutKind = 'NOTE' | 'TIP' | 'IMPORTANT' | 'CAUTION' | 'SUCCESS'
export type TimiResponseBlock = {
  kind: 'heading' | 'paragraph' | 'list' | 'ordered' | 'callout' | 'code' | 'separator' | 'table'
  lines: TimiTextPart[][]
  level?: number
  start?: number
  callout?: TimiCalloutKind
  title?: string
  columns?: TimiTextPart[][]
  rows?: TimiTextPart[][][]
}

export function verifiedTimiUrl(raw: string, allowed: ReadonlySet<string>): string | undefined {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.username && !url.password && allowed.has(url.href) ? url.href : undefined
  } catch { return undefined }
}

export function timiTextParts(value: string, allowed: ReadonlySet<string>): TimiTextPart[] {
  const pattern = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/gu
  const parts: TimiTextPart[] = []
  let cursor = 0
  for (const match of value.matchAll(pattern)) {
    const index = match.index
    if (index > cursor) parts.push({ kind: 'text', text: value.slice(cursor, index) })
    if (match[1]) parts.push({ kind: 'bold', text: match[1] })
    else if (match[2]) parts.push({ kind: 'italic', text: match[2] })
    else if (match[3]) parts.push({ kind: 'code', text: match[3] })
    else {
      const href = verifiedTimiUrl(match[5], allowed)
      // Keep the readable label, but never make a model-invented URL clickable.
      parts.push(href ? { kind: 'link', text: match[4], href } : { kind: 'text', text: match[4] })
    }
    cursor = index + match[0].length
  }
  if (cursor < value.length) parts.push({ kind: 'text', text: value.slice(cursor) })
  return parts
}

function tableCells(raw: string): string[] {
  const line = raw.trim()
  if (!line.includes('|')) return []
  return line.replace(/^\|/u, '').replace(/(?<!\\)\|$/u, '').split(/(?<!\\)\|/u).map(cell => cell.trim().replace(/\\\|/gu, '|'))
}

// Icons are semantic, not generated markup. Leave unknown or emoji headings alone.
export function timiHeadingIcon(text: string): string | undefined {
  if (/\p{Extended_Pictographic}/u.test(text)) return undefined
  const meanings: [RegExp, string][] = [
    [/погод|температур|weather/iu, 'cloud'],
    [/бюджет|стоимост|финанс|доход|расход|budget/iu, 'wallet'],
    [/риск|опасност|предупреждени|risk/iu, 'shield'],
    [/сравнен|аналитик|статистик|прогресс|comparison/iu, 'chart'],
    [/следующ.*шаг|порядок|план|steps/iu, 'list'],
    [/время|срок|расписан|календар|schedule/iu, 'calendar'],
    [/итог|вывод|результат|conclusion/iu, 'check'],
    [/цель|приоритет|goal/iu, 'target'],
  ]
  return meanings.find(([pattern]) => pattern.test(text))?.[1]
}

export function parseTimiResponse(text: string, sourceUrls: readonly string[] = []): TimiResponseBlock[] {
  const allowed = new Set(sourceUrls.flatMap(raw => {
    try { return [new URL(raw).href] } catch { return [] }
  }))
  const blocks: TimiResponseBlock[] = []
  let paragraph: string[] = []
  const parts = (line: string) => timiTextParts(line, allowed)
  const flush = () => {
    if (!paragraph.length) return
    // Models sometimes return a single very long wall of sentences. Give it
    // readable paragraph rhythm without adding, rewriting or omitting words.
    const value = paragraph.join('\n')
    if (value.length < 420) blocks.push({ kind: 'paragraph', lines: [parts(value)] })
    else {
      const sentences = typeof Intl.Segmenter === 'function'
        ? [...new Intl.Segmenter('ru', { granularity: 'sentence' }).segment(value)].map(item => item.segment)
        : value.split(/(?<=[.!?…])\s+(?=[А-ЯЁA-Z«])/u).map((sentence, index) => index ? ' ' + sentence : sentence)
      let chunk = ''
      for (const sentence of sentences) {
        if (chunk.trim().length >= 240 && chunk.length + sentence.length > 420) {
          blocks.push({ kind: 'paragraph', lines: [parts(chunk.trim())] })
          chunk = ''
        }
        chunk += sentence
      }
      if (chunk.trim()) blocks.push({ kind: 'paragraph', lines: [parts(chunk.trim())] })
    }
    paragraph = []
  }
  const lines = text.split(/\r?\n/u)
  for (let index = 0; index < lines.length; index++) {
    // Limit semantic nodes; never drop the rest of the response.
    if (blocks.length >= 100) {
      flush()
      blocks.push({ kind: 'paragraph', lines: [[{ kind: 'text', text: lines.slice(index).join('\n') }]] })
      break
    }
    const line = lines[index].trim()
    if (!line) { flush(); continue }
    // Fenced code remains inert text; fences never leak into the transcript.
    const fence = line.match(/^(?:`{3,}|~{3,})(?:[a-z\d_+.-]+)?$/iu)
    if (fence) {
      flush()
      const body: string[] = []
      const marker = line[0]
      while (index + 1 < lines.length) {
        index++
        if (lines[index].trim().match(marker === '`' ? /^`{3,}$/u : /^~{3,}$/u)) break
        body.push(lines[index])
      }
      blocks.push({ kind: 'code', lines: [[{ kind: 'text', text: body.join('\n') }]] })
      continue
    }
    const columns = tableCells(line)
    const underline = tableCells(lines[index + 1] ?? '')
    if (columns.length >= 2 && columns.length <= 6 && underline.length === columns.length && underline.every(cell => /^:?-{3,}:?$/u.test(cell))) {
      flush()
      const rows: TimiTextPart[][][] = []
      index++
      while (index + 1 < lines.length) {
        const row = tableCells(lines[index + 1])
        if (row.length !== columns.length || rows.length >= 50) break
        rows.push(row.map(parts))
        index++
      }
      blocks.push({ kind: 'table', lines: [], columns: columns.map(parts), rows })
      continue
    }
    if (/^(?:-{3,}|\*{3,}|_{3,})$/u.test(line)) {
      flush()
      blocks.push({ kind: 'separator', lines: [] })
      continue
    }
    const callout = line.match(/^>\s*\[!(NOTE|TIP|IMPORTANT|CAUTION|SUCCESS)\](?:\s+(.+))?$/u)
    if (callout) {
      flush()
      const body: string[] = []
      while (index + 1 < lines.length && /^>\s?/u.test(lines[index + 1].trim())) {
        index++
        body.push(lines[index].trim().replace(/^>\s?/u, ''))
      }
      if (body.length || callout[2]) blocks.push({
        kind: 'callout', callout: callout[1] as TimiCalloutKind, title: callout[2],
        lines: body.length ? [parts(body.join('\n'))] : [],
      })
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/u)
    if (heading) { flush(); blocks.push({ kind: 'heading', level: heading[1].length, lines: [parts(heading[2])] }); continue }
    // Bold-only short section labels are common in plain model replies.
    const boldHeading = line.match(/^\*\*([^*\n]{1,90})\*\*$/u)
    if (boldHeading && !/[.!?…]$/u.test(boldHeading[1]) && (index === 0 || !lines[index - 1].trim())) {
      flush()
      blocks.push({ kind: 'heading', level: 3, lines: [parts(boldHeading[1])] })
      continue
    }
    const list = line.match(/^(?:[-*•]\s+|(\d+)[.)]\s+)(.+)$/u)
    if (list) {
      flush()
      const kind = list[1] ? 'ordered' : 'list'
      const parsed = Number(list[1])
      const start = kind === 'ordered' && Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 99999 ? parsed : undefined
      const last = blocks.at(-1)
      if (last?.kind === kind && (kind === 'list' || start === (last.start ?? 1) + last.lines.length)) last.lines.push(parts(list[2]))
      else blocks.push({ kind, start, lines: [parts(list[2])] })
      continue
    }
    paragraph.push(line)
  }
  flush()
  return blocks
}


// The structured question in a choice list is the canonical question.
// Keep warnings, context, links and other substantive answer text intact.
export function timiChoiceContext(
  text: string,
  question: string | null | undefined,
  visibleOptions?: readonly { label: string }[],
): string {
  if (!question?.trim() || !text.trim()) return text
  // Only strip a complete, exact duplicate of the visible menu. Preserve
  // numbered advice, incomplete matches, code examples and past/closed menus.
  const optionText = (value: string) => value.trim().replace(/^\*\*(.+)\*\*$/u, '$1')
    .replace(/\s+/gu, ' ').toLocaleLowerCase('ru')
  const labels = visibleOptions?.map(option => optionText(option.label)) ?? []
  if (labels.length >= 2 && labels.every(Boolean)) {
    const lines = text.split(/\r?\n/u)
    const preserved: string[] = []
    let fence = ''
    for (let index = 0; index < lines.length; index++) {
      const marker = lines[index]!.trim().match(/^(`{3,}|~{3,})/u)?.[1]?.[0]
      if (marker) {
        if (!fence) fence = marker
        else if (fence === marker) fence = ''
        preserved.push(lines[index]!)
        continue
      }
      const numbered = /^\s*1[.)]\s+/u.test(lines[index]!)
      const duplicate = !fence && labels.every((label, offset) => {
        const next = lines[index + offset]
        if (next === undefined) return false
        const item = numbered
          ? next.match(/^\s*(\d{1,2})[.)]\s+(.+)$/u)
          : next.match(/^\s*([-*•])\s+(.+)$/u)
        return !!item && (!numbered || Number(item[1]) === offset + 1) && optionText(item[2]!) === label
      })
      if (duplicate) index += labels.length - 1
      else preserved.push(lines[index]!)
    }
    text = preserved.join('\n')
  }
  const normalize = (value: string) => value.toLocaleLowerCase('ru')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const canonical = normalize(question)
  if (!canonical) return text
  const segments = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('ru', { granularity: 'sentence' }).segment(text)].map(item => item.segment)
    : text.split(/(?<=[.!?…])(?=\s)/u)
  return segments.filter(segment => {
    const normalized = normalize(segment)
    const withoutLeadIn = normalized.replace(/^(?:уточни|уточните|скажи|скажите|подскажи|подскажите)(?: пожалуйста)? /u, '')
    if (withoutLeadIn === canonical || normalized === canonical) return false
    return !/^(?:можно |вы можете )?выб(?:рать|ерите) (?:один из )?вариант(?:а|ов)?(?: ниже)?(?: или напи(?:сать|шите) свой(?: вариант)?)?$/u.test(normalized)
  }).join('').trim()
}
