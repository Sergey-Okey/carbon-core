export const MAX_TIMI_VOICE_BYTES = 640_000
export const MAX_TIMI_VOICE_BODY = Math.ceil(MAX_TIMI_VOICE_BYTES / 3) * 4 + 128

export function timiTranscriptionConfig() {
  const model = process.env.AI_TRANSCRIPTION_MODEL?.trim()
  const key = process.env.AI_TRANSCRIPTION_API_KEY?.trim() || process.env.TIMI_OPENAI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()
  return model && key ? { model, key } : null
}

export function parseTimiVoice(value: unknown): Buffer | null {
  if (typeof value !== 'string' || value.length < 24 || value.length > MAX_TIMI_VOICE_BODY - 128 ||
    value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) return null
  const buffer = Buffer.from(value, 'base64')
  if (buffer.length > MAX_TIMI_VOICE_BYTES || buffer.toString('ascii', 4, 8) !== 'ftyp') return null
  const brand = buffer.toString('ascii', 8, 12)
  const size = buffer.readUInt32BE(0)
  return size >= 16 && size <= buffer.length && /^(?:M4A |isom|mp4[12]|iso2)$/u.test(brand) ? buffer : null
}
