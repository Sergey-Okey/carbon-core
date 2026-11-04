import { readFileSync } from 'node:fs'
import { compileString } from 'sass'

const file = process.argv[2]
const src = readFileSync(file, 'utf8')
const m = /<style[^>]*lang="scss"[^>]*>/.exec(src)
if (!m) throw new Error('style block not found')
const start = m.index
const body = src.slice(start + m[0].length, src.indexOf('</style>', start))

const pre = '@use "assets/styles/variables.scss" as *; @use "assets/styles/mixins.scss" as *;'

try {
  const out = compileString(pre + '\n' + body, { loadPaths: [process.cwd()] })
  console.log('OK css bytes:', out.css.length)
} catch (e) {
  console.log('SASS ERROR:')
  console.log(String(e.message).split('\n').slice(0, 14).join('\n'))
  process.exitCode = 1
}
