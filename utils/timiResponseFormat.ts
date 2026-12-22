// Model output is text, never HTML. Only these formatting tokens are interpreted.
export type TimiTextPart = { text: string; kind: 'text' | 'bold' | 'italic' | 'code' | 'link'; href?: string }
export type TimiCalloutKind = 'NOTE' | 'TIP' | 'IMPORTANT' | 'CAUTION' | 'SUCCESS'
export type TimiResponseBlock = {
  kind: 'heading' | 'paragraph' | 'list' | 'ordered' | 'callout'
  lines: TimiTextPart[][]
  level?: number
  callout?: TimiCalloutKind
  title?: string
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

export function parseTimiResponse(text: string, sourceUrls: readonly string[] = []): TimiResponseBlock[] {
  const allowed = new Set(sourceUrls.flatMap(raw => {
    try { return [new URL(raw).href] } catch { return [] }
  }))
  const blocks: TimiResponseBlock[] = []
  let paragraph: string[] = []
  const parts = (line: string) => timiTextParts(line, allowed)
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', lines: [parts(paragraph.join('\n'))] })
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
    const heading = line.match(/^(#{1,3})\s+(.+)$/u)
    if (heading) { flush(); blocks.push({ kind: 'heading', level: heading[1].length, lines: [parts(heading[2])] }); continue }
    const list = line.match(/^(?:[-*•]\s+|\d+[.)]\s+)(.+)$/u)
    if (list) {
      flush()
      const kind = /^\d/u.test(line) ? 'ordered' : 'list'
      const last = blocks.at(-1)
      if (last?.kind === kind) last.lines.push(parts(list[1]))
      else blocks.push({ kind, lines: [parts(list[1])] })
      continue
    }
    paragraph.push(line)
  }
  flush()
  return blocks
}
