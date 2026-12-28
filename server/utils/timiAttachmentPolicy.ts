export const MAX_TIMI_ATTACHMENT_BYTES = 300 * 1024 * 1024
export const TIMI_ATTACHMENT_CHUNK_BYTES = 768 * 1024
export const TIMI_ATTACHMENT_TTL_MS = 15 * 60_000
export const TIMI_TEXT_MIMES = ['text/plain', 'text/markdown', 'text/csv', 'application/json'] as const
export const TIMI_VIDEO_MIMES = ['video/mp4', 'video/quicktime', 'video/webm'] as const
export const TIMI_ATTACHMENT_MIMES = [...TIMI_TEXT_MIMES, ...TIMI_VIDEO_MIMES] as const
export type TimiAttachmentMime = typeof TIMI_ATTACHMENT_MIMES[number]
export const MAX_TIMI_ATTACHMENT_SAMPLE = 12_000
export const VIDEO_MAGIC_BYTES = 4096

export function attachmentMeta(rawName: string | undefined, rawMime: string | undefined, rawSize: string | undefined) {
  let name: string
  try { name = decodeURIComponent(rawName ?? '') } catch { return null }
  const mimeType = rawMime?.toLowerCase().split(';')[0]?.trim()
  if (!name || name.length > 200 || /[\x00-\x1f\x7f/\\]/.test(name) ||
      !mimeType || !(TIMI_ATTACHMENT_MIMES as readonly string[]).includes(mimeType)) return null
  name = name.trim()
  if (!name) return null
  const extension = name.split('.').pop()?.toLowerCase()
  const expected: Record<string, string> = { 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv', 'application/json': 'json', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
  if (extension !== expected[mimeType]) return null
  const size = Number(rawSize)
  if (!rawSize || !/^\d+$/.test(rawSize) || !Number.isSafeInteger(size) || size <= 0) return null
  return { name, mimeType: mimeType as TimiAttachmentMime, size, kind: mimeType.startsWith('video/') ? 'video' as const : 'text' as const }
}

export function textAttachmentSample() {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let chars = 0
  let lines = 0
  let head = ''
  let tail = ''
  let hasText = false
  function add(text: string) {
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw new Error('binary')
    chars += text.length
    if (!hasText && text.trim()) hasText = true
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) lines++
    head += text.slice(0, Math.max(0, MAX_TIMI_ATTACHMENT_SAMPLE - head.length))
    tail = (tail + text).slice(-MAX_TIMI_ATTACHMENT_SAMPLE)
  }
  return {
    add(chunk: Uint8Array) { add(decoder.decode(chunk, { stream: true })) },
    finish() {
      add(decoder.decode())
      if (!chars || !hasText) throw new Error('empty')
      // Head and tail overlap for intermediate-size files. Reconstruct the full
      // text without duplication, keeping the previous maximum forwarded size.
      if (chars <= 2 * MAX_TIMI_ATTACHMENT_SAMPLE) {
        const remainder = chars - head.length
        return { chars, lines: lines + 1, head: head + (remainder > 0 ? tail.slice(-remainder) : ''), tail: '', complete: true }
      }
      return { chars, lines: lines + 1, head, tail, complete: false }
    },
  }
}

export function videoMagic(mime: string, bytes: Uint8Array): boolean {
  const b = Buffer.from(bytes)
  if (mime === 'video/webm') {
    return b.length >= 11 && b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
      && b.includes(Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]))
  }
  if (b.length < 12 || b.subarray(4, 8).toString('ascii') !== 'ftyp') return false
  const majorBrand = b.subarray(8, 12).toString('ascii')
  if (mime === 'video/quicktime') return majorBrand === 'qt  '
  return /^(?:isom|iso[2-9]|mp4[12]|avc1|dash|M4V |MSNV|3gp[456])$/.test(majorBrand)
}