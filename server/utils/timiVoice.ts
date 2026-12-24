import { readTimiPolzaMediaConfig, TIMI_POLZA_BASE_URL } from './aiConfig'

export const MAX_TIMI_VOICE_BYTES = 640_000
export const MAX_TIMI_VOICE_BODY = Math.ceil(MAX_TIMI_VOICE_BYTES / 3) * 4 + 128
const EBML = 0x1a45dfa3
const SEGMENT = 0x18538067
const TRACKS = 0x1654ae6b
const CLUSTER = 0x1f43b675

// Inspect the recorder's EBML headers, never its client-supplied MIME type.
// Only Segment and Cluster may have an unknown size in a streaming recording.
function element(data: Buffer, offset: number, limit: number) {
  const width = Math.clz32(data[offset] ?? 0) - 23
  if (width > 4 || offset + width >= limit) return null
  const id = data.readUIntBE(offset, width)
  offset += width
  const bytes = Math.clz32(data[offset] ?? 0) - 23
  if (bytes > 8 || offset + bytes > limit) return null
  const mask = 0xff >> bytes
  let size = data[offset]! & mask
  let unknown = size === mask
  for (let i = 1; i < bytes; i++) {
    size = size * 256 + data[offset + i]!
    unknown = unknown && data[offset + i] === 255
  }
  const start = offset + bytes
  if (unknown && id !== SEGMENT && id !== CLUSTER) return null
  const end = unknown ? limit : start + size
  return end <= limit ? { id, start, end } : null
}

function isRecorderWebM(data: Buffer) {
  const header = element(data, 0, data.length)
  if (header?.id !== EBML || header.end > 4096) return false
  let webm = false
  for (let i = header.start; i < header.end;) {
    const field = element(data, i, header.end)
    if (!field) return false
    if (field.id === 0x4282) webm = data.toString('latin1', field.start, field.end) === 'webm'
    i = field.end
  }
  const segment = element(data, header.end, data.length)
  if (!webm || segment?.id !== SEGMENT) return false
  let opus = false
  for (let i = segment.start; i < segment.end;) {
    const child = element(data, i, segment.end)
    if (!child) return false
    if (child.id === CLUSTER) return opus && child.end - child.start > 5
    if (child.id === TRACKS) {
      for (let j = child.start; j < child.end;) {
        const track = element(data, j, child.end)
        if (!track) return false
        j = track.end
        if (track.id !== 0xae) continue
        if (opus) return false
        let audio = false
        for (let k = track.start; k < track.end;) {
          const field = element(data, k, track.end)
          if (!field) return false
          if (field.id === 0x83) audio = field.end - field.start === 1 && data[field.start] === 2
          if (field.id === 0x86) opus = data.toString('latin1', field.start, field.end) === 'A_OPUS'
          k = field.end
        }
        if (!audio || !opus) return false
      }
    }
    i = child.end
  }
  return false
}

export function timiTranscriptionConfig() {
  const model = process.env.AI_TRANSCRIPTION_MODEL?.trim()
  const explicitKey = process.env.AI_TRANSCRIPTION_API_KEY?.trim()
  const endpoint = process.env.AI_TRANSCRIPTION_BASE_URL?.trim().replace(/\/+$/, '')
  const polza = readTimiPolzaMediaConfig()
  if ((!model && !explicitKey && !endpoint && polza) || endpoint === TIMI_POLZA_BASE_URL) {
    const key = explicitKey || polza?.apiKey
    const chosen = model || 'openai/whisper-large-v3-turbo'
    if (!key || !['openai/whisper-large-v3-turbo', 'openai/whisper-large-v3', 'openai/gpt-4o-mini-transcribe', 'openai/gpt-4o-transcribe'].includes(chosen)) return null
    return { model: chosen, key, baseUrl: TIMI_POLZA_BASE_URL }
  }
  // Existing direct OpenAI transcription settings stay on their original endpoint.
  if (endpoint && endpoint !== 'https://api.openai.com/v1') return null
  const key = explicitKey || process.env.TIMI_OPENAI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()
  return model && key && !model.includes('/') ? { model, key, baseUrl: 'https://api.openai.com/v1' } : null
}

export function timiVoiceContainer(buffer: Buffer) {
  return buffer.readUInt32BE(0) === EBML ? 'webm' : 'm4a'
}

export function parseTimiVoice(value: unknown): Buffer | null {
  if (typeof value !== 'string' || value.length < 24 || value.length > MAX_TIMI_VOICE_BODY - 128 ||
    value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) return null
  const buffer = Buffer.from(value, 'base64')
  if (buffer.length > MAX_TIMI_VOICE_BYTES) return null
  if (timiVoiceContainer(buffer) === 'webm') return isRecorderWebM(buffer) ? buffer : null
  if (buffer.toString('latin1', 4, 8) !== 'ftyp') return null
  const brand = buffer.toString('latin1', 8, 12)
  const size = buffer.readUInt32BE(0)
  return size >= 16 && size <= buffer.length && /^(?:M4A |isom|mp4[12]|iso2)$/u.test(brand) ? buffer : null
}


// The only automatic failover is between the approved Polza Whisper models.
// Do not retry ambiguous network timeouts or account/billing/invalid-audio errors.
export async function transcribeTimiAudio(
  config: NonNullable<ReturnType<typeof timiTranscriptionConfig>>,
  audio: Buffer, signal: AbortSignal, fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const models = config.baseUrl === TIMI_POLZA_BASE_URL && config.model === 'openai/whisper-large-v3-turbo'
    ? [config.model, 'openai/whisper-large-v3'] : [config.model]
  const container = timiVoiceContainer(audio)
  const type = container === 'webm' ? 'audio/webm' : 'audio/mp4'
  for (const [index, model] of models.entries()) {
    signal.throwIfAborted()
    const form = new FormData()
    form.set('model', model)
    form.set('file', new Blob([Uint8Array.from(audio)], { type }), `voice.${container}`)
    form.set('response_format', 'json')
    const response = await fetcher(config.baseUrl + '/audio/transcriptions', {
      method: 'POST', headers: { authorization: 'Bearer ' + config.key },
      redirect: 'error', signal, body: form,
    })
    if (response.ok) return await response.json()
    // Record status only. Provider bodies may contain private content or credentials.
    console.warn('[timi voice] upstream error', { model, status: response.status })
    await response.body?.cancel().catch(() => undefined)
    if (index + 1 >= models.length || ![502, 503, 504].includes(response.status)) break
  }
  throw new Error('Transcription unavailable')
}
