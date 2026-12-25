/** Inline media comes from verified search evidence, never model markup. */
export type TimiReplyMedia = {kind: 'image' | 'video'; title: string; url: string; sourceUrl: string; poster?: string}
const sourceHosts = ['commons.wikimedia.org', 'en.wikipedia.org', 'ru.wikipedia.org']
function safeMediaUrl(raw: unknown, hosts: readonly string[]): string | null {
  if (typeof raw !== 'string' || raw.length > 1500 || /[\u0000-\u0020\u007f]/u.test(raw)) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || !hosts.includes(url.hostname)) return null
    url.hash = ''
    return url.href
  } catch { return null }
}
function image(raw: unknown) {
  const url = safeMediaUrl(raw, ['upload.wikimedia.org'])
  return url && /\.(?:png|jpe?g|webp)$/iu.test(new URL(url).pathname) ? url : null
}
function video(raw: unknown) {
  const url = safeMediaUrl(raw, ['upload.wikimedia.org'])
  return url && /\.(?:mp4|webm|ogv|m4v|mov)$/iu.test(new URL(url).pathname) ? url : null
}
export function readTimiReplyMedia(sources: unknown): TimiReplyMedia[] {
  if (!Array.isArray(sources)) return []
  const result: TimiReplyMedia[] = []
  const seen = new Set<string>()
  for (const raw of sources.slice(0, 6)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const sourceUrl = safeMediaUrl(raw.url, sourceHosts)
    if (!sourceUrl) continue
    const directVideo = video(raw.videoUrl)
    const directImage = image(raw.imageUrl)
    const url = directVideo ?? directImage
    if (!url || seen.has(url)) continue
    seen.add(url)
    const title = typeof raw.title === 'string' ? raw.title.replace(/[\u0000-\u001f<>]/gu, ' ').trim().slice(0, 90) : ''
    const poster = image(raw.poster ?? raw.imageUrl)
    result.push({ kind: directVideo ? 'video' : 'image', title: title || (directVideo ? 'Видео' : 'Изображение'), url, sourceUrl, ...(directVideo && poster ? { poster } : {}) })
    if (result.length >= 3) break
  }
  return result
}
export function timiTextWithoutMediaLinks(text: string, media: readonly TimiReplyMedia[]) {
  if (!media.length) return text
  const shown = new Set(media.map(item => item.url))
  return text.split('\n').filter(line => {
    const match = /^\s*!?\[[^\]\n]+\]\((https:\/\/[^\s)]+)\)\s*$/u.exec(line)
    return !(match && shown.has(match[1]))
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
