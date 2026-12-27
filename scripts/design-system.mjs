/** COF design-system tooling: derive artifacts from production SCSS, and prevent new raw style debt. */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseVue } from '@vue/compiler-sfc'
import scss from 'postcss-scss'
import valueParser from 'postcss-value-parser'
import { compile } from 'sass'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const designDir = 'docs/design'
const baseFile = `${designDir}/style-debt-baseline.json`
const paths = ['app.vue', 'components', 'layouts', 'pages', 'assets/styles']
const propertyGroups = {
  spacing: /^(?:(?:margin|padding)(?:-.+)?|(?:row-|column-)?gap)$/,
  radius: /^border(?:-.+)?-radius$/,
  typography: /^(?:font|font-size|font-weight|line-height|letter-spacing)$/,
  motion: /^(?:transition(?:-duration|-delay)?|animation(?:-duration|-delay)?)$/,
}
const length = /^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?(?:px|rem|em|ch|ex|lh|rlh|cap|ic|rcap|rex|rch|ric|pt|pc|cm|mm|in|q)$/i
const scalar = /^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?$/i
const time = /^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?(?:ms|s)$/i

function groupFor(property) {
  return Object.entries(propertyGroups).find(([, pattern]) => pattern.test(property))?.[0]
}

// Parse values, including inside calc()/min()/max() and var() fallback. Tokens,
// percentages, viewport-relative geometry and unitless zero are not raw lengths.
export function rawCategory(property, value) {
  property = property.toLowerCase()
  const group = groupFor(property)
  if (!group) return null
  let raw = false
  valueParser(value).walk(node => {
    if (node.type !== 'word') return
    const v = node.value
    if (Number.parseFloat(v) === 0) return
    if (group === 'motion') raw ||= time.test(v)
    else if (group === 'typography') raw ||= length.test(v) || (['font','font-weight','line-height'].includes(property) && scalar.test(v))
    else raw ||= length.test(v)
  })
  return raw ? group : null
}

function contextOf(node) {
  const parts = []
  for (let parent = node.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    parts.unshift(parent.type === 'rule' ? parent.selector : `@${parent.name} ${parent.params}`)
  }
  return parts.join(' / ').replace(/\s+/g, ' ').trim()
}

export function auditStyle(source, path, block = 0, offset = 0) {
  const css = scss.parse(source, { from: path })
  const items = []
  css.walkDecls(declaration => {
    const group = rawCategory(declaration.prop, declaration.value)
    if (!group) return
    const value = declaration.value.trim().replace(/\s+/g, ' ')
    const key = JSON.stringify([path, block, contextOf(declaration), declaration.prop, value])
    items.push({ key, group, file: path, line: offset + declaration.source.start.line, property: declaration.prop, value })
  })
  return items
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const file = join(dir, entry.name)
    return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : []
  })
}

export function scanProject(project = root) {
  const items = []
  for (const scope of paths) {
    const target = join(project, scope)
    if (!existsSync(target)) throw new Error(`Missing scan scope: ${scope}`)
    for (const file of scope.endsWith('.vue') ? [target] : walk(target)) {
      const path = relative(project, file).split('\\').join('/')
      if (!/\.(vue|scss|css)$/.test(path) || path.startsWith('assets/styles/tokens/')) continue
      const source = readFileSync(file, 'utf8')
      if (path.endsWith('.vue')) {
        const { descriptor, errors } = parseVue(source, { filename: path })
        if (errors.length) throw new Error(`${path}: ${errors.join('; ')}`)
        descriptor.styles.forEach((style, block) => {
          if (style.src) throw new Error(`${path}: external style block requires explicit audit scope`)
          items.push(...auditStyle(style.content, path, block, style.loc.start.line - 1))
        })
      } else items.push(...auditStyle(source, path))
    }
  }
  return items
}

export function countDebt(items) {
  const counts = new Map()
  for (const item of items) counts.set(item.key, (counts.get(item.key) || 0) + 1)
  return Object.fromEntries([...counts.entries()].sort(([a],[b]) => a.localeCompare(b)))
}

export function extraDebt(items, baseline) {
  const remaining = { ...baseline }
  return items.filter(item => {
    if ((remaining[item.key] || 0) <= 0) return true
    remaining[item.key]--
    return false
  })
}

function artifacts() {
  const css = compile(join(root, 'assets/styles/tokens/index.scss'), { style: 'expanded' }).css
  const ast = scss.parse(css)
  const rules = []
  ast.walkRules(rule => {
    const values = {}
    rule.walkDecls(/^--/, decl => { values[decl.prop] = decl.value })
    if (Object.keys(values).length) rules.push({ selector: rule.selector, context: contextOf(rule), values })
  })
  const json = JSON.stringify({ schemaVersion: 1, source: 'assets/styles/tokens/index.scss', generated: true, rules }, null, 2) + '\n'
  const previewTemplate = readFileSync(join(root, designDir, 'design-preview.template.html'), 'utf8').replace(/\r\n/g, '\n')
  const preview = previewTemplate.replace('/* GENERATED_TOKENS */', css)
  return { [`${designDir}/design-tokens.json`]: json, [`${designDir}/design-preview.html`]: preview }
}

function main() {
  const [mode, source] = process.argv.slice(2)
  const current = scanProject(source ? resolve(source) : root)
  if (mode === '--capture-initial-baseline') {
    // This command is intentionally guarded: cannot overwrite a checked-in baseline.
    const out = join(root, baseFile)
    if (existsSync(out)) throw new Error('Baseline already exists; new exceptions require explicit review')
    if (!source) throw new Error('Specify the pre-migration checkout for initial baseline')
    writeFileSync(out, JSON.stringify({ schemaVersion: 1, note: 'Existing raw declarations before migration; debt, not approval. Only remove entries as fixes land. New exceptions require reason and review.', entries: countDebt(current) }, null, 2) + '\n')
    console.info(`Captured ${current.length} existing declarations`)
    return
  }
  const baseline = JSON.parse(readFileSync(join(root, baseFile), 'utf8'))
  const extras = extraDebt(current, baseline.entries)
  if (extras.length) {
    extras.forEach(item => console.error(`${item.file}:${item.line} ${item.group}: ${item.property}: ${item.value}`))
    throw new Error(`${extras.length} new raw style declarations. Use role tokens or document a reviewed exception.`)
  }
  if (mode === '--prune') {
    baseline.entries = countDebt(current)
    writeFileSync(join(root, baseFile), JSON.stringify(baseline, null, 2) + '\n')
  } else if (mode !== undefined && mode !== '--write') throw new Error(`Unknown option: ${mode}`)
  for (const [file, contents] of Object.entries(artifacts())) {
    const path = join(root, file)
    if (mode === '--write' || mode === '--prune') writeFileSync(path, contents)
    else if (!existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== contents) throw new Error(`${file} is stale; run npm run design:generate`)
  }
  console.info(`COF design check: ${current.length} existing debt declarations, 0 new; token snapshot and preview current.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
