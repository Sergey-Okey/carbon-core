import { getRequestURL, setResponseHeader } from 'h3'
import { requireAdmin } from '../../utils/adminAuth'

// SEO-срез по собственным страницам: что реально отдаётся в HTML, что лежит
// в sitemap.xml и robots.txt. Никаких внешних сервисов и ключей — только свой сайт.

const ROUTES = ['/', '/onboarding', '/roadmap', '/support', '/privacy', '/terms'] as const
const FETCH_TIMEOUT_MS = 6000
const MAX_BYTES = 400_000

type Meta = {
  title: string
  description: string
  ogTitle: string
  ogImage: string
  canonical: string
}

type PageCheck = Meta & {
  path: string
  status: number
  bytes: number
  ok: boolean
}

export type SeoReport = {
  origin: string
  pages: PageCheck[]
  sitemap: { ok: boolean; urls: number; newest: string | null; oldest: string | null } | null
  robots: { ok: boolean; sitemapDeclared: boolean; disallowed: number } | null
  time: string
}

function metaContent(html: string, pattern: RegExp): string {
  const match = html.match(pattern)
  return match ? match[1].trim().slice(0, 300) : ''
}

function decode(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function parseMeta(html: string): Meta {
  const title = decode(metaContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i))
  const description = decode(
    metaContent(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      metaContent(html, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)
  )
  const ogTitle = decode(
    metaContent(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i) ||
      metaContent(html, /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/i)
  )
  const ogImage = decode(
    metaContent(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i) ||
      metaContent(html, /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:image["']/i)
  )
  const canonical = decode(
    metaContent(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i)
  )
  return { title, description, ogTitle, ogImage, canonical }
}

async function fetchText(url: string): Promise<{ status: number; body: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': 'cof-admin-seo-check' },
      redirect: 'manual',
    })
    const text = await response.text()
    return { status: response.status, body: text.slice(0, MAX_BYTES) }
  } catch {
    return { status: 0, body: '' }
  } finally {
    clearTimeout(timer)
  }
}

function resolveOrigin(event: Parameters<typeof getRequestURL>[0]): string {
  const configured = String(useRuntimeConfig().public.webAppUrl || '').trim().replace(/\/$/, '')
  if (configured) return configured
  return getRequestURL(event).origin
}

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  setResponseHeader(event, 'cache-control', 'no-store')

  const origin = resolveOrigin(event)

  const pages: PageCheck[] = []
  for (const path of ROUTES) {
    const { status, body } = await fetchText(`${origin}${path}`)
    const meta = parseMeta(body)
    pages.push({
      path,
      status,
      bytes: body.length,
      ...meta,
      ok: status === 200 && meta.title.length > 0 && meta.description.length > 0,
    })
  }

  const sitemapRaw = await fetchText(`${origin}/sitemap.xml`)
  const locs = [...sitemapRaw.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((item) => item[1])
  const lastmods = [...sitemapRaw.body.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)]
    .map((item) => item[1])
    .sort()
  const sitemap = sitemapRaw.status === 200 && locs.length
    ? {
        ok: true,
        urls: locs.length,
        oldest: lastmods[0] ?? null,
        newest: lastmods[lastmods.length - 1] ?? null,
      }
    : null

  const robotsRaw = await fetchText(`${origin}/robots.txt`)
  const disallowed = (robotsRaw.body.match(/^Disallow:/gm) || []).length
  const robots = robotsRaw.status === 200
    ? {
        ok: !/^Disallow:\s*\/\s*$/m.test(robotsRaw.body),
        sitemapDeclared: /^Sitemap:/m.test(robotsRaw.body),
        disallowed,
      }
    : null

  const report: SeoReport = {
    origin,
    pages,
    sitemap,
    robots,
    time: new Date().toISOString(),
  }
  return report
})