#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const LANG_BY_EXT = {
  '.ts': 'js',
  '.mts': 'js',
  '.cts': 'js',
  '.tsx': 'js',
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.scss': 'css',
  '.sass': 'css',
  '.css': 'css',
  '.vue': 'vue',
}

const SKIP_DIRS = new Set([
  '.git',
  '.githooks',
  '.idea',
  '.output.prev',
  '.qoder',
  '.vscode',
  'deploy',
  'node_modules',
  'public',
])

const SKIP_DIR_PREFIXES = ['.build-temp', '.nuxt', '.output', '.tmp']

const TOP_DIR_ALLOW = new Set([
  '.agents',
  '.build-temp',
  '.git',
  '.githooks',
  '.idea',
  '.mimosa',
  '.nuxt',
  '.output',
  '.output.prev',
  '.playwright-cache',
  '.qoder',
  '.qwen',
  '.stitch',
  '.tasks',
  '.tmp-live',
  '.vscode',
  '.zcode',
  'agents',
  'app',
  'assets',
  'components',
  'composables',
  'deploy',
  'dist',
  'docs',
  'exports',
  'layouts',
  'middleware',
  'node_modules',
  'pages',
  'playwright-report',
  'plugins',
  'public',
  'scripts',
  'server',
  'stores',
  'test-results',
  'tests',
  'tools',
  'types',
  'utils',
])

const ROOT_ALLOW = new Set([
  '.env',
  '.env.example',
  '.gitattributes',
  '.gitignore',
  '.htmlvalidate.json',
  '.npmrc',
  '.nvmrc',
  '.nuxtrc',
  '.stylelintignore',
  'AGENTS.md',
  'README.md',
  'app.vue',
  'docker-compose.yml',
  'error.vue',
  'eslint.config.mjs',
  'skills-lock.json',
  'nuxt.config.ts',
  'package-lock.json',
  'package.json',
  'playwright.config.ts',
  'stylelint.config.mjs',
  'tsconfig.json',
  'vitest.config.ts',
])

const TRACKED_JUNK_RE = /(\.log|\.bak|\.old|\.orig|\.rej|\.save|\.swp|~|\.tmp)$/i
const SCRATCH_NAME_RE = /^(\.tmp-|\.roadmap-|tmp-|scratch-|debug-|\.check-)/i
const ROOT_EXTRA_JUNK_RE = /\.(txt|dump|html|jsonl|csv|webp|png|jpg|zip|webm)$/i
const ARCHIVE_RE = /\.(tgz|tar|zip|gz|bz2|7z|rar)$/i
const MUST_BE_TEXT_RE = /\.(ts|mts|cts|tsx|js|mjs|cjs|vue|scss|sass|css|json|jsonc|md|markdown|ya?ml|toml|txt|html|xml|svg|conf|service|sh|bash|zsh|ps1|env|npmrc|nvmrc|nuxtrc|gitignore|gitattributes|ini|editorconfig)$/i
const STALE_SCRATCH_DIR_RE = /^(\.tmp-|\.roadmap|scratch|tmp-)/i
const KEEP_COMMENT_RE =
  /(eslint-disable|eslint-enable|stylelint-disable|stylelint-enable|prettier-ignore|@ts-ignore|@ts-expect-error|@ts-check|@type\s|@license|@preserve|nolint|vue-ignore|vue-allow|v-sfc-raw)/

const REGEX_KEYWORDS = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'case',
  'do',
  'else',
  'yield',
  'await',
  'throw',
])

const isWordChar = (ch) => !!ch && /[A-Za-z0-9_$]/.test(ch)

function regexAllowed(prevChar, prevWord) {
  if (!prevChar) return true
  if (prevWord && REGEX_KEYWORDS.has(prevWord)) return true
  if (isWordChar(prevChar)) return false
  return !/[)\]}/]/.test(prevChar)
}

function scanJsRegex(text, start) {
  let i = start + 1
  let inClass = false
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\n') return -1
    if (ch === '\\') {
      i += 2
      continue
    }
    if (inClass) {
      if (ch === ']') inClass = false
      i += 1
      continue
    }
    if (ch === '[') {
      inClass = true
      i += 1
      continue
    }
    if (ch === '/') {
      i += 1
      while (i < text.length && /[a-z]/i.test(text[i])) i += 1
      return i
    }
    i += 1
  }
  return -1
}

function scanJs(text) {
  const ranges = []
  const stack = [{ mode: 'code', braces: 0 }]
  let prevChar = ''
  let prevWord = ''
  let word = ''
  let i = 0

  const remember = (ch) => {
    if (/\s/.test(ch)) return
    prevChar = ch
    prevWord = /[A-Za-z0-9_$]/.test(ch) ? word : ''
  }

  while (i < text.length) {
    const frame = stack[stack.length - 1]
    const ch = text[i]

    if (frame.mode === 'sq') {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === "'") {
        frame.mode = 'code'
        i += 1
        remember("'")
        continue
      }
      i += 1
      continue
    }

    if (frame.mode === 'dq') {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '"') {
        frame.mode = 'code'
        i += 1
        remember('"')
        continue
      }
      i += 1
      continue
    }

    if (frame.mode === 'tpl') {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === '`') {
        stack.pop()
        i += 1
        remember('`')
        continue
      }
      if (ch === '$' && text[i + 1] === '{') {
        stack.push({ mode: 'code', braces: 0 })
        i += 2
        remember('{')
        continue
      }
      i += 1
      continue
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const kind = ch === '"' ? 'dq' : ch === "'" ? 'sq' : 'tpl'
      if (ch === '`') stack.push({ mode: 'tpl', braces: 0 })
      else frame.mode = kind
      i += 1
      remember(ch)
      continue
    }

    if (ch === '/' && text[i + 1] === '/') {
      let j = i + 2
      while (j < text.length && text[j] !== '\n') j += 1
      const body = text.slice(i, j)
      if (KEEP_COMMENT_RE.test(body)) {
        for (let k = i; k < j; k += 1) remember(text[k])
      } else {
        ranges.push([i, j])
      }
      i = j
      continue
    }

    if (ch === '/' && text[i + 1] === '*') {
      let j = i + 2
      while (j < text.length && !(text[j] === '*' && text[j + 1] === '/')) j += 1
      j = j < text.length ? j + 2 : text.length
      const body = text.slice(i, j)
      if (KEEP_COMMENT_RE.test(body)) {
        for (let k = i; k < j; k += 1) remember(text[k])
      } else {
        ranges.push([i, j])
      }
      i = j
      continue
    }

    if (ch === '/' && regexAllowed(prevChar, prevWord)) {
      const end = scanJsRegex(text, i)
      if (end > i) {
        for (let k = i; k < end; k += 1) remember(text[k])
        i = end
        continue
      }
    }

    if (ch === '{') {
      frame.braces += 1
    } else if (ch === '}') {
      if (frame.braces > 0) frame.braces -= 1
      else if (stack.length > 1) {
        stack.pop()
        const outer = stack[stack.length - 1]
        i += 1
        remember('}')
        if (outer.mode === 'tpl') continue
      }
    } else if (/[A-Za-z0-9_$]/.test(ch)) {
      word += ch
    } else {
      word = ''
    }

    i += 1
    remember(ch)
  }

  return ranges
}

function scanCss(text) {
  const ranges = []
  let quote = ''
  let urlDepth = 0
  let i = 0

  while (i < text.length) {
    const ch = text[i]

    if (quote) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === quote) quote = ''
      i += 1
      continue
    }

    if (ch === '"' || ch === "'") {
      quote = ch
      i += 1
      continue
    }

    if (ch === '/' && text[i + 1] === '*') {
      let j = i + 2
      while (j < text.length && !(text[j] === '*' && text[j + 1] === '/')) j += 1
      j = j < text.length ? j + 2 : text.length
      const body = text.slice(i, j)
      if (!KEEP_COMMENT_RE.test(body)) ranges.push([i, j])
      i = j
      continue
    }

    if (ch === '/' && text[i + 1] === '/') {
      const prev = text[i - 1] ?? ''
      const looksLikeProtocol = prev === ':' || urlDepth > 0
      if (!looksLikeProtocol) {
        let j = i + 2
        while (j < text.length && text[j] !== '\n') j += 1
        ranges.push([i, j])
        i = j
        continue
      }
    }

    if (ch === '(') urlDepth += 1
    else if (ch === ')') urlDepth = Math.max(0, urlDepth - 1)

    i += 1
  }

  return ranges
}

function scanHtml(text) {
  const ranges = []
  let quote = ''
  let inTag = false
  let i = 0

  while (i < text.length) {
    const ch = text[i]

    if (quote) {
      if (ch === quote) quote = ''
      i += 1
      continue
    }

    if (inTag && (ch === '"' || ch === "'")) {
      quote = ch
      i += 1
      continue
    }

    if (ch === '<' && text.slice(i, i + 4) === '<!--') {
      const end = text.indexOf('-->', i + 4)
      const stop = end === -1 ? text.length : end + 3
      const body = text.slice(i, stop)
      if (!KEEP_COMMENT_RE.test(body)) ranges.push([i, stop])
      i = stop
      continue
    }

    if (ch === '<') inTag = true
    else if (ch === '>') inTag = false

    i += 1
  }

  return ranges
}

let sfcModulePromise = null
const loadSfc = () => {
  if (!sfcModulePromise) sfcModulePromise = import('@vue/compiler-sfc')
  return sfcModulePromise
}

const LANG_BY_SFC = { ts: 'js', js: 'js', mjs: 'js', jsx: 'js', tsx: 'js' }

async function vueRanges(text) {
  const sfc = await loadSfc()
  const parsed = sfc.parse(text, { filename: 'clean-repo.vue' })
  const blocks = []
  const d = parsed.descriptor
  if (d.template) blocks.push({ ...d.template, lang: 'html' })
  if (d.script) blocks.push({ ...d.script, lang: LANG_BY_SFC[d.script.lang ?? 'js'] ?? 'js' })
  if (d.scriptSetup) blocks.push({ ...d.scriptSetup, lang: LANG_BY_SFC[d.scriptSetup.lang ?? 'js'] ?? 'js' })
  for (const style of d.styles) blocks.push({ ...style, lang: 'css' })

  const ranges = []
  for (const block of blocks) {
    if (!block.content) continue
    const scan = block.lang === 'css' ? scanCss : block.lang === 'html' ? scanHtml : scanJs
    for (const [start, end] of scan(block.content)) {
      ranges.push([block.loc.start.offset + start, block.loc.start.offset + end])
    }
  }
  return ranges
}

export async function findCommentRanges(file, text) {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.vue') return await vueRanges(text)
  if (LANG_BY_EXT[ext] === 'js') return scanJs(text)
  if (LANG_BY_EXT[ext] === 'css') return scanCss(text)
  return []
}

export function detectLang(file) {
  return LANG_BY_EXT[path.extname(file).toLowerCase()] ?? null
}

export function stripRanges(text, ranges) {
  let out = ''
  let cursor = 0
  let pos = 0
  let line = 1
  const touched = new Set()
  const advance = (target) => {
    while (pos < target) {
      if (text[pos] === '\n') line += 1
      pos += 1
    }
    return line
  }
  const ordered = [...ranges].sort((a, b) => a[0] - b[0])
  for (const [start, end] of ordered) {
    if (start < cursor) continue
    out += text.slice(cursor, start)
    out += text.slice(start, end).replace(/[^\n]/g, '')
    const first = advance(start)
    advance(Math.max(end - 1, start))
    for (let current = first; current <= line; current += 1) touched.add(current)
    cursor = end
  }
  out += text.slice(cursor)
  return { code: out, touched }
}

const isBlank = (line) => /^[\s]*$/.test(line)
const trimEnd = (line) => line.replace(/[ \t\r]+$/, '')
const splitLines = (code) => ({
  lines: code.split(/\r?\n/),
  eol: code.includes('\r\n') ? '\r\n' : '\n',
})

export function tidyLines(code, touched = new Set()) {
  const { lines, eol } = splitLines(code)
  const kept = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (touched.has(index + 1)) {
      if (isBlank(line)) continue
      kept.push(trimEnd(line))
      continue
    }
    kept.push(line)
  }
  return kept.join(eol)
}

export function onlyWhitespaceChanges(raw, after) {
  const a = splitLines(raw).lines
  const b = splitLines(after).lines
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (trimEnd(a[i]) === trimEnd(b[j])) {
      i += 1
      j += 1
      continue
    }
    if (isBlank(a[i])) {
      i += 1
      continue
    }
    return false
  }
  while (i < a.length) {
    if (!isBlank(a[i])) return false
    i += 1
  }
  while (j < b.length) {
    if (!isBlank(b[j])) return false
    j += 1
  }
  return true
}

let esbuildModulePromise = null
const loadEsbuild = () => {
  if (!esbuildModulePromise) esbuildModulePromise = import('esbuild')
  return esbuildModulePromise
}

async function parseErrors(file, text) {
  const ext = path.extname(file).toLowerCase()
  try {
    if (ext === '.vue') {
      const sfc = await loadSfc()
      const parsed = sfc.parse(text, { filename: file })
      const blocks = [parsed.descriptor.script, parsed.descriptor.scriptSetup].filter(Boolean)
      const esbuild = await loadEsbuild()
      for (const block of blocks) {
        const loader = (block.lang ?? 'js') === 'ts' ? 'ts' : 'js'
        await esbuild.transform(block.content, { loader, format: 'esm' })
      }
      return parsed.errors.map((e) => String(e.message ?? e))
    }
    if (ext === '.scss' || ext === '.sass' || ext === '.css') {
      const esbuild = await loadEsbuild()
      await esbuild.transform(text, { loader: 'css' })
      return []
    }
    if (LANG_BY_EXT[ext] === 'js') {
      const esbuild = await loadEsbuild()
      const loader = ext === '.ts' || ext === '.mts' || ext === '.cts' || ext === '.tsx' ? 'ts' : 'js'
      await esbuild.transform(text, { loader, format: 'esm' })
      return []
    }
  } catch (error) {
    return [String(error?.message ?? error).split('\n')[0]]
  }
  return []
}

const printSignature = (code) =>
  code
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n')

async function jsSignature(esbuild, code, loader) {
  const result = await esbuild.transform(code, {
    loader,
    format: 'esm',
    legalComments: 'none',
    target: 'esnext',
    minify: true,
  })
  return printSignature(result.code)
}

const TS_LIKE = new Set(['.ts', '.mts', '.cts', '.tsx'])

let postcssScssPromise = null
const loadPostcssScss = () => {
  if (!postcssScssPromise) postcssScssPromise = import('postcss-scss')
  return postcssScssPromise
}

async function cssSignature(code) {
  const scss = await loadPostcssScss()
  const root = scss.default.parse(code, { from: undefined })
  root.walkComments((comment) => comment.remove())
  return root
    .toString()
    .replace(/\s+/g, ' ')
    .trim()
}

export async function codeSignature(file, text) {
  const ext = path.extname(file).toLowerCase()
  const esbuild = await loadEsbuild()
  if (ext === '.vue') {
    const sfc = await loadSfc()
    const parsed = sfc.parse(text, { filename: file })
    const d = parsed.descriptor
    const parts = []
    if (d.template) {
      const compiled = sfc.compileTemplate({
        source: d.template.content,
        filename: file,
        id: 'signature',
        compilerOptions: { comments: false },
      })
      if (compiled.errors.length > 0) throw new Error(String(compiled.errors[0]?.message ?? compiled.errors[0]))
      parts.push(await jsSignature(esbuild, compiled.code, 'js'))
    }
    for (const block of [d.script, d.scriptSetup].filter(Boolean)) {
      parts.push(await jsSignature(esbuild, block.content, TS_LIKE.has(`.${block.lang ?? 'js'}`) ? 'ts' : 'js'))
    }
    for (const style of d.styles) parts.push(await cssSignature(style.content))
    return parts.join('\n')
  }
  if (ext === '.scss' || ext === '.sass' || ext === '.css') return await cssSignature(text)
  if (LANG_BY_EXT[ext] === 'js') return await jsSignature(esbuild, text, TS_LIKE.has(ext) ? 'ts' : 'js')
  return printSignature(text)
}

export async function cleanText(file, text) {
  const ranges = await findCommentRanges(file, text)
  if (ranges.length === 0) {
    return { text, changed: false, removed: 0, kept: ranges.length, problem: null }
  }
  const { code: raw, touched } = stripRanges(text, ranges)
  const after = tidyLines(raw, touched)
  const remaining = await findCommentRanges(file, after)
  if (!onlyWhitespaceChanges(raw, after)) {
    return { text, changed: false, removed: 0, kept: remaining.length, problem: 'tidy-could-not-prove-whitespace-only' }
  }
  if (remaining.length > 0) {
    return { text, changed: false, removed: 0, kept: remaining.length, problem: 'comments-survive-strip' }
  }
  try {
    const beforeSignature = await codeSignature(file, text)
    const afterSignature = await codeSignature(file, after)
    if (beforeSignature !== afterSignature) {
      return { text, changed: false, removed: 0, kept: remaining.length, problem: 'compiled-output-differs' }
    }
  } catch (error) {
    return { text, changed: false, removed: 0, kept: remaining.length, problem: `signature-unavailable: ${String(error.message ?? error).split('\n')[0]}` }
  }
  return { text: after, changed: true, removed: ranges.length, kept: 0, problem: null }
}

const git = (args, cwd = ROOT) => spawnSync('git', args, { cwd, encoding: 'utf8' }).stdout ?? ''

export function listCodeFiles(root = ROOT) {
  const tracked = git(['ls-files', '-z'], root)
    .split('\0')
    .filter(Boolean)
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], root)
    .split('\0')
    .filter(Boolean)
  const seen = new Set()
  const files = []
  for (const rel of [...tracked, ...untracked]) {
    if (seen.has(rel)) continue
    seen.add(rel)
    if (!isInScope(rel)) continue
    files.push(rel)
  }
  return files.sort()
}

export function isInScope(rel) {
  const parts = rel.split('/')
  for (const part of parts.slice(0, -1)) {
    if (SKIP_DIRS.has(part)) return false
    if (SKIP_DIR_PREFIXES.some((prefix) => part.startsWith(prefix))) return false
  }
  const name = parts[parts.length - 1]
  if (SKIP_DIRS.has(name) || name.startsWith('.tmp')) return false
  return detectLang(rel) !== null
}

function isTracked(rel, root) {
  return git(['ls-files', '--', rel], root).trim() !== ''
}

function isOutForJunk(rel) {
  const first = rel.split('/')[0]
  return first === 'deploy' || first === 'public' || first === 'node_modules'
}

function isBinaryFile(abs) {
  const fd = fs.openSync(abs, 'r')
  const buf = Buffer.alloc(4096)
  const read = fs.readSync(fd, buf, 0, 4096, 0)
  fs.closeSync(fd)
  const head = buf.subarray(0, read)
  if (head.includes(0)) return true
  if (head[0] === 0xff && head[1] === 0xfe) return true
  if (head[0] === 0xfe && head[1] === 0xff) return true
  return false
}

export function findJunk(root = ROOT) {
  const found = []
  const seen = new Set()
  const push = (rel, rule, detail) => {
    if (seen.has(rel)) return
    seen.add(rel)
    found.push({ file: rel, rule, detail })
  }
  const gitRoot = git(['rev-parse', '--show-toplevel'], root).trim()
  if (path.resolve(gitRoot) !== path.resolve(root)) {
    push('.', 'not-a-git-repo', 'проверка мусора требует git-дерево')
    return found
  }

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!TOP_DIR_ALLOW.has(entry.name)) push(`${entry.name}/`, 'root-dir', 'каталог верхнего уровня не из списка проекта')
      continue
    }
    // В git worktree `.git` — файл со ссылкой на общий каталог, а node_modules
    // часто junction на основной чекаут: это рабочая раскладка, а не мусор.
    if (entry.name === '.git' && (entry.isFile() || entry.isSymbolicLink())) continue
    if (entry.name === 'node_modules' && entry.isSymbolicLink()) continue
    if (!ROOT_ALLOW.has(entry.name)) {
      const detail = detectLang(entry.name) ? 'конфиг кода в корне' : 'нет в allowlist корня'
      push(entry.name, 'root-file', detail)
    }
  }

  for (const rel of git(['ls-files', '-z'], root).split('\0').filter(Boolean)) {
    if (isOutForJunk(rel)) continue
    const abs = path.join(root, rel)
    if (!fs.existsSync(abs)) continue
    const name = path.basename(rel)
    if (TRACKED_JUNK_RE.test(name)) push(rel, 'tracked-artifact', 'имя мусорного артефакта в git')
    else if (ARCHIVE_RE.test(name)) push(rel, 'tracked-archive', 'архив в git')
    else if (MUST_BE_TEXT_RE.test(name) && isBinaryFile(abs)) push(rel, 'tracked-binary', 'двоичный контент в текстовом расширении')
  }

  for (const rel of git(['ls-files', '--others', '--exclude-standard', '-z'], root).split('\0').filter(Boolean)) {
    const abs = path.join(root, rel)
    if (!fs.existsSync(abs)) continue
    const name = path.basename(rel)
    if (SCRATCH_NAME_RE.test(name)) push(rel, 'untracked-scratch', 'скретч не покрыт .gitignore')
    else if (!rel.includes('/') && ROOT_EXTRA_JUNK_RE.test(name)) push(rel, 'untracked-root-dump', 'дамп в корне')
  }

  for (const rel of git(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], root)
    .split('\0')
    .filter(Boolean)) {
    if (!rel.endsWith('/')) continue
    const dir = rel.slice(0, -1)
    if (!STALE_SCRATCH_DIR_RE.test(path.basename(dir))) continue
    const abs = path.join(root, dir)
    if (!fs.existsSync(abs)) continue
    const ageDays = (Date.now() - newestMtime(abs)) / 86_400_000
    if (ageDays > 2) push(dir, 'stale-scratch-dir', `последняя запись ${ageDays.toFixed(1)} дня назад`)
  }

  return found
}

function newestMtime(dir) {
  let newest = 0
  const walk = (current, depth) => {
    if (depth > 3) return
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name)
      const stat = fs.statSync(abs)
      if (stat.mtimeMs > newest) newest = stat.mtimeMs
      if (entry.isDirectory()) walk(abs, depth + 1)
    }
  }
  walk(dir, 0)
  return newest
}

export function missingIgnorePatterns(root = ROOT) {
  const text = fs.readFileSync(path.join(root, '.gitignore'), 'utf8')
  const required = ['.tmp-*', '.roadmap-*', '.build-temp/']
  return required.filter((pattern) => !text.split('\n').some((line) => line.trim() === pattern))
}

async function commandCheck() {
  const junk = findJunk(ROOT)
  const files = listCodeFiles()
  let commentFiles = 0
  let commentCount = 0
  const perFile = []
  for (const rel of files) {
    const abs = path.join(ROOT, rel)
    if (!fs.existsSync(abs)) continue
    const text = fs.readFileSync(abs, 'utf8')
    const ranges = await findCommentRanges(rel, text)
    if (ranges.length === 0) continue
    commentFiles += 1
    commentCount += ranges.length
    perFile.push([rel, ranges.length])
  }
  const gaps = missingIgnorePatterns()

  for (const item of junk) console.log(`мусор  ${item.file}  [${item.rule}] ${item.detail}`)
  perFile
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([rel, count]) => console.log(`комм.  ${rel}  ${count}`))
  for (const pattern of gaps) console.log(`ignore ${pattern} не найден в .gitignore`)

  console.log(
    `файлов в скоупе ${files.length}, с комментариями ${commentFiles}, комментариев ${commentCount}, мусора ${junk.length}, пробелов в .gitignore ${gaps.length}`,
  )
  return junk.length + gaps.length === 0 ? 0 : 1
}

const DELETABLE_RULES = new Set([
  'root-file',
  'root-dir',
  'untracked-scratch',
  'untracked-root-dump',
  'tracked-artifact',
  'tracked-archive',
  'tracked-binary',
  'stale-scratch-dir',
])

function deletable(item, root = ROOT) {
  if (item.rule === 'not-a-git-repo') return false
  if (item.rule === 'stale-scratch-dir') return false
  if (item.file.endsWith('/')) return !isTracked(item.file, root)
  return DELETABLE_RULES.has(item.rule)
}

async function commandFix({ junk: withJunk, dry }) {
  const files = listCodeFiles()
  let changed = 0
  let removed = 0
  const skipped = []
  for (const rel of files) {
    const abs = path.join(ROOT, rel)
    if (!fs.existsSync(abs)) continue
    const before = fs.readFileSync(abs, 'utf8')
    const beforeErrors = await parseErrors(rel, before)
    if (beforeErrors.length > 0) {
      skipped.push([rel, `исходник не парсится: ${beforeErrors[0]}`])
      continue
    }
    const result = await cleanText(rel, before)
    if (result.problem) {
      skipped.push([rel, result.problem])
      continue
    }
    if (!result.changed) continue
    const afterErrors = await parseErrors(rel, result.text)
    if (afterErrors.length > 0) {
      skipped.push([rel, `после стриппа не парсится: ${afterErrors[0]}`])
      continue
    }
    if (!dry) fs.writeFileSync(abs, result.text)
    changed += 1
    removed += result.removed
  }

  const junk = withJunk ? findJunk(ROOT) : []
  const deleted = []
  for (const item of junk) {
    if (!deletable(item)) {
      deleted.push([item.file, `не авто-удаление: ${item.rule} — нужен человек`])
      continue
    }
    const abs = path.join(ROOT, item.file)
    if (!fs.existsSync(abs)) continue
    const tracked = isTracked(item.file, ROOT)
    if (dry) {
      deleted.push([item.file, `удалили бы (${tracked ? 'git rm' : 'rm'})`])
      continue
    }
    if (tracked) {
      const res = spawnSync('git', ['rm', '--quiet', '--', item.file], { cwd: ROOT, encoding: 'utf8' })
      if (res.status !== 0) {
        deleted.push([item.file, `git rm не прошёл: ${(res.stderr ?? '').trim()}`])
        continue
      }
    } else {
      fs.rmSync(abs, { recursive: true, force: true })
    }
    deleted.push([item.file, tracked ? 'убрано из git' : 'удалено с диска'])
  }

  console.log(`комментариев удалено ${removed} в ${changed} файлах${dry ? ' (dry-run, не записано)' : ''}`)
  for (const [rel, why] of deleted) console.log(`мусор  ${rel}  ${why}`)
  for (const [rel, why] of skipped) console.log(`пропуск ${rel}  ${why}`)
  return 0
}

async function commandDiffCheck() {
  const dirty = [
    ...git(['diff', '--name-only', 'HEAD', '-z']).split('\0').filter(Boolean),
    ...git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean),
  ]
  let commentOnly = 0
  const mixed = []
  const stillCommented = []
  for (const rel of new Set(dirty)) {
    if (!isInScope(rel)) continue
    const abs = path.join(ROOT, rel)
    if (!fs.existsSync(abs)) continue
    const disk = fs.readFileSync(abs, 'utf8')
    const ranges = await findCommentRanges(rel, disk)
    if (ranges.length > 0) stillCommented.push([rel, ranges.length])
    const head = spawnSync('git', ['show', `HEAD:${rel}`], { cwd: ROOT, encoding: 'buffer' })
    if (head.status !== 0) continue
    const base = head.stdout.toString('utf8')
    const headRanges = await findCommentRanges(rel, base)
    const headStrip = stripRanges(base, headRanges)
    const stripped = tidyLines(headStrip.code, headStrip.touched)
    if (onlyWhitespaceChanges(stripped, disk)) commentOnly += 1
    else mixed.push(rel)
  }
  console.log(`комментарий+пробелы без других правок: ${commentOnly}`)
  if (mixed.length > 0) console.log(`смешанные правки (код тоже менялся): ${mixed.length} — ${mixed.slice(0, 8).join(', ')}`)
  if (stillCommented.length > 0)
    console.log(`остались комментарии: ${stillCommented.length} — ${stillCommented.slice(0, 8).map(([r, c]) => `${r}(${c})`).join(', ')}`)
  return stillCommented.length > 0 ? 1 : 0
}

async function commandListJunk() {
  for (const item of findJunk(ROOT)) console.log(`${item.file}\t${item.rule}\t${item.detail}`)
  return 0
}

const argList = process.argv.slice(2)
const mode = argList[0] ?? '--check'

const run = async () => {
  if (mode === '--check') process.exitCode = await commandCheck()
  else if (mode === '--fix') process.exitCode = await commandFix({ junk: argList.includes('--junk'), dry: argList.includes('--dry') })
  else if (mode === '--diff-check') process.exitCode = await commandDiffCheck()
  else if (mode === '--list-junk') process.exitCode = await commandListJunk()
  else {
    console.log(
      'node scripts/clean-repo.mjs --check | --fix [--junk] [--dry] | --diff-check | --list-junk',
    )
    process.exitCode = 2
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await run()
}
