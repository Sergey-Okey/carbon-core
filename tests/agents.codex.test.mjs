import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8').replace(/\r\n/g, '\n')
const registry = JSON.parse(read('docs/agents/registry.json'))
const slug = id => id === 'паучок' ? 'pauchok' : id

test('Codex exposes each COF role with its own instructions', () => {
  assert.deepEqual(readdirSync(new URL('.codex/agents/', root)).filter(file => file.endsWith('.toml')).sort(), Object.keys(registry).map(id => slug(id) + '.toml').sort())
  for (const [id, role] of Object.entries(registry)) {
    const file = '.codex/agents/' + slug(id) + '.toml'
    const card = read(file)
    assert.equal(card.match(/^\s*name\s*=\s*["']([^"']+)["']/m)?.[1], slug(id), file)
    assert.ok(card.includes(JSON.stringify(role.description)), file)
    const prompt = card.split(/^\s*developer_instructions\s*=/m)[1]
    assert.ok(prompt, file)
    for (const path of ['docs/agents/bodies/' + id + '.md', 'docs/agents/registry.json', 'docs/skills/README.md']) {
      assert.ok(prompt.includes(path) && read(path).trim(), file + ' → ' + path)
    }
  }
})

test('Source helper resolves 21ar locally and rejects untrusted paths and unknown sources', () => {
  const index = {
    apps: { 'Things 3': 'guides/apps/things-3/DESIGN.md', invalid: 'guides/apps/../DESIGN.md' },
    entries: { '0123456789': 'guides/references/0123456789/DESIGN.md' },
  }
  // Exercise the real CLI with a process-local stub. No network or global test state.
  const mock = `globalThis.fetch = async url => {
    console.log("FETCH", url)
    return url.endsWith("/guides/index.json") ? Response.json(${JSON.stringify(index)}) : new Response("Intro\\nDrag")
  }`
  const run = (...args) => spawnSync(process.execPath, [
    '--import=data:text/javascript,' + encodeURIComponent(mock),
    'docs/skills/cof-agent-sources/scripts/source.mjs', ...args,
  ], { cwd: root, encoding: 'utf8' })
  const app = run('21ar', 'things 3', 'drag')
  assert.equal(app.status, 0, app.stderr)
  assert.match(app.stdout, /FETCH https:\/\/raw\.githubusercontent\.com\/21ar\/open-ui\/main\/guides\/apps\/things-3\/DESIGN\.md/)
  assert.match(app.stdout, /^Drag$/m)
  assert.doesNotMatch(app.stdout, /Intro/)
  const byCode = run('21ar', '0123456789')
  assert.equal(byCode.status, 0, byCode.stderr)
  assert.match(byCode.stdout, /guides\/references\/0123456789\/DESIGN\.md/)
  const invalid = run('21ar', 'invalid')
  assert.equal(invalid.status, 1)
  assert.equal(invalid.stdout.match(/^FETCH /gm)?.length, 1)
  const unknown = run('https://example.invalid')
  assert.equal(unknown.status, 1)
  assert.doesNotMatch(unknown.stdout, /FETCH/)
})

test('Assigned skills resolve to local guides and COF skills are discoverable by Codex', () => {
  for (const [id, skill] of Object.entries({
    shef: 'cof-agent-sources',
    verifier: 'cof-agent-sources',
    brush: 'cof-product-design',
    pixel: 'cof-frontend-implementation',
    hound: 'cof-visual-qa',
  })) {
    assert.ok(registry[id].skills.includes(skill), id + ' → ' + skill)
  }
  const skills = new Set(Object.values(registry).flatMap(role => role.skills))
  for (const name of skills) {
    const guide = 'docs/skills/' + name.replace('::', '-') + '/SKILL.md'
    assert.ok(read(guide).split('\n---\n')[0].includes('\nname: ' + name + '\n'), guide)
    if (!name.startsWith('cof-')) continue
    const entry = read('.agents/skills/' + name + '/SKILL.md')
    assert.ok(entry.startsWith('---\nname: ' + name + '\n'), name)
    assert.match(entry, /\ndescription: \S[^\n]*\n---\n/)
    assert.ok(entry.includes(guide), guide)
  }
})

test('removed MCP integrations are not enabled in the project', () => {
  if (!existsSync(new URL('.codex/config.toml', root))) return // Machine-local MCP config is not published.
  const config = read('.codex/config.toml')
  assert.doesNotMatch(config, /^\s*\[mcp_servers\.(?:sentry|supabase|vercel)\]/m)
  for (const id of ['affectui', 'context7', 'codebase-memory', 'chrome-devtools']) assert.ok(config.includes('[mcp_servers.' + id + ']'))
})
