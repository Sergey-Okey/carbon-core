export const MAX_VISION_BASE64 = 2_000_000
export const MAX_TIMI_VISION_BODY = MAX_VISION_BASE64 + 12_000

export function timiImageMime(value: unknown): 'image/jpeg' | 'image/png' | null {
  if (typeof value !== 'string' || value.length < 24 || value.length > MAX_VISION_BASE64 ||
    value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null
  const bytes = Buffer.from(value.slice(0, 24), 'base64')
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png'
  return null
}
