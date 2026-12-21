import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from 'vue/compiler-sfc'
import { TERMS_VERSION } from '../shared/legal.ts'

const routes = ['/terms', '/privacy', '/support']
const site = 'https://cof-board.com'

function elements(node) {
  return (node.children ?? []).filter(child => child.tag).flatMap(child => [child, ...elements(child)])
}

function readPage(filename) {
  const source = readFileSync(new URL('../' + filename, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [], filename)
  const nodes = elements(descriptor.template.ast)
  const links = nodes.filter(node => ['NuxtLink', 'a'].includes(node.tag)).map(node => {
    const attr = name => node.props.find(prop => prop.name === name)?.value?.content
    return { href: attr(node.tag === 'a' ? 'href' : 'to'), target: attr('target'), rel: attr('rel') }
  })
  const ids = nodes
    .filter(node => node.tag === 'h2')
    .map(node => node.props.find(prop => prop.name === 'id')?.value?.content)
  return { source, links, ids }
}

const docs = new Map(routes.map(route => [route, readPage('pages' + route + '.vue')]))
const layout = readPage('components/base/PublicInfoPage.vue')
const auth = readPage('components/auth/AuthPanel.vue')
const consent = readPage('components/base/AnalyticsConsent.vue')

test('the published terms match the accepted revision and disclose the recurring plan consistently', () => {
  const revision = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(TERMS_VERSION)).replace(/ г\.$/, '')
  assert.ok(docs.get('/terms').source.includes(revision), TERMS_VERSION)
  for (const [route, { source }] of docs) {
    assert.match(source, /Robokassa/, route)
    if (route !== '/privacy') assert.match(source, /250\s*₽\s+за\s+календарный\s+месяц/, route)
    assert.doesNotMatch(source, /за\s+31\s+день|31\s+декабря\s+2026/, route)
    assert.match(source, /автопродлен/i, route)
  }
})

test('every public document section has a unique, linked heading and a route-specific social URL', () => {
  for (const [route, { source, ids, links }] of docs) {
    assert.ok(source.includes(`ogUrl: '${site}${route}'`), route)
    assert.equal(new Set(ids).size, ids.length, route)
    for (const id of ids) {
      assert.ok(id && links.some(link => link.href === route + '#' + id), `${route}#${id}`)
    }
  }
})

test('legal links resolve to real routes and section anchors, external tabs are isolated', () => {
  for (const { links } of [...docs.values(), layout, consent]) {
    for (const { href, target, rel } of links) {
      assert.ok(href && !/[\s#]$/.test(href), href)
      const url = new URL(href, site)
      if (url.protocol === 'mailto:') continue
      if (url.origin === site) {
        assert.ok([...routes, '/', '/roadmap', '/subscription'].includes(url.pathname), href)
        if (url.hash) assert.ok(docs.get(url.pathname)?.ids.includes(url.hash.slice(1)), href)
      } else {
        assert.equal(url.protocol, 'https:', href)
        assert.equal(target, '_blank', href)
      }
      if (target === '_blank') assert.match(rel, /\bnoopener\b/, href)
    }
  }
})

test('landing, document navigation and registration expose the documents without losing form state', () => {
  const landing = readPage('pages/index.vue')
  for (const route of routes) {
    for (const page of [layout, landing, auth]) assert.ok(page.links.some(link => link.href === route), route)
    for (const link of auth.links.filter(link => link.href === route)) {
      assert.equal(link.target, '_blank', route)
      assert.match(link.rel, /\bnoopener\b/, route)
    }
  }
  assert.ok(consent.links.some(link => link.href === '/privacy#analytics'))
  assert.match(docs.get('/privacy').source, /<AnalyticsPreferences\b/)
})

test('contact links share one mailbox, with separate requests for cancellation and refund', () => {
  const mailbox = layout.links.find(link => link.href.startsWith('mailto:')).href
  assert.match(mailbox, /^mailto:[^@?\s]+@[^@?\s]+\.[a-z]+$/i)
  for (const [route, { links }] of docs) {
    const mail = links.filter(link => link.href.startsWith('mailto:'))
    assert.ok(mail.some(link => link.href === mailbox), route)
    const subjects = []
    for (const { href } of mail) {
      assert.equal(href.split('?')[0], mailbox)
      if (href === mailbox) continue
      const params = new URL(href).searchParams
      const subject = params.get('subject')
      assert.ok(subject?.trim(), href)
      assert.doesNotMatch(decodeURIComponent(href), /[\r\n]/)
      assert.deepEqual([...params.keys()], ['subject'])
      subjects.push(subject)
    }
    if (route === '/terms' || route === '/support') {
      assert.ok(subjects.some(subject => /отказ.*автопродлен.*реквизит/i.test(subject)), route)
    }
    if (route === '/terms') assert.ok(subjects.some(subject => /возврат/i.test(subject)))
    else assert.ok(links.some(link => link.href === '/terms#refund'), route)
  }
})
