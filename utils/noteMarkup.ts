const CHECK_RE = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/
const UL_RE = /^(\s*)[-*+]\s+(.*)$/
const OL_RE = /^(\s*)(\d+)\.\s+(.*)$/

export function escapeNoteHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatInline(value: string) {
  return escapeNoteHtml(value)
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1<em>$2</em>')
}

function indentOf(spaces: string) {
  return Math.floor(spaces.length / 2)
}

type ListKind = 'ul' | 'ol' | 'check'

function openList(kind: ListKind) {
  if (kind === 'ol') return '<ol>'
  if (kind === 'check') return '<ul data-note="check">'
  return '<ul>'
}

function closeList(kind: ListKind) {
  return kind === 'ol' ? '</ol>' : '</ul>'
}

function checkMark() {
  return '<span class="note-check" contenteditable="false" aria-hidden="true"></span>'
}

export function noteToHtml(source: string) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  let html = ''
  const stack: ListKind[] = []
  let openLi = 0

  function closeItemsTo(indent: number) {
    while (openLi > indent) {
      html += '</li>'
      openLi -= 1
    }
  }

  function closeListsTo(indent: number) {
    closeItemsTo(indent)
    while (stack.length > indent + 1) {
      html += closeList(stack.pop() as ListKind)
    }
    if (indent < 0) {
      closeItemsTo(-1)
      while (stack.length) html += closeList(stack.pop() as ListKind)
    }
  }

  function ensureList(kind: ListKind, indent: number) {
    closeListsTo(indent - 1)
    closeItemsTo(indent)
    if (stack.length === indent) {
      html += openList(kind)
      stack.push(kind)
      return
    }
    if (stack[indent] !== kind) {
      html += closeList(stack[indent])
      stack[indent] = kind
      html += openList(kind)
    }
  }

  for (const raw of lines) {
    const check = raw.match(CHECK_RE)
    const ul = !check ? raw.match(UL_RE) : null
    const ol = !check && !ul ? raw.match(OL_RE) : null

    if (check || ul || ol) {
      const spaces = (check || ul || ol)?.[1] || ''
      const indent = indentOf(spaces)
      const kind: ListKind = check ? 'check' : ol ? 'ol' : 'ul'
      const text = check ? check[3] : ul ? ul[2] : ol?.[3] || ''
      ensureList(kind, indent)
      if (kind === 'check') {
        const checked = check?.[2]?.toLowerCase() === 'x'
        html += `<li data-checked="${checked ? 'true' : 'false'}">${checkMark()}${formatInline(text)}`
      } else {
        html += `<li>${formatInline(text)}`
      }
      openLi = indent + 1
      continue
    }

    closeListsTo(-1)
    if (!raw.trim()) continue
    html += `<p>${formatInline(raw)}</p>`
  }

  closeListsTo(-1)
  return html
}

export function noteToPlain(source: string) {
  return source
    .replace(/^\s*[-*+]\s+\[(?: |x|X)\]\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function noteIsEmpty(source?: string | null) {
  return !noteToPlain(source || '')
}

function fontWeightBold(value: string) {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'bold' || normalized === 'bolder') return true
  const numeric = Number.parseInt(normalized, 10)
  return Number.isFinite(numeric) && numeric >= 600
}

function looksBold(el: HTMLElement) {
  if (el.tagName === 'STRONG' || el.tagName === 'B') return true
  if (el.style.fontWeight && fontWeightBold(el.style.fontWeight)) return true
  const attr = el.getAttribute('style') || ''
  return /font-weight\s*:\s*(bold|bolder|[6-9]00)/i.test(attr)
}

function looksItalic(el: HTMLElement) {
  if (el.tagName === 'EM' || el.tagName === 'I') return true
  if (el.style.fontStyle === 'italic' || el.style.fontStyle === 'oblique') return true
  const attr = el.getAttribute('style') || ''
  return /font-style\s*:\s*(italic|oblique)/i.test(attr)
}

function wrapMarkers(text: string, bold: boolean, italic: boolean) {
  if (!text) return ''
  let core = text
  let hadBold = false
  let hadItalic = false
  const triple = core.match(/^\*\*\*(.+)\*\*\*$/s)
  if (triple) {
    hadBold = true
    hadItalic = true
    core = triple[1]
  } else {
    const boldOnly = core.match(/^\*\*(.+)\*\*$/s)
    if (boldOnly) {
      hadBold = true
      core = boldOnly[1]
    } else {
      const italicOnly = core.match(/^\*(.+)\*$/s)
      if (italicOnly) {
        hadItalic = true
        core = italicOnly[1]
      }
    }
  }
  const nextBold = bold || hadBold
  const nextItalic = italic || hadItalic
  if (nextBold && nextItalic) return `***${core}***`
  if (nextBold) return `**${core}**`
  if (nextItalic) return `*${core}*`
  return core
}

function inlineFromNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || ''
  if (!(node instanceof HTMLElement)) return ''
  if (node.tagName === 'BR') return ''
  if (node.tagName === 'SPAN' && node.classList.contains('note-check')) return ''
  const inner = [...node.childNodes].map(inlineFromNode).join('')
  return wrapMarkers(inner, looksBold(node), looksItalic(node))
}

function liText(li: HTMLElement) {
  let text = ''
  for (const child of li.childNodes) {
    if (child instanceof HTMLElement && (child.tagName === 'UL' || child.tagName === 'OL')) continue
    text += inlineFromNode(child)
  }
  return text.replace(/\s+/g, ' ').trim()
}

function serializeList(list: HTMLElement, indent: number): string {
  const pad = '  '.repeat(indent)
  const kind: ListKind =
    list.getAttribute('data-note') === 'check'
      ? 'check'
      : list.tagName === 'OL'
        ? 'ol'
        : 'ul'
  const lines: string[] = []
  let index = 1
  for (const child of list.children) {
    if (!(child instanceof HTMLElement) || child.tagName !== 'LI') continue
    const text = liText(child)
    const prefix =
      kind === 'ol'
        ? `${index}. `
        : kind === 'check'
          ? `- [${child.getAttribute('data-checked') === 'true' ? 'x' : ' '}] `
          : '- '
    lines.push(`${pad}${prefix}${text}`)
    for (const nested of child.children) {
      if (nested instanceof HTMLElement && (nested.tagName === 'UL' || nested.tagName === 'OL')) {
        const nestedText = serializeList(nested, indent + 1)
        if (nestedText) lines.push(nestedText)
      }
    }
    index += 1
  }
  return lines.join('\n')
}

function serializeBlocks(nodes: Node[]): string {
  const parts: string[] = []
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim()
      if (text) parts.push(text)
      continue
    }
    if (!(node instanceof HTMLElement)) continue
    const tag = node.tagName
    if (tag === 'UL' || tag === 'OL') {
      const list = serializeList(node, 0)
      if (list) parts.push(list)
      continue
    }
    if (tag === 'P' || tag === 'DIV') {
      const nestedLists = [...node.childNodes].filter(
        (child) => child instanceof HTMLElement && (child.tagName === 'UL' || child.tagName === 'OL')
      )
      const text = inlineFromNode(node).replace(/\s+/g, ' ').trim()
      if (text) parts.push(text)
      if (nestedLists.length) parts.push(serializeBlocks(nestedLists))
      continue
    }
    parts.push(serializeBlocks([...node.childNodes]))
  }
  return parts
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function htmlToNote(html: string) {
  if (typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(`<div id="note-root">${html}</div>`, 'text/html')
  const root = doc.getElementById('note-root')
  if (!root) return ''
  return serializeBlocks([...root.childNodes])
}
